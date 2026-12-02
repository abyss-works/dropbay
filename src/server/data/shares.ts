import "server-only";
import { and, eq, gt, isNull, lt, or, sql } from "drizzle-orm";
import { getDb } from "../db/client";
import { shares, type NewShareRow, type ShareRow } from "../db/schema";

/**
 * Inserts a new share record and returns the created row.
 */
export async function createShare(input: NewShareRow): Promise<ShareRow> {
  const [created] = await getDb().insert(shares).values(input).returning();
  if (!created) {
    throw new Error("Failed to insert share record");
  }
  return created;
}

/**
 * Atomically increments downloadCount when the share is active and below maxDownloads.
 */
export async function consumeShareDownload(
  id: string,
  now: Date,
): Promise<ShareRow | null> {
  const [updated] = await getDb()
    .update(shares)
    .set({
      downloadCount: sql`${shares.downloadCount} + 1`,
    })
    .where(
      and(
        eq(shares.id, id),
        isNull(shares.revokedAt),
        or(isNull(shares.expiresAt), gt(shares.expiresAt, now)),
        or(
          isNull(shares.maxDownloads),
          lt(shares.downloadCount, shares.maxDownloads),
        ),
      ),
    )
    .returning();
  return updated ?? null;
}

/**
 * Atomically increments failedAttempts for a share record.
 */
export async function incrementShareFailedAttempts(
  id: string,
): Promise<ShareRow | null> {
  const [updated] = await getDb()
    .update(shares)
    .set({
      failedAttempts: sql`${shares.failedAttempts} + 1`,
    })
    .where(eq(shares.id, id))
    .returning();
  return updated ?? null;
}
