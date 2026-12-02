import "server-only";
import { pingValkey } from "../cache/valkey";
import { pingDb } from "../db/client";
import { checkStorageHealth } from "../storage/objectStorage";

export type HealthCheckStatus = {
  ok: boolean;
  db: "ok" | "error";
  valkey: "ok" | "degraded";
  storage: "ok" | "error";
};

/**
 * Checks PostgreSQL, Valkey (fail-open), and S3-compatible object storage health.
 */
export async function checkHealth(): Promise<HealthCheckStatus> {
  const [dbOk, valkeyOk, storageOk] = await Promise.all([
    pingDb(),
    pingValkey(),
    checkStorageHealth().catch(() => false),
  ]);

  return {
    ok: dbOk && storageOk,
    db: dbOk ? "ok" : "error",
    valkey: valkeyOk ? "ok" : "degraded",
    storage: storageOk ? "ok" : "error",
  };
}
