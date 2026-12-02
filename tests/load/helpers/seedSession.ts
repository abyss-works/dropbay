import { randomBytes, randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { S3Client } from "@aws-sdk/client-s3";
import { makeSignature } from "better-auth/crypto";
import { Pool } from "pg";

export type BenchmarkCaseResult = {
  id: string;
  name: string;
  suite: "concurrency" | "performance" | "load" | "sse" | "resilience";
  passed: boolean;
  threshold: string;
  metrics: Record<string, unknown>;
  error?: string;
};

export type PercentileSummary = {
  count: number;
  min: number;
  p50: number;
  p95: number;
  p99: number;
  max: number;
  avg: number;
};

export type SeededSession = {
  userId: string;
  sessionId: string;
  token: string;
  cookieHeader: string;
};

let envLoaded = false;
let sharedPool: Pool | null = null;
let sharedS3: S3Client | null = null;

export function loadLocalEnv(): void {
  if (envLoaded) {
    return;
  }
  envLoaded = true;
  for (const filename of [".env.local", ".env"]) {
    const filePath = path.resolve(process.cwd(), filename);
    if (!fs.existsSync(filePath)) {
      continue;
    }
    const content = fs.readFileSync(filePath, "utf8");
    for (const rawLine of content.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith("#")) {
        continue;
      }
      const eqIdx = line.indexOf("=");
      if (eqIdx <= 0) {
        continue;
      }
      const key = line.slice(0, eqIdx).trim();
      let val = line.slice(eqIdx + 1).trim();
      if (
        (val.startsWith('"') && val.endsWith('"')) ||
        (val.startsWith("'") && val.endsWith("'"))
      ) {
        val = val.slice(1, -1);
      }
      if (process.env[key] === undefined) {
        process.env[key] = val;
      }
    }
  }
}

export function getRequiredEnv(name: string): string {
  loadLocalEnv();
  const value = process.env[name];
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}

export function getReplicaUrls(): { replicaA: string; replicaB: string } {
  loadLocalEnv();
  return {
    replicaA: (process.env.REPLICA_A_URL ?? "http://127.0.0.1:3401").replace(/\/+$/, ""),
    replicaB: (process.env.REPLICA_B_URL ?? "http://127.0.0.1:3402").replace(/\/+$/, ""),
  };
}

export function getS3Bucket(): string {
  return getRequiredEnv("S3_BUCKET");
}

export function getPgPool(): Pool {
  if (!sharedPool) {
    sharedPool = new Pool({
      connectionString: getRequiredEnv("DATABASE_URL"),
      max: 10,
    });
  }
  return sharedPool;
}

export function getS3Client(): S3Client {
  if (!sharedS3) {
    loadLocalEnv();
    sharedS3 = new S3Client({
      endpoint: getRequiredEnv("S3_ENDPOINT"),
      region: process.env.S3_REGION ?? "us-east-1",
      forcePathStyle: (process.env.S3_FORCE_PATH_STYLE ?? "true") === "true",
      credentials: {
        accessKeyId: getRequiredEnv("S3_ACCESS_KEY_ID"),
        secretAccessKey: getRequiredEnv("S3_SECRET_ACCESS_KEY"),
      },
    });
  }
  return sharedS3;
}

export async function closeSharedClients(): Promise<void> {
  if (sharedPool) {
    await sharedPool.end();
    sharedPool = null;
  }
  if (sharedS3) {
    sharedS3.destroy();
    sharedS3 = null;
  }
}

export async function seedSession(params: {
  email: string;
  name: string;
}): Promise<SeededSession> {
  const pool = getPgPool();
  const secret = getRequiredEnv("BETTER_AUTH_SECRET");

  const existingUser = await pool.query<{ id: string }>(
    `SELECT id FROM "user" WHERE email = $1 LIMIT 1`,
    [params.email],
  );

  let userId = existingUser.rows[0]?.id;
  if (!userId) {
    userId = randomUUID();
    await pool.query(
      `INSERT INTO "user" (id, name, email, email_verified)
       VALUES ($1, $2, $3, true)
       ON CONFLICT (email) DO UPDATE SET name = EXCLUDED.name`,
      [userId, params.name, params.email],
    );
    const recheck = await pool.query<{ id: string }>(
      `SELECT id FROM "user" WHERE email = $1 LIMIT 1`,
      [params.email],
    );
    userId = recheck.rows[0]?.id ?? userId;
  }

  const sessionId = randomUUID();
  const token = randomBytes(32).toString("hex");
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

  await pool.query(
    `INSERT INTO "session" (id, expires_at, token, user_id, ip_address, user_agent)
     VALUES ($1, $2, $3, $4, '127.0.0.1', 'poc-bench')`,
    [sessionId, expiresAt, token, userId],
  );

  const signature = await makeSignature(token, secret);
  const signedToken = `${token}.${signature}`;
  const cookieHeader = `better-auth.session_token=${encodeURIComponent(signedToken)}`;

  return {
    userId,
    sessionId,
    token,
    cookieHeader,
  };
}

export async function clearUserItems(userId: string): Promise<void> {
  const pool = getPgPool();
  await pool.query(`DELETE FROM items WHERE owner_id = $1`, [userId]);
}

export async function cleanupSessionRow(sessionId: string): Promise<void> {
  const pool = getPgPool();
  await pool.query(`DELETE FROM "session" WHERE id = $1`, [sessionId]);
}

export function readProcessRssMb(pid: number | undefined): number | null {
  if (!pid || !Number.isInteger(pid) || pid <= 0) {
    return null;
  }
  try {
    const statusText = fs.readFileSync(`/proc/${pid}/status`, "utf8");
    const match = /^VmRSS:\s+(\d+)\s+kB$/m.exec(statusText);
    if (!match?.[1]) {
      return null;
    }
    const kb = Number(match[1]);
    return Number((kb / 1024).toFixed(2));
  } catch {
    return null;
  }
}

export function percentiles(samples: number[]): PercentileSummary {
  if (samples.length === 0) {
    return { count: 0, min: 0, p50: 0, p95: 0, p99: 0, max: 0, avg: 0 };
  }
  const sorted = [...samples].sort((a, b) => a - b);
  const pick = (q: number): number => {
    const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil(q * sorted.length) - 1));
    return Number((sorted[idx] ?? 0).toFixed(2));
  };
  const sum = sorted.reduce((acc, v) => acc + v, 0);
  return {
    count: sorted.length,
    min: Number((sorted[0] ?? 0).toFixed(2)),
    p50: pick(0.5),
    p95: pick(0.95),
    p99: pick(0.99),
    max: Number((sorted[sorted.length - 1] ?? 0).toFixed(2)),
    avg: Number((sum / sorted.length).toFixed(2)),
  };
}

export async function measureMs<T>(fn: () => Promise<T>): Promise<{ durationMs: number; value: T }> {
  const start = performance.now();
  const value = await fn();
  return {
    durationMs: Number((performance.now() - start).toFixed(2)),
    value,
  };
}

export async function runWithConcurrency<T>(
  total: number,
  concurrency: number,
  worker: (index: number) => Promise<T>,
): Promise<T[]> {
  const results = Array.from<T>({ length: total });
  let nextIndex = 0;

  async function runWorker(): Promise<void> {
    while (true) {
      const current = nextIndex;
      nextIndex += 1;
      if (current >= total) {
        return;
      }
      results[current] = await worker(current);
    }
  }

  const workerCount = Math.min(concurrency, total);
  await Promise.all(Array.from({ length: workerCount }, () => runWorker()));
  return results;
}
