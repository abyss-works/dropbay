import { closeDb } from "@/server/db/client";
import { runCleanupExpired } from "@/server/usecases/cleanup";

async function main() {
  const summary = await runCleanupExpired();

  console.log(
    `Cleanup completed. Cleaned items: ${summary.cleanedItems}, Failed items: ${summary.failedItems}, Revoked shares: ${summary.revokedShares}`,
  );

  if (summary.failedItems > 0) {
    process.exitCode = 1;
  }
}

main()
  .catch((error: unknown) => {
    console.error("Cleanup job failed:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await closeDb();
  });
