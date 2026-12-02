import {
  clearUserItems,
  getPgPool,
  getReplicaUrls,
  percentiles,
  readProcessRssMb,
  seedSession,
  type BenchmarkCaseResult,
} from "./helpers/seedSession";

type SseConnState = {
  controller: AbortController;
  pump: Promise<void>;
  connected: boolean;
};

export async function runSse500Suite(options?: {
  replicaAPid?: number;
  replicaBPid?: number;
}): Promise<BenchmarkCaseResult[]> {
  const { replicaA, replicaB } = getReplicaUrls();
  const session = await seedSession({
    email: "poc-sse500@dropbay.local",
    name: "PoC SSE 500",
  });
  await clearUserItems(session.userId);

  const rssBeforeA = readProcessRssMb(options?.replicaAPid);
  const rssBeforeB = readProcessRssMb(options?.replicaBPid);

  const totalConnections = 500;
  const perReplica = 250;
  const broadcastCount = 20;

  let activeConnectedCount = 0;
  let allConnectedResolve: (() => void) | null = null;
  const allConnectedPromise = new Promise<void>((resolve) => {
    allConnectedResolve = resolve;
  });

  let currentTargetMarker: string | null = null;
  let currentStartMs = 0;
  let currentReceivedCount = 0;
  let currentBroadcastResolve: (() => void) | null = null;
  const deliveryLatencies: number[] = [];

  const connections: SseConnState[] = [];

  const openConnection = async (baseUrl: string): Promise<void> => {
    const controller = new AbortController();
    const res = await fetch(`${baseUrl}/api/events/stream`, {
      headers: { Cookie: session.cookieHeader },
      signal: controller.signal,
    });
    if (!res.ok || !res.body) {
      controller.abort();
      throw new Error(`SSE connect failed (${baseUrl}): ${res.status}`);
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    const state: SseConnState = {
      controller,
      connected: false,
      pump: Promise.resolve(),
    };

    state.pump = (async () => {
      let buffer = "";
      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          let splitIdx = buffer.indexOf("\n\n");
          while (splitIdx !== -1) {
            const frame = buffer.slice(0, splitIdx);
            buffer = buffer.slice(splitIdx + 2);
            if (!state.connected && frame.includes(": connected")) {
              state.connected = true;
              activeConnectedCount += 1;
              if (activeConnectedCount === totalConnections) {
                allConnectedResolve?.();
                allConnectedResolve = null;
              }
            } else if (frame.includes("event: item.created")) {
              const dataLine = frame
                .split("\n")
                .find((line) => line.startsWith("data: "));
              if (dataLine && currentTargetMarker) {
                const payload = JSON.parse(dataLine.slice(6)) as {
                  item?: { id?: string; textBody?: string | null };
                };
                if (payload.item?.textBody === currentTargetMarker) {
                  deliveryLatencies.push(
                    Number((performance.now() - currentStartMs).toFixed(2)),
                  );
                  currentReceivedCount += 1;
                  if (currentReceivedCount === totalConnections) {
                    currentBroadcastResolve?.();
                    currentBroadcastResolve = null;
                  }
                }
              }
            }
            splitIdx = buffer.indexOf("\n\n");
          }
        }
      } catch {
        // Aborted on cleanup
      }
    })();

    connections.push(state);
  };

  let pgConnections = 0;
  let rssDuringA: number | null = null;
  let rssDuringB: number | null = null;

  try {
    // Open 250 on Replica A and 250 on Replica B in batches of 50
    const targets = [
      ...Array.from({ length: perReplica }, () => replicaA),
      ...Array.from({ length: perReplica }, () => replicaB),
    ];
    for (let i = 0; i < targets.length; i += 50) {
      const batch = targets.slice(i, i + 50);
      await Promise.all(batch.map((url) => openConnection(url)));
    }

    await Promise.race([
      allConnectedPromise,
      new Promise((_, reject) =>
        setTimeout(
          () =>
            reject(
              new Error(
                `Timed out waiting for 500 SSE connections (got ${activeConnectedCount})`,
              ),
            ),
          15_000,
        ),
      ),
    ]);

    for (let i = 0; i < broadcastCount; i += 1) {
      const publishUrl = i % 2 === 0 ? replicaA : replicaB;
      const marker = `sse500-${i}-${Date.now()}`;
      currentReceivedCount = 0;
      currentTargetMarker = marker;
      const waitAll = new Promise<void>((resolve, reject) => {
        const timer = setTimeout(
          () =>
            reject(
              new Error(
                `Broadcast ${i} timed out (received ${currentReceivedCount}/${totalConnections})`,
              ),
            ),
          10_000,
        );
        currentBroadcastResolve = () => {
          clearTimeout(timer);
          resolve();
        };
      });

      currentStartMs = performance.now();
      const res = await fetch(`${publishUrl}/api/items/text`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Cookie: session.cookieHeader,
        },
        body: JSON.stringify({ textBody: marker }),
      });
      if (res.status !== 201) {
        throw new Error(`SSE-500 broadcast POST failed: ${res.status}`);
      }
      await res.json();

      await waitAll;
      currentTargetMarker = null;
    }

    const pool = getPgPool();
    const pgRes = await pool.query<{ cnt: number }>(
      `SELECT count(*)::int AS cnt FROM pg_stat_activity WHERE datname = current_database()`,
    );
    pgConnections = pgRes.rows[0]?.cnt ?? 0;

    rssDuringA = readProcessRssMb(options?.replicaAPid);
    rssDuringB = readProcessRssMb(options?.replicaBPid);
  } finally {
    for (const conn of connections) {
      conn.controller.abort();
    }
    await Promise.all(connections.map((c) => c.pump.catch(() => undefined)));
    await clearUserItems(session.userId);
  }

  const latencySummary = percentiles(deliveryLatencies);
  const passed =
    activeConnectedCount === totalConnections &&
    deliveryLatencies.length === totalConnections * broadcastCount &&
    latencySummary.p95 <= 1000;

  return [
    {
      id: "L3",
      name: "500 동시 SSE 연결(250+250) 브로드캐스트 20회",
      suite: "sse",
      passed,
      threshold: "p95 <= 1000ms, 500 connections, 10000 deliveries",
      metrics: {
        activeConnectedCount,
        broadcastCount,
        expectedDeliveries: totalConnections * broadcastCount,
        actualDeliveries: deliveryLatencies.length,
        ...latencySummary,
        pgConnections,
        rssBeforeA,
        rssDuringA,
        rssBeforeB,
        rssDuringB,
      },
    },
  ];
}
