import "server-only";
import { LIMITS } from "@/domain/limits";
import {
  findExpiredOrStalePendingItems,
  markItemCleaned,
} from "../data/items";
import { revokeExpiredShares } from "../data/shares";
import { deleteStoredObject } from "../storage/objectStorage";

const CLEANUP_BATCH_SIZE = 100;
const MAX_CLEANUP_BATCHES = 1000;

export type CleanupExpiredSummary = {
  cleanedItems: number;
  failedItems: number;
  revokedShares: number;
};

/**
 * Deletes expired and stale pending items from object storage and marks them cleaned,
 * then revokes expired shares. Does not close the shared DB pool so it can be called
 * from both HTTP routes and standalone CLI jobs.
 */
export async function runCleanupExpired(options?: {
  now?: Date;
}): Promise<CleanupExpiredSummary> {
  const now = options?.now ?? new Date();
  const stalePendingBefore = new Date(
    now.getTime() - LIMITS.PENDING_UPLOAD_TTL_MS,
  );

  let cleanedItems = 0;
  let failedItems = 0;
  const failedIds: string[] = [];

  for (let batch = 0; batch < MAX_CLEANUP_BATCHES; batch += 1) {
    const candidates = await findExpiredOrStalePendingItems(
      now,
      stalePendingBefore,
      CLEANUP_BATCH_SIZE,
    );
    const actionable = candidates.filter((item) => !failedIds.includes(item.id));
    if (actionable.length === 0) {
      break;
    }

    let batchProgressed = false;
    for (const item of actionable) {
      try {
        if (item.objectKey) {
          await deleteStoredObject(item.objectKey);
        }
        const nextStatus = item.status === "pending" ? "deleted" : "expired";
        const updated = await markItemCleaned(item.id, nextStatus);
        if (updated) {
          cleanedItems += 1;
          batchProgressed = true;
        }
      } catch (error: unknown) {
        failedItems += 1;
        failedIds.push(item.id);
        console.error(`Failed to clean item ${item.id}:`, error);
      }
    }

    if (!batchProgressed && candidates.length < CLEANUP_BATCH_SIZE) {
      break;
    }
  }

  const revokedShares = await revokeExpiredShares(now);

  return {
    cleanedItems,
    failedItems,
    revokedShares,
  };
}
