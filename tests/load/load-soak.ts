import {
  clearUserItems,
  getPgPool,
  getReplicaUrls,
  readProcessRssMb,
  seedSession,
  type BenchmarkCaseResult,
} from "./helpers/seedSession";

async function runL1(
  replicaA: string,
  replicaB: string,
  replicaAPid?: number,
  replicaBPid?: number,
): Promise<BenchmarkCaseResult> {
  const durationSec = Number(process.env.POC_L1_DURATION_SEC ?? "300");
  const vuCount = 100;

  const sessions = await Promise.all(
    Array.from({ length: vuCount }, (_, i) =>
      seedSession({ email: `poc-l1-${i}@dropbay.local`, name: `PoC L1 ${i}` }),
    ),
  );
  await Promise.all(sessions.map((s) => clearUserItems(s.userId)));

  const pool = getPgPool();
  const startTime = Date.now();
  const endTime = startTime + durationSec * 1000;

  let totalRequests = 0;
  let errorCount = 0;
  let maxPgConnections = 0;

  const rssSamples: Array<{
    elapsedSec: number;
    replicaAMb: number | null;
    replicaBMb: number | null;
    pgConnections: number;
  }> = [];

  const sampler = setInterval(() => {
    void (async () => {
      const elapsedSec = Math.round((Date.now() - startTime) / 1000);
      const replicaAMb = readProcessRssMb(replicaAPid);
      const replicaBMb = readProcessRssMb(replicaBPid);
      let pgConnections = 0;
      try {
        const res = await pool.query<{ cnt: number }>(
          `SELECT count(*)::int AS cnt FROM pg_stat_activity WHERE datname = current_database()`,
        );
        pgConnections = res.rows[0]?.cnt ?? 0;
        if (pgConnections > maxPgConnections) {
          maxPgConnections = pgConnections;
        }
      } catch {
        // Ignore transient sampler error
      }
      rssSamples.push({ elapsedSec, replicaAMb, replicaBMb, pgConnections });
    })();
  }, 15_000);

  const vuTasks = sessions.map(async (session, vuIdx) => {
    let iter = 0;
    while (Date.now() < endTime) {
      const baseUrl = (vuIdx + iter) % 2 === 0 ? replicaA : replicaB;
      iter += 1;

      try {
        // 1. List items
        totalRequests += 1;
        const listRes = await fetch(`${baseUrl}/api/items`, {
          headers: { Cookie: session.cookieHeader },
        });
        if (listRes.status !== 200) {
          errorCount += 1;
        }

        if (Date.now() >= endTime) break;

        // 2. Create text item
        totalRequests += 1;
        const textRes = await fetch(`${baseUrl}/api/items/text`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Cookie: session.cookieHeader,
          },
          body: JSON.stringify({ textBody: `L1 soak vu=${vuIdx} iter=${iter}` }),
        });
        if (textRes.status !== 201) {
          errorCount += 1;
        } else {
          const { item } = (await textRes.json()) as { item: { id: string } };

          if (Date.now() < endTime) {
            // 3. Create share
            totalRequests += 1;
            const shareRes = await fetch(`${baseUrl}/api/shares`, {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
                Cookie: session.cookieHeader,
              },
              body: JSON.stringify({ itemId: item.id, mode: "link" }),
            });
            if (shareRes.status !== 201) {
              errorCount += 1;
            }
          }
        }

        if (Date.now() >= endTime) break;

        // 4. Presign upload (64KB to stay well below 2GB quota over 5 min)
        totalRequests += 1;
        const presignRes = await fetch(`${baseUrl}/api/uploads/presign`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Cookie: session.cookieHeader,
          },
          body: JSON.stringify({
            fileName: `l1-${vuIdx}-${iter}.bin`,
            mimeType: "application/octet-stream",
            declaredSize: 64 * 1024,
          }),
        });
        if (presignRes.status !== 201) {
          errorCount += 1;
        }
      } catch {
        errorCount += 1;
      }
    }
  });

  await Promise.all(vuTasks);
  clearInterval(sampler);

  // Final sample
  const finalPgRes = await pool.query<{ cnt: number; maxConns: string }>(
    `SELECT count(*)::int AS cnt, current_setting('max_connections') AS "maxConns"
     FROM pg_stat_activity WHERE datname = current_database()`,
  );
  const pgMaxSetting = Number(finalPgRes.rows[0]?.maxConns ?? "100");
  const finalPgConns = finalPgRes.rows[0]?.cnt ?? 0;
  if (finalPgConns > maxPgConnections) {
    maxPgConnections = finalPgConns;
  }
  rssSamples.push({
    elapsedSec: Math.round((Date.now() - startTime) / 1000),
    replicaAMb: readProcessRssMb(replicaAPid),
    replicaBMb: readProcessRssMb(replicaBPid),
    pgConnections: finalPgConns,
  });

  await Promise.all(sessions.map((s) => clearUserItems(s.userId)));

  const errorRate = totalRequests > 0 ? errorCount / totalRequests : 1;
  const errorRatePct = Number((errorRate * 100).toFixed(4));

  const aSamples = rssSamples
    .map((s) => s.replicaAMb)
    .filter((v): v is number => v !== null);
  const bSamples = rssSamples
    .map((s) => s.replicaBMb)
    .filter((v): v is number => v !== null);

  const aGrowthMb =
    aSamples.length >= 2
      ? Number((aSamples[aSamples.length - 1]! - aSamples[0]!).toFixed(2))
      : null;
  const bGrowthMb =
    bSamples.length >= 2
      ? Number((bSamples[bSamples.length - 1]! - bSamples[0]!).toFixed(2))
      : null;

  const midSec = durationSec / 2;
  const computePostWarmupGrowth = (
    pickMb: (s: (typeof rssSamples)[number]) => number | null,
  ): number | null => {
    const valid = rssSamples
      .map((s) => ({ elapsedSec: s.elapsedSec, mb: pickMb(s) }))
      .filter((s): s is { elapsedSec: number; mb: number } => s.mb !== null);
    if (valid.length < 2) {
      return null;
    }
    const midSample =
      valid.find((s) => s.elapsedSec >= midSec) ??
      valid[Math.floor(valid.length / 2)]!;
    const lastSample = valid[valid.length - 1]!;
    return Number((lastSample.mb - midSample.mb).toFixed(2));
  };

  const aPostWarmupGrowthMb = computePostWarmupGrowth((s) => s.replicaAMb);
  const bPostWarmupGrowthMb = computePostWarmupGrowth((s) => s.replicaBMb);

  const noLeak =
    (aPostWarmupGrowthMb === null || aPostWarmupGrowthMb < 30) &&
    (bPostWarmupGrowthMb === null || bPostWarmupGrowthMb < 30);
  const noPgExhaustion = maxPgConnections < pgMaxSetting;
  const passed = errorRate < 0.001 && noLeak && noPgExhaustion;

  return {
    id: "L1",
    name: `100 VU 혼합 부하 ${durationSec}초 연속 실행`,
    suite: "load",
    passed,
    threshold: "errorRate < 0.1%, postWarmupGrowthMb < 30, no PG exhaustion",
    metrics: {
      durationSec,
      totalRequests,
      errorCount,
      errorRatePct,
      maxPgConnections,
      pgMaxSetting,
      aGrowthMb,
      bGrowthMb,
      aPostWarmupGrowthMb,
      bPostWarmupGrowthMb,
      rssSampleCount: rssSamples.length,
      rssSamples,
    },
  };
}

async function runL2(replicaA: string, replicaB: string): Promise<BenchmarkCaseResult> {
  const session = await seedSession({
    email: "poc-l2@dropbay.local",
    name: "PoC L2",
  });
  await clearUserItems(session.userId);

  const spikeIp = `10.88.${Math.floor(Math.random() * 200) + 1}.${Math.floor(Math.random() * 200) + 1}`;
  const startMs = performance.now();

  const requests = Array.from({ length: 300 }, (_, i) => {
    const baseUrl = i % 2 === 0 ? replicaA : replicaB;
    if (i < 200) {
      return fetch(`${baseUrl}/api/anon/items/text`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Forwarded-For": spikeIp,
        },
        body: JSON.stringify({ textBody: `L2 spike ${i}` }),
      });
    }
    return fetch(`${baseUrl}/api/items`, {
      headers: { Cookie: session.cookieHeader },
    });
  });

  const responses = await Promise.all(requests);
  const spikeElapsedMs = Number((performance.now() - startMs).toFixed(2));

  const anonStatuses: Record<number, number> = {};
  const authStatuses: Record<number, number> = {};

  responses.forEach((res, idx) => {
    if (idx < 200) {
      anonStatuses[res.status] = (anonStatuses[res.status] ?? 0) + 1;
    } else {
      authStatuses[res.status] = (authStatuses[res.status] ?? 0) + 1;
    }
  });

  // Verify immediate & <=10s recovery of both replicas
  const recoveryStart = performance.now();
  const [healthA, healthB, itemsAfter] = await Promise.all([
    fetch(`${replicaA}/api/health`),
    fetch(`${replicaB}/api/health`),
    fetch(`${replicaA}/api/items`, {
      headers: { Cookie: session.cookieHeader },
    }),
  ]);
  const recoveryMs = Number((performance.now() - recoveryStart).toFixed(2));

  const rateLimitTriggered = (anonStatuses[429] ?? 0) > 0;
  const authAllOk = (authStatuses[200] ?? 0) === 100;
  const recoveredIn10s =
    healthA.status === 200 &&
    healthB.status === 200 &&
    itemsAfter.status === 200 &&
    recoveryMs <= 10_000;

  const passed =
    spikeElapsedMs <= 10_000 &&
    rateLimitTriggered &&
    authAllOk &&
    recoveredIn10s;

  return {
    id: "L2",
    name: "10초 내 300 동시 요청 스파이크 및 회복",
    suite: "load",
    passed,
    threshold: "429 triggered, 10s recovery, 0 crash/OOM",
    metrics: {
      spikeElapsedMs,
      recoveryMs,
      anonStatuses,
      authStatuses,
      healthAStatus: healthA.status,
      healthBStatus: healthB.status,
      itemsAfterStatus: itemsAfter.status,
    },
  };
}

export async function runLoadSuite(options?: {
  replicaAPid?: number;
  replicaBPid?: number;
}): Promise<BenchmarkCaseResult[]> {
  const { replicaA, replicaB } = getReplicaUrls();
  const results: BenchmarkCaseResult[] = [];
  results.push(
    await runL1(replicaA, replicaB, options?.replicaAPid, options?.replicaBPid),
  );
  results.push(await runL2(replicaA, replicaB));
  return results;
}
