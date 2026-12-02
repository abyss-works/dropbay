import { LIMITS } from "@/domain/limits";
import {
  findExpiredOrStalePendingItems,
  markItemCleaned,
} from "@/server/data/items";
import { revokeExpiredShares } from "@/server/data/shares";
import { closeDb } from "@/server/db/client";
import { deleteStoredObject } from "@/server/storage/objectStorage";

async function main() {
  const now = new Date();
  const stalePendingBefore = new Date(
    now.getTime() - LIMITS.PENDING_UPLOAD_TTL_MS,
  );

  let cleanedCount = 0;

  while (true) {
    const candidates = await findExpiredOrStalePendingItems(
      now,
      stalePendingBefore,
      100,
    );
    if (candidates.length === 0) {
      break;
    }

    for (const item of candidates) {
      if (item.objectKey) {
        await deleteStoredObject(item.objectKey);
      }
      const nextStatus = item.status === "pending" ? "deleted" : "expired";
      const updated = await markItemCleaned(item.id, nextStatus);
      if (updated) {
        cleanedCount += 1;
      }
    }
  }

  const revokedSharesCount = await revokeExpiredShares(now);

  console.log(
    `Cleanup completed. Cleaned items: ${cleanedCount}, Revoked shares: ${revokedSharesCount}`,
  );
}

main()
  .catch((error: unknown) => {
    console.error("Cleanup job failed:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await closeDb();
  });
