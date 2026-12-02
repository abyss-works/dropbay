import "server-only";
import { and, eq, isNotNull, lt, or } from "drizzle-orm";
import { getDb } from "../db/client";
import { items, type ItemRow, type NewItemRow } from "../db/schema";

/**
 * Inserts a new item record and returns the created row.
 */
export async function createItem(input: NewItemRow): Promise<ItemRow> {
  const [created] = await getDb().insert(items).values(input).returning();
  if (!created) {
    throw new Error("Failed to insert item record");
  }
  return created;
}

/**
 * Marks a pending item as active with its verified object size.
 */
export async function confirmItemReady(
  id: string,
  verifiedSize: number,
): Promise<ItemRow | null> {
  const [updated] = await getDb()
    .update(items)
    .set({ status: "active", verifiedSize })
    .where(and(eq(items.id, id), eq(items.status, "pending")))
    .returning();
  return updated ?? null;
}

/**
 * Lists items that are expired or stuck in pending state past the stale threshold.
 */
export async function findExpiredOrStalePendingItems(
  now: Date,
  stalePendingBefore: Date,
  limit = 100,
): Promise<ItemRow[]> {
  return getDb()
    .select()
    .from(items)
    .where(
      or(
        and(
          or(eq(items.status, "active"), eq(items.status, "pending")),
          isNotNull(items.expiresAt),
          lt(items.expiresAt, now),
        ),
        and(eq(items.status, "pending"), lt(items.createdAt, stalePendingBefore)),
      ),
    )
    .limit(limit);
}

/**
 * Marks an item as deleted or expired in an idempotent manner.
 */
export async function markItemCleaned(
  id: string,
  nextStatus: "expired" | "deleted" = "expired",
): Promise<ItemRow | null> {
  const [updated] = await getDb()
    .update(items)
    .set({ status: nextStatus, textBody: null })
    .where(
      and(
        eq(items.id, id),
        or(eq(items.status, "active"), eq(items.status, "pending")),
      ),
    )
    .returning();
  return updated ?? null;
}
