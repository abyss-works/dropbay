import { DeleteObjectCommand } from "@aws-sdk/client-s3";
import {
  clearUserItems,
  getPgPool,
  getReplicaUrls,
  getS3Bucket,
  getS3Client,
  measureMs,
  percentiles,
  readProcessRssMb,
  runWithConcurrency,
  seedSession,
  type BenchmarkCaseResult,
} from "./helpers/seedSession";

const MB = 1024 * 1024;

function mergeSetCookies(
  existingCookieHeader: string,
  setCookieHeaders: string[],
): string {
  const cookieMap = new Map<string, string>();
  for (const part of existingCookieHeader.split(";")) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    const eqIdx = trimmed.indexOf("=");
    if (eqIdx > 0) {
      cookieMap.set(trimmed.slice(0, eqIdx).trim(), trimmed.slice(eqIdx + 1).trim());
    }
  }
  for (const rawHeader of setCookieHeaders) {
    const firstPair = rawHeader.split(";")[0]?.trim();
    if (!firstPair) continue;
    const eqIdx = firstPair.indexOf("=");
    if (eqIdx > 0) {
      const name = firstPair.slice(0, eqIdx).trim();
      const value = firstPair.slice(eqIdx + 1).trim();
      if (name === "better-auth.session_data" || name.endsWith("better-auth.session_data")) {
        cookieMap.set(name, value);
      }
    }
  }
  return Array.from(cookieMap.entries())
    .map(([k, v]) => `${k}=${v}`)
    .join("; ");
}

async function warmupSessionCookie(
  baseUrl: string,
  cookieHeader: string,
): Promise<string> {
  const res = await fetch(`${baseUrl}/api/items`, {
    headers: { Cookie: cookieHeader },
  });
  await res.body?.cancel().catch(() => undefined);
  const setCookies =
    typeof res.headers.getSetCookie === "function"
      ? res.headers.getSetCookie()
      : [];
  if (setCookies.length === 0) {
    const fallback = res.headers.get("set-cookie");
    if (fallback) {
      setCookies.push(fallback);
    }
  }
  return mergeSetCookies(cookieHeader, setCookies);
}

async function runP1(replicas: string[]): Promise<BenchmarkCaseResult> {
  const vuCount = 50;
  const rounds = 4;
  const sessions = await Promise.all(
    Array.from({ length: vuCount }, (_, i) =>
      seedSession({ email: `poc-p1-${i}@dropbay.local`, name: `PoC P1 ${i}` }),
    ),
  );
  await Promise.all(sessions.map((s) => clearUserItems(s.userId)));

  const vuCookies = await Promise.all(
    sessions.map((s, i) =>
      warmupSessionCookie(replicas[i % replicas.length]!, s.cookieHeader),
    ),
  );

  const textPayload = "A".repeat(10 * 1024);
  const latencies: number[] = [];
  let errorCount = 0;

  await runWithConcurrency(vuCount * rounds, vuCount, async (idx) => {
    const targetUrl = replicas[idx % replicas.length]!;
    const cookieHeader = vuCookies[idx % vuCount]!;
    const { durationMs, value: res } = await measureMs(() =>
      fetch(`${targetUrl}/api/items/text`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Cookie: cookieHeader,
        },
        body: JSON.stringify({ textBody: textPayload }),
      }),
    );
    latencies.push(durationMs);
    if (res.status !== 201) {
      errorCount += 1;
    }
  });

  await Promise.all(sessions.map((s) => clearUserItems(s.userId)));

  const summary = percentiles(latencies);
  const passed = errorCount === 0 && summary.p95 <= 150 && summary.p99 <= 300;

  return {
    id: "P1",
    name: "50 VU 텍스트(10KB) 저장",
    suite: "performance",
    passed,
    threshold: "p95 <= 150ms, p99 <= 300ms, errors = 0",
    metrics: { ...summary, errorCount },
  };
}

async function runP2(replicas: string[]): Promise<BenchmarkCaseResult> {
  const session = await seedSession({
    email: "poc-p2@dropbay.local",
    name: "PoC P2",
  });
  await clearUserItems(session.userId);

  const pool = getPgPool();
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
  const values: string[] = [];
  const params: unknown[] = [session.userId, expiresAt];
  for (let i = 0; i < 200; i += 1) {
    values.push(`(gen_random_uuid(), $1, 'text', 'p2 item ${i}', 16, 16, 'active', $2)`);
  }
  await pool.query(
    `INSERT INTO items (id, owner_id, kind, text_body, declared_size, verified_size, status, expires_at)
     VALUES ${values.join(", ")}`,
    params,
  );

  const vuCount = 50;
  const totalRequests = 200;
  const vuCookies = await Promise.all(
    Array.from({ length: vuCount }, (_, i) =>
      warmupSessionCookie(replicas[i % replicas.length]!, session.cookieHeader),
    ),
  );
  const latencies: number[] = [];
  let errorCount = 0;
  let minReturnedItems = Number.POSITIVE_INFINITY;

  await runWithConcurrency(totalRequests, vuCount, async (idx) => {
    const targetUrl = replicas[idx % replicas.length]!;
    const cookieHeader = vuCookies[idx % vuCount]!;
    const { durationMs, value: res } = await measureMs(() =>
      fetch(`${targetUrl}/api/items`, {
        headers: { Cookie: cookieHeader },
      }),
    );
    latencies.push(durationMs);
    if (res.status !== 200) {
      errorCount += 1;
      return;
    }
    const data = (await res.json()) as { items?: unknown[] };
    const count = data.items?.length ?? 0;
    if (count < minReturnedItems) {
      minReturnedItems = count;
    }
  });

  await clearUserItems(session.userId);

  const summary = percentiles(latencies);
  const passed =
    errorCount === 0 &&
    minReturnedItems === 200 &&
    summary.p95 <= 100 &&
    summary.p99 <= 250;

  return {
    id: "P2",
    name: "200건 보유 계정 GET /api/items (50 VU)",
    suite: "performance",
    passed,
    threshold: "p95 <= 100ms, p99 <= 250ms, items = 200",
    metrics: { ...summary, errorCount, minReturnedItems },
  };
}

async function runP3(replicas: string[]): Promise<BenchmarkCaseResult> {
  const vuCount = 50;
  const rounds = 4;
  const sessions = await Promise.all(
    Array.from({ length: vuCount }, (_, i) =>
      seedSession({ email: `poc-p3-${i}@dropbay.local`, name: `PoC P3 ${i}` }),
    ),
  );
  await Promise.all(sessions.map((s) => clearUserItems(s.userId)));

  const vuCookies = await Promise.all(
    sessions.map((s, i) =>
      warmupSessionCookie(replicas[i % replicas.length]!, s.cookieHeader),
    ),
  );

  const latencies: number[] = [];
  let errorCount = 0;

  await runWithConcurrency(vuCount * rounds, vuCount, async (idx) => {
    const targetUrl = replicas[idx % replicas.length]!;
    const cookieHeader = vuCookies[idx % vuCount]!;
    const { durationMs, value: res } = await measureMs(() =>
      fetch(`${targetUrl}/api/uploads/presign`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Cookie: cookieHeader,
        },
        body: JSON.stringify({
          fileName: `p3-${idx}.bin`,
          mimeType: "application/octet-stream",
          declaredSize: 1024 * 1024,
        }),
      }),
    );
    latencies.push(durationMs);
    if (res.status !== 201) {
      errorCount += 1;
    }
  });

  await Promise.all(sessions.map((s) => clearUserItems(s.userId)));

  const summary = percentiles(latencies);
  const passed = errorCount === 0 && summary.p95 <= 120;

  return {
    id: "P3",
    name: "POST /api/uploads/presign (50 VU)",
    suite: "performance",
    passed,
    threshold: "p95 <= 120ms, errors = 0",
    metrics: { ...summary, errorCount },
  };
}

async function runP4(
  replicaA: string,
  replicaAPid?: number,
): Promise<BenchmarkCaseResult> {
  const session = await seedSession({
    email: "poc-p4@dropbay.local",
    name: "PoC P4",
  });
  await clearUserItems(session.userId);

  const rssBeforeMb = readProcessRssMb(replicaAPid);
  let rssPeakMb = rssBeforeMb ?? 0;

  const partSize = 16 * MB;
  const partCount = 32;
  const totalBytes = partSize * partCount;

  const presignRes = await fetch(`${replicaA}/api/uploads/presign`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Cookie: session.cookieHeader,
    },
    body: JSON.stringify({
      fileName: "p4-512mb.bin",
      mimeType: "application/octet-stream",
      declaredSize: totalBytes,
    }),
  });
  if (presignRes.status !== 201) {
    throw new Error(`P4 presign failed: ${presignRes.status}`);
  }
  const presignData = (await presignRes.json()) as {
    itemId: string;
    mode: string;
    uploadId: string;
    parts: Array<{ partNumber: number; uploadUrl: string }>;
  };

  if (presignData.mode !== "multipart" || presignData.parts.length !== partCount) {
    throw new Error(`P4 unexpected presign mode/parts: ${presignData.mode}/${presignData.parts.length}`);
  }

  const chunkBuffer = Buffer.alloc(partSize, 0x50);
  const uploadedParts = await runWithConcurrency(
    presignData.parts.length,
    4,
    async (idx) => {
      const part = presignData.parts[idx]!;
      const putRes = await fetch(part.uploadUrl, {
        method: "PUT",
        body: chunkBuffer,
      });
      if (!putRes.ok) {
        throw new Error(`P4 part ${part.partNumber} PUT failed: ${putRes.status}`);
      }
      const etag = putRes.headers.get("etag");
      if (!etag) {
        throw new Error(`P4 part ${part.partNumber} missing ETag`);
      }
      const currentRss = readProcessRssMb(replicaAPid);
      if (currentRss !== null && currentRss > rssPeakMb) {
        rssPeakMb = currentRss;
      }
      return { partNumber: part.partNumber, etag };
    },
  );

  uploadedParts.sort((a, b) => a.partNumber - b.partNumber);

  const completeRes = await fetch(
    `${replicaA}/api/uploads/${presignData.itemId}/complete`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: session.cookieHeader,
      },
      body: JSON.stringify({
        uploadId: presignData.uploadId,
        parts: uploadedParts,
      }),
    },
  );
  if (completeRes.status !== 200) {
    throw new Error(`P4 complete failed: ${completeRes.status}`);
  }

  const rssAfterMb = readProcessRssMb(replicaAPid);
  if (rssAfterMb !== null && rssAfterMb > rssPeakMb) {
    rssPeakMb = rssAfterMb;
  }

  const rssDeltaMb =
    rssBeforeMb !== null && rssAfterMb !== null
      ? Number((rssPeakMb - rssBeforeMb).toFixed(2))
      : null;

  const s3 = getS3Client();
  const bucket = getS3Bucket();
  await s3
    .send(
      new DeleteObjectCommand({
        Bucket: bucket,
        Key: `u/${session.userId}/${presignData.itemId}`,
      }),
    )
    .catch(() => undefined);
  await clearUserItems(session.userId);

  const passed = rssDeltaMb !== null ? rssDeltaMb < 20 : false;

  return {
    id: "P4",
    name: "512MB Multipart 직전송 + complete 중 Replica A RSS 증가량",
    suite: "performance",
    passed,
    threshold: "RSS delta < 20MB (replica-a-pid required)",
    metrics: {
      rssBeforeMb,
      rssPeakMb: rssBeforeMb !== null ? rssPeakMb : null,
      rssAfterMb,
      rssDeltaMb,
      totalBytes,
      partCount,
    },
  };
}

export async function runPerformanceSuite(options?: {
  replicaAPid?: number;
}): Promise<BenchmarkCaseResult[]> {
  const { replicaA, replicaB } = getReplicaUrls();
  const replicas = [replicaA, replicaB];
  const results: BenchmarkCaseResult[] = [];
  results.push(await runP1(replicas));
  results.push(await runP2(replicas));
  results.push(await runP3(replicas));
  results.push(await runP4(replicaA, options?.replicaAPid));
  return results;
}
