import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { promisify } from "node:util";
import {
  ListObjectsV2Command,
  PutObjectCommand,
} from "@aws-sdk/client-s3";
import {
  clearUserItems,
  getPgPool,
  getReplicaUrls,
  getS3Bucket,
  getS3Client,
  seedSession,
  type BenchmarkCaseResult,
} from "./helpers/seedSession";

const execFileAsync = promisify(execFile);

async function runCleanupJob(): Promise<{ code: number; stdout: string; stderr: string }> {
  try {
    const { stdout, stderr } = await execFileAsync("node", [
      "dist/jobs/cleanup-expired.mjs",
    ]);
    return { code: 0, stdout, stderr };
  } catch (error) {
    const err = error as { code?: number; stdout?: string; stderr?: string };
    return {
      code: err.code ?? 1,
      stdout: err.stdout ?? "",
      stderr: err.stderr ?? String(error),
    };
  }
}

async function runR1(): Promise<BenchmarkCaseResult> {
  const session = await seedSession({
    email: "poc-r1@dropbay.local",
    name: "PoC R1",
  });
  await clearUserItems(session.userId);

  const pool = getPgPool();
  const s3 = getS3Client();
  const bucket = getS3Bucket();

  const createdAt = new Date(Date.now() - 2 * 60 * 60 * 1000);
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
  const body = Buffer.from("r1-orphan-pending");

  for (let i = 0; i < 100; i += 1) {
    const id = randomUUID();
    const objectKey = `u/${session.userId}/${id}`;
    await pool.query(
      `INSERT INTO items (id, owner_id, kind, file_name, mime_type, declared_size, object_key, status, expires_at, created_at)
       VALUES ($1, $2, 'file', $3, 'application/octet-stream', $4, $5, 'pending', $6, $7)`,
      [id, session.userId, `r1-${i}.bin`, body.byteLength, objectKey, expiresAt, createdAt],
    );
    await s3.send(
      new PutObjectCommand({
        Bucket: bucket,
        Key: objectKey,
        Body: body,
        ContentLength: body.byteLength,
        ContentType: "application/octet-stream",
      }),
    );
  }

  const jobResult = await runCleanupJob();

  const dbPendingRes = await pool.query<{ cnt: number }>(
    `SELECT count(*)::int AS cnt FROM items WHERE owner_id = $1 AND status = 'pending'`,
    [session.userId],
  );
  const remainingPendingDb = dbPendingRes.rows[0]?.cnt ?? -1;

  const s3List = await s3.send(
    new ListObjectsV2Command({
      Bucket: bucket,
      Prefix: `u/${session.userId}/`,
    }),
  );
  const remainingOrphanS3 = s3List.KeyCount ?? (s3List.Contents?.length ?? 0);

  await clearUserItems(session.userId);

  const passed =
    jobResult.code === 0 && remainingPendingDb === 0 && remainingOrphanS3 === 0;

  return {
    id: "R1",
    name: "1시간 이전 pending 100건 + MinIO 100개 정리",
    suite: "resilience",
    passed,
    threshold: "exit=0, DB pending=0, MinIO orphan=0",
    metrics: {
      jobExitCode: jobResult.code,
      remainingPendingDb,
      remainingOrphanS3,
    },
  };
}

async function runR2(): Promise<BenchmarkCaseResult> {
  const session = await seedSession({
    email: "poc-r2@dropbay.local",
    name: "PoC R2",
  });
  await clearUserItems(session.userId);

  const pool = getPgPool();
  const s3 = getS3Client();
  const bucket = getS3Bucket();

  const expiredAt = new Date(Date.now() - 10 * 60 * 1000);
  const body = Buffer.from("r2-expired-item");

  for (let i = 0; i < 100; i += 1) {
    const id = randomUUID();
    const objectKey = `u/${session.userId}/${id}`;
    await pool.query(
      `INSERT INTO items (id, owner_id, kind, file_name, mime_type, declared_size, verified_size, object_key, status, expires_at)
       VALUES ($1, $2, 'file', $3, 'application/octet-stream', $4, $4, $5, 'active', $6)`,
      [id, session.userId, `r2-${i}.bin`, body.byteLength, objectKey, expiredAt],
    );
    await s3.send(
      new PutObjectCommand({
        Bucket: bucket,
        Key: objectKey,
        Body: body,
        ContentLength: body.byteLength,
        ContentType: "application/octet-stream",
      }),
    );
  }

  const [job1, job2] = await Promise.all([runCleanupJob(), runCleanupJob()]);

  const dbActiveRes = await pool.query<{ cnt: number }>(
    `SELECT count(*)::int AS cnt FROM items WHERE owner_id = $1 AND status = 'active'`,
    [session.userId],
  );
  const remainingActiveDb = dbActiveRes.rows[0]?.cnt ?? -1;

  const dbExpiredRes = await pool.query<{ cnt: number }>(
    `SELECT count(*)::int AS cnt FROM items WHERE owner_id = $1 AND status = 'expired'`,
    [session.userId],
  );
  const expiredCountDb = dbExpiredRes.rows[0]?.cnt ?? 0;

  await clearUserItems(session.userId);

  const passed =
    job1.code === 0 &&
    job2.code === 0 &&
    remainingActiveDb === 0 &&
    expiredCountDb === 100;

  return {
    id: "R2",
    name: "만료 항목 100건 대상 정리 잡 2프로세스 동시 실행",
    suite: "resilience",
    passed,
    threshold: "both exit=0, active=0, expired=100",
    metrics: {
      job1ExitCode: job1.code,
      job2ExitCode: job2.code,
      remainingActiveDb,
      expiredCountDb,
    },
  };
}

async function runR3(replicaA: string): Promise<BenchmarkCaseResult> {
  const session = await seedSession({
    email: "poc-r3@dropbay.local",
    name: "PoC R3",
  });
  await clearUserItems(session.userId);

  const pool = getPgPool();
  const s3 = getS3Client();
  const bucket = getS3Bucket();
  const composeCwd = process.env.COMPOSE_DIR ?? process.cwd();

  const itemId = randomUUID();
  const objectKey = `u/${session.userId}/${itemId}`;
  const body = Buffer.from("r3-fail-open-payload");
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

  await pool.query(
    `INSERT INTO items (id, owner_id, kind, file_name, mime_type, declared_size, verified_size, object_key, status, expires_at)
     VALUES ($1, $2, 'file', 'r3.txt', 'text/plain', $3, $3, $4, 'active', $5)`,
    [itemId, session.userId, body.byteLength, objectKey, expiresAt],
  );
  await s3.send(
    new PutObjectCommand({
      Bucket: bucket,
      Key: objectKey,
      Body: body,
      ContentLength: body.byteLength,
      ContentType: "text/plain",
    }),
  );

  let itemsStatusWhileDown = 0;
  let downloadStatusWhileDown = 0;
  let healthWhileDown: { status: number; body: Record<string, unknown> } = {
    status: 0,
    body: {},
  };
  let healthAfterStart: { status: number; body: Record<string, unknown> } = {
    status: 0,
    body: {},
  };

  try {
    await execFileAsync("docker", ["compose", "stop", "valkey"], {
      cwd: composeCwd,
    });

    const [itemsRes, downloadRes, healthDownRes] = await Promise.all([
      fetch(`${replicaA}/api/items`, {
        headers: { Cookie: session.cookieHeader },
      }),
      fetch(`${replicaA}/api/items/${itemId}/download`, {
        headers: { Cookie: session.cookieHeader },
      }),
      fetch(`${replicaA}/api/health`),
    ]);

    itemsStatusWhileDown = itemsRes.status;
    downloadStatusWhileDown = downloadRes.status;
    healthWhileDown = {
      status: healthDownRes.status,
      body: (await healthDownRes.json()) as Record<string, unknown>,
    };
  } finally {
    await execFileAsync("docker", ["compose", "start", "valkey"], {
      cwd: composeCwd,
    }).catch(() => undefined);
  }

  // Wait up to 10s for Valkey recovery in /api/health
  for (let attempt = 0; attempt < 20; attempt += 1) {
    const res = await fetch(`${replicaA}/api/health`);
    const json = (await res.json()) as Record<string, unknown>;
    healthAfterStart = { status: res.status, body: json };
    if (res.status === 200 && json.valkey === "ok") {
      break;
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }

  await clearUserItems(session.userId);

  const passed =
    itemsStatusWhileDown === 200 &&
    downloadStatusWhileDown === 200 &&
    healthWhileDown.status === 200 &&
    healthWhileDown.body.valkey === "degraded" &&
    healthAfterStart.status === 200 &&
    healthAfterStart.body.valkey === "ok";

  return {
    id: "R3",
    name: "Valkey 중단 Fail-open 및 재시작 후 복구",
    suite: "resilience",
    passed,
    threshold: "down: items/download=200 & valkey=degraded; up: valkey=ok",
    metrics: {
      itemsStatusWhileDown,
      downloadStatusWhileDown,
      healthWhileDown,
      healthAfterStart,
    },
  };
}

export async function runResilienceSuite(): Promise<BenchmarkCaseResult[]> {
  const { replicaA } = getReplicaUrls();
  const results: BenchmarkCaseResult[] = [];
  results.push(await runR1());
  results.push(await runR2());
  results.push(await runR3(replicaA));
  return results;
}
