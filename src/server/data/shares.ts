import "server-only";
import { and, desc, eq, gt, isNotNull, isNull, lt, or, sql } from "drizzle-orm";
import { LIMITS } from "@/domain/limits";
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
 * Atomically increments downloadCount when the share is active, below maxDownloads, and below max failures.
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
        lt(shares.failedAttempts, LIMITS.SHARE_CODE_MAX_FAILURES),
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
 * Atomically increments failedAttempts and revokes the share when reaching SHARE_CODE_MAX_FAILURES.
 */
export async function incrementShareFailedAttempts(
  id: string,
  now: Date,
): Promise<ShareRow | null> {
  const nowIso = now.toISOString();
  const [updated] = await getDb()
    .update(shares)
    .set({
      failedAttempts: sql`${shares.failedAttempts} + 1`,
      revokedAt: sql`CASE WHEN ${shares.failedAttempts} + 1 >= ${LIMITS.SHARE_CODE_MAX_FAILURES} THEN COALESCE(${shares.revokedAt}, ${nowIso}::timestamptz) ELSE ${shares.revokedAt} END`,
    })
    .where(eq(shares.id, id))
    .returning();
  return updated ?? null;
}

/**
 * Finds an active, non-expired, non-revoked share matching the given code hash.
 */
export async function findActiveShareByCodeHash(
  codeHash: string,
  now: Date,
): Promise<ShareRow | null> {
  const [row] = await getDb()
    .select()
    .from(shares)
    .where(
      and(
        eq(shares.mode, "code"),
        eq(shares.codeHash, codeHash),
        isNull(shares.revokedAt),
        lt(shares.failedAttempts, LIMITS.SHARE_CODE_MAX_FAILURES),
        or(isNull(shares.expiresAt), gt(shares.expiresAt, now)),
      ),
    )
    .limit(1);
  return row ?? null;
}

/**
 * Finds a link share by its token hash (including expired/revoked for status inspection).
 */
export async function findShareByTokenHash(
  tokenHash: string,
): Promise<ShareRow | null> {
  const [row] = await getDb()
    .select()
    .from(shares)
    .where(and(eq(shares.mode, "link"), eq(shares.tokenHash, tokenHash)))
    .limit(1);
  return row ?? null;
}

/**
 * Lists active, non-expired, non-revoked shares for an item, newest first.
 */
export async function listSharesByItemId(
  itemId: string,
  now: Date,
): Promise<ShareRow[]> {
  return getDb()
    .select()
    .from(shares)
    .where(
      and(
        eq(shares.itemId, itemId),
        isNull(shares.revokedAt),
        lt(shares.failedAttempts, LIMITS.SHARE_CODE_MAX_FAILURES),
        or(isNull(shares.expiresAt), gt(shares.expiresAt, now)),
      ),
    )
    .orderBy(desc(shares.createdAt));
}

/**
 * Fetches a share record by its ID.
 */
export async function getShareById(id: string): Promise<ShareRow | null> {
  const [row] = await getDb()
    .select()
    .from(shares)
    .where(eq(shares.id, id))
    .limit(1);
  return row ?? null;
}

/**
 * Revokes a share record if not already revoked.
 */
export async function revokeShareById(
  id: string,
  now: Date,
): Promise<ShareRow | null> {
  const [updated] = await getDb()
    .update(shares)
    .set({ revokedAt: now })
    .where(and(eq(shares.id, id), isNull(shares.revokedAt)))
    .returning();
  return updated ?? null;
}

/**
 * Revokes all expired shares that have not yet been revoked.
 */
export async function revokeExpiredShares(now: Date): Promise<number> {
  const updated = await getDb()
    .update(shares)
    .set({ revokedAt: now })
    .where(
      and(
        isNull(shares.revokedAt),
        isNotNull(shares.expiresAt),
        lt(shares.expiresAt, now),
      ),
    )
    .returning({ id: shares.id });
  return updated.length;
}
