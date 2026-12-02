import { randomUUID } from "node:crypto";
import { DeleteObjectCommand, PutObjectCommand } from "@aws-sdk/client-s3";
import {
  clearUserItems,
  getPgPool,
  getReplicaUrls,
  getS3Bucket,
  getS3Client,
  percentiles,
  seedSession,
  type BenchmarkCaseResult,
} from "./helpers/seedSession";

const QUOTA_BYTES = 2 * 1024 * 1024 * 1024;
const MB = 1024 * 1024;

async function runC1(replicaA: string): Promise<BenchmarkCaseResult> {
  const session = await seedSession({
    email: "poc-c1@dropbay.local",
    name: "PoC C1",
  });
  await clearUserItems(session.userId);

  const createItemRes = await fetch(`${replicaA}/api/items/text`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Cookie: session.cookieHeader,
    },
    body: JSON.stringify({ textBody: "C1 one-time share payload" }),
  });
  if (createItemRes.status !== 201) {
    throw new Error(`C1 item creation failed: ${createItemRes.status}`);
  }
  const { item } = (await createItemRes.json()) as { item: { id: string } };

  const createShareRes = await fetch(`${replicaA}/api/shares`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Cookie: session.cookieHeader,
    },
    body: JSON.stringify({
      itemId: item.id,
      mode: "code",
      maxDownloads: 1,
    }),
  });
  if (createShareRes.status !== 201) {
    throw new Error(`C1 share creation failed: ${createShareRes.status}`);
  }
  const { share } = (await createShareRes.json()) as { share: { code: string } };

  const responses = await Promise.all(
    Array.from({ length: 50 }, (_, idx) =>
      fetch(`${replicaA}/api/shares/redeem`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Forwarded-For": `10.10.1.${idx + 1}`,
        },
        body: JSON.stringify({ code: share.code }),
      }),
    ),
  );

  const statusCounts: Record<number, number> = {};
  for (const res of responses) {
    statusCounts[res.status] = (statusCounts[res.status] ?? 0) + 1;
  }

  const okCount = statusCounts[200] ?? 0;
  const rejectedCount = (statusCounts[410] ?? 0) + (statusCounts[404] ?? 0);
  const passed = okCount === 1 && rejectedCount === 49;

  await clearUserItems(session.userId);

  return {
    id: "C1",
    name: "1회용 6자리 코드 동시 50요청",
    suite: "concurrency",
    passed,
    threshold: "200=1, 410/404=49",
    metrics: { statusCounts, okCount, rejectedCount },
  };
}

async function runC2(replicaA: string): Promise<BenchmarkCaseResult> {
  const session = await seedSession({
    email: "poc-c2@dropbay.local",
    name: "PoC C2",
  });
  await clearUserItems(session.userId);

  const pool = getPgPool();
  const s3 = getS3Client();
  const bucket = getS3Bucket();

  const seedActiveBytes = QUOTA_BYTES - 100 * MB;
  const partBytes = 60 * MB;
  const activeItemId = randomUUID();
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

  await pool.query(
    `INSERT INTO items (id, owner_id, kind, file_name, mime_type, declared_size, verified_size, status, expires_at)
     VALUES ($1, $2, 'file', 'seed-quota.bin', 'application/octet-stream', $3, $3, 'active', $4)`,
    [activeItemId, session.userId, seedActiveBytes, expiresAt],
  );

  const pendingItems: Array<{ id: string; objectKey: string }> = [];
  const payloadBuffer = Buffer.alloc(partBytes, 0x41);

  for (let i = 0; i < 5; i += 1) {
    const id = randomUUID();
    const objectKey = `u/${session.userId}/${id}`;
    pendingItems.push({ id, objectKey });

    await pool.query(
      `INSERT INTO items (id, owner_id, kind, file_name, mime_type, declared_size, object_key, status, expires_at)
       VALUES ($1, $2, 'file', $3, 'application/octet-stream', $4, $5, 'pending', $6)`,
      [id, session.userId, `c2-${i}.bin`, partBytes, objectKey, expiresAt],
    );

    await s3.send(
      new PutObjectCommand({
        Bucket: bucket,
        Key: objectKey,
        Body: payloadBuffer,
        ContentLength: partBytes,
        ContentType: "application/octet-stream",
      }),
    );
  }

  const responses = await Promise.all(
    pendingItems.map((entry) =>
      fetch(`${replicaA}/api/uploads/${entry.id}/complete`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Cookie: session.cookieHeader,
        },
        body: JSON.stringify({}),
      }),
    ),
  );

  const statusCounts: Record<number, number> = {};
  for (const res of responses) {
    statusCounts[res.status] = (statusCounts[res.status] ?? 0) + 1;
  }

  const usageRes = await pool.query<{ total: string }>(
    `SELECT COALESCE(SUM(COALESCE(verified_size, declared_size)), 0)::text AS total
     FROM items
     WHERE owner_id = $1 AND status = 'active'`,
    [session.userId],
  );
  const totalActiveBytes = Number(usageRes.rows[0]?.total ?? 0);
  const overageBytes = Math.max(0, totalActiveBytes - QUOTA_BYTES);

  const okCount = statusCounts[200] ?? 0;
  const quotaRejectedCount = statusCounts[413] ?? 0;
  const passed = okCount === 1 && quotaRejectedCount === 4 && overageBytes === 0;

  for (const entry of pendingItems) {
    await s3.send(new DeleteObjectCommand({ Bucket: bucket, Key: entry.objectKey })).catch(() => undefined);
  }
  await clearUserItems(session.userId);

  return {
    id: "C2",
    name: "잔여 쿼터 100MB 계정에 60MB 파일 5건 동시 확정",
    suite: "concurrency",
    passed,
    threshold: "200=1, 413=4, overageBytes=0",
    metrics: { statusCounts, okCount, quotaRejectedCount, totalActiveBytes, overageBytes },
  };
}

async function runC3(replicaA: string): Promise<BenchmarkCaseResult> {
  const session = await seedSession({
    email: "poc-c3@dropbay.local",
    name: "PoC C3",
  });
  await clearUserItems(session.userId);

  const createItemRes = await fetch(`${replicaA}/api/items/text`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Cookie: session.cookieHeader,
    },
    body: JSON.stringify({ textBody: "C3 PIN protected secret" }),
  });
  const { item } = (await createItemRes.json()) as { item: { id: string } };

  const createShareRes = await fetch(`${replicaA}/api/shares`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Cookie: session.cookieHeader,
    },
    body: JSON.stringify({
      itemId: item.id,
      mode: "link",
      pin: "1234",
    }),
  });
  const { share } = (await createShareRes.json()) as { share: { token: string } };

  const pinIp = `10.20.${Math.floor(Math.random() * 200) + 1}.${Math.floor(Math.random() * 200) + 1}`;
  const pinResponses = await Promise.all(
    Array.from({ length: 20 }, () =>
      fetch(`${replicaA}/api/shares/link/${share.token}/access`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Forwarded-For": pinIp,
        },
        body: JSON.stringify({ pin: "9999" }),
      }),
    ),
  );

  const pinStatusCounts: Record<number, number> = {};
  for (const res of pinResponses) {
    pinStatusCounts[res.status] = (pinStatusCounts[res.status] ?? 0) + 1;
  }

  // Verify correct PIN is locked out after wrong attempts
  const correctPinAfterLock = await fetch(
    `${replicaA}/api/shares/link/${share.token}/access`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Forwarded-For": pinIp,
      },
      body: JSON.stringify({ pin: "1234" }),
    },
  );

  const codeIp = `10.21.${Math.floor(Math.random() * 200) + 1}.${Math.floor(Math.random() * 200) + 1}`;
  const codeResponses = await Promise.all(
    Array.from({ length: 20 }, () =>
      fetch(`${replicaA}/api/shares/redeem`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Forwarded-For": codeIp,
        },
        body: JSON.stringify({ code: "ZZZZZ9" }),
      }),
    ),
  );

  const codeStatusCounts: Record<number, number> = {};
  for (const res of codeResponses) {
    codeStatusCounts[res.status] = (codeStatusCounts[res.status] ?? 0) + 1;
  }

  const probeAfterCodeLock = await fetch(`${replicaA}/api/shares/redeem`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Forwarded-For": codeIp,
    },
    body: JSON.stringify({ code: "ZZZZZ9" }),
  });

  const pinLocked = correctPinAfterLock.status !== 200 && (pinStatusCounts[200] ?? 0) === 0;
  const codeLocked =
    (codeStatusCounts[429] ?? 0) > 0 &&
    (codeStatusCounts[200] ?? 0) === 0 &&
    probeAfterCodeLock.status === 429;
  const passed = pinLocked && codeLocked;

  await clearUserItems(session.userId);

  return {
    id: "C3",
    name: "PIN 오입력 20요청 + 미등록 코드 오입력 20요청 잠금",
    suite: "concurrency",
    passed,
    threshold: "5회 초과 즉시 잠금, 레이스 우회 0건",
    metrics: {
      pinStatusCounts,
      correctPinAfterLockStatus: correctPinAfterLock.status,
      codeStatusCounts,
      probeAfterCodeLockStatus: probeAfterCodeLock.status,
    },
  };
}

async function runC4(replicaA: string, replicaB: string): Promise<BenchmarkCaseResult> {
  const session = await seedSession({
    email: "poc-c4@dropbay.local",
    name: "PoC C4",
  });
  await clearUserItems(session.userId);

  const abortController = new AbortController();
  const sseRes = await fetch(`${replicaB}/api/events/stream`, {
    headers: { Cookie: session.cookieHeader },
    signal: abortController.signal,
  });
  if (!sseRes.ok || !sseRes.body) {
    throw new Error(`C4 SSE connect failed: ${sseRes.status}`);
  }

  const reader = sseRes.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let pendingMarker: string | null = null;
  const pendingHolder: { fn: (() => void) | null } = { fn: null };
  const connectedHolder: { fn: (() => void) | null } = { fn: null };

  const connectedPromise = new Promise<void>((resolve) => {
    connectedHolder.fn = resolve;
  });

  const pump = (async () => {
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        let splitIdx = buffer.indexOf("\n\n");
        while (splitIdx !== -1) {
          const frame = buffer.slice(0, splitIdx);
          buffer = buffer.slice(splitIdx + 2);
          if (frame.includes(": connected")) {
            connectedHolder.fn?.();
            connectedHolder.fn = null;
          } else if (frame.includes("event: item.created")) {
            const dataLine = frame
              .split("\n")
              .find((line) => line.startsWith("data: "));
            if (dataLine) {
              const payload = JSON.parse(dataLine.slice(6)) as {
                type?: string;
                item?: { id?: string; textBody?: string | null };
              };
              if (pendingMarker && payload.item?.textBody === pendingMarker) {
                pendingMarker = null;
                pendingHolder.fn?.();
                pendingHolder.fn = null;
              }
            }
          }
          splitIdx = buffer.indexOf("\n\n");
        }
      }
    } catch {
      // Aborted at end of test
    }
  })();

  const latencies: number[] = [];
  try {
    await Promise.race([
      connectedPromise,
      new Promise((_, reject) => setTimeout(() => reject(new Error("SSE connect timeout")), 5000)),
    ]);

    for (let i = 0; i < 30; i += 1) {
      const marker = `c4-${i}-${Date.now()}-${randomUUID().slice(0, 8)}`;
      pendingMarker = marker;
      const start = performance.now();
      const waitEvent = new Promise<void>((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error(`C4 SSE timeout at iter ${i}`)), 5000);
        pendingHolder.fn = () => {
          clearTimeout(timer);
          resolve();
        };
      });

      const res = await fetch(`${replicaA}/api/items/text`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Cookie: session.cookieHeader,
        },
        body: JSON.stringify({ textBody: marker }),
      });
      if (res.status !== 201) {
        throw new Error(`C4 create text failed: ${res.status}`);
      }
      await res.json();
      await waitEvent;
      latencies.push(Number((performance.now() - start).toFixed(2)));
    }
  } finally {
    abortController.abort();
    await pump.catch(() => undefined);
    await clearUserItems(session.userId);
  }

  const summary = percentiles(latencies);
  const passed = summary.p95 <= 500;

  return {
    id: "C4",
    name: "Replica A 저장 -> Replica B SSE 수신 30회",
    suite: "concurrency",
    passed,
    threshold: "p95 <= 500ms",
    metrics: summary,
  };
}

export async function runConcurrencySuite(): Promise<BenchmarkCaseResult[]> {
  const { replicaA, replicaB } = getReplicaUrls();
  const results: BenchmarkCaseResult[] = [];
  results.push(await runC1(replicaA));
  results.push(await runC2(replicaA));
  results.push(await runC3(replicaA));
  results.push(await runC4(replicaA, replicaB));
  return results;
}
