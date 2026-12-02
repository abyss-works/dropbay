import "server-only";
import { and, desc, eq, gt, isNotNull, isNull, lt, or, sql } from "drizzle-orm";
import { err, ok, type Result } from "@/domain/result";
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

type DbExecutor = Pick<ReturnType<typeof getDb>, "select" | "execute">;

async function sumOwnerBytes(
  executor: DbExecutor,
  ownerId: string,
  now: Date,
  statuses: Array<"active" | "pending">,
): Promise<number> {
  const statusFilter =
    statuses.length === 1
      ? eq(items.status, statuses[0]!)
      : or(...statuses.map((status) => eq(items.status, status)));

  const [row] = await executor
    .select({
      total: sql<string>`COALESCE(SUM(COALESCE(${items.verifiedSize}, ${items.declaredSize})), 0)`,
    })
    .from(items)
    .where(
      and(
        eq(items.ownerId, ownerId),
        statusFilter,
        or(isNull(items.expiresAt), gt(items.expiresAt, now)),
      ),
    );

  return Number(row?.total ?? 0);
}

async function computeOwnerUsedBytes(
  executor: DbExecutor,
  ownerId: string,
  now: Date,
): Promise<number> {
  return sumOwnerBytes(executor, ownerId, now, ["active", "pending"]);
}

async function computeOwnerActiveBytes(
  executor: DbExecutor,
  ownerId: string,
  now: Date,
): Promise<number> {
  return sumOwnerBytes(executor, ownerId, now, ["active"]);
}

async function lockOwnerRow(executor: DbExecutor, ownerId: string): Promise<void> {
  await executor.execute(
    sql`SELECT id FROM "user" WHERE id = ${ownerId} FOR UPDATE`,
  );
}

/**
 * Lists active, non-expired items owned by a user, newest first.
 */
export async function listActiveItemsByOwner(
  ownerId: string,
  now: Date,
  limit: number,
): Promise<ItemRow[]> {
  return getDb()
    .select()
    .from(items)
    .where(
      and(
        eq(items.ownerId, ownerId),
        eq(items.status, "active"),
        or(isNull(items.expiresAt), gt(items.expiresAt, now)),
      ),
    )
    .orderBy(desc(items.createdAt))
    .limit(limit);
}

/**
 * Fetches a single item owned by the specified user.
 */
export async function getOwnedItemById(
  id: string,
  ownerId: string,
): Promise<ItemRow | null> {
  const [row] = await getDb()
    .select()
    .from(items)
    .where(and(eq(items.id, id), eq(items.ownerId, ownerId)))
    .limit(1);
  return row ?? null;
}

/**
 * Fetches a single item by ID regardless of owner.
 */
export async function getItemById(id: string): Promise<ItemRow | null> {
  const [row] = await getDb()
    .select()
    .from(items)
    .where(eq(items.id, id))
    .limit(1);
  return row ?? null;
}

/**
 * Creates an active anonymous text item (ownerId is null).
 */
export async function createAnonActiveTextItem(params: {
  textBody: string;
  declaredSize: number;
  expiresAt: Date;
}): Promise<ItemRow> {
  return createItem({
    ownerId: null,
    kind: "text",
    textBody: params.textBody,
    declaredSize: params.declaredSize,
    verifiedSize: params.declaredSize,
    status: "active",
    expiresAt: params.expiresAt,
  });
}

/**
 * Creates a pending anonymous file item (ownerId is null).
 */
export async function createAnonPendingFileItem(params: {
  id: string;
  fileName: string;
  mimeType: string;
  declaredSize: number;
  objectKey: string;
  expiresAt: Date;
}): Promise<ItemRow> {
  return createItem({
    id: params.id,
    ownerId: null,
    kind: "file",
    fileName: params.fileName,
    mimeType: params.mimeType,
    declaredSize: params.declaredSize,
    objectKey: params.objectKey,
    status: "pending",
    expiresAt: params.expiresAt,
  });
}

/**
 * Promotes a pending anonymous file item to active with its verified size.
 */
export async function confirmAnonUpload(
  id: string,
  verifiedSize: number,
): Promise<ItemRow | null> {
  const [updated] = await getDb()
    .update(items)
    .set({ status: "active", verifiedSize })
    .where(
      and(
        eq(items.id, id),
        isNull(items.ownerId),
        eq(items.status, "pending"),
      ),
    )
    .returning();
  return updated ?? null;
}

/**
 * Returns total bytes occupied by active and non-expired pending items for an owner.
 */
export async function getOwnerUsedBytes(
  ownerId: string,
  now: Date,
): Promise<number> {
  return computeOwnerUsedBytes(getDb(), ownerId, now);
}

export type QuotaItemResult = {
  item: ItemRow;
  usedBytes: number;
};

/**
 * Atomically checks account quota under an owner row lock and inserts an active text item.
 */
export async function createActiveTextItemWithQuota(params: {
  ownerId: string;
  textBody: string;
  declaredSize: number;
  expiresAt: Date | null;
  quotaBytes: number;
  now: Date;
}): Promise<Result<QuotaItemResult, "QUOTA_EXCEEDED">> {
  return getDb().transaction(async (tx) => {
    await lockOwnerRow(tx, params.ownerId);
    const currentUsed = await computeOwnerUsedBytes(tx, params.ownerId, params.now);
    const nextUsed = currentUsed + params.declaredSize;
    if (nextUsed > params.quotaBytes) {
      return err("QUOTA_EXCEEDED");
    }

    const [created] = await tx
      .insert(items)
      .values({
        ownerId: params.ownerId,
        kind: "text",
        textBody: params.textBody,
        declaredSize: params.declaredSize,
        verifiedSize: params.declaredSize,
        status: "active",
        expiresAt: params.expiresAt,
      })
      .returning();

    if (!created) {
      throw new Error("Failed to insert active text item");
    }

    return ok({ item: created, usedBytes: nextUsed });
  });
}

/**
 * Atomically checks account quota under an owner row lock and inserts a pending file item.
 */
export async function createPendingFileItemWithQuota(params: {
  id: string;
  ownerId: string;
  fileName: string;
  mimeType: string;
  declaredSize: number;
  objectKey: string;
  expiresAt: Date | null;
  quotaBytes: number;
  now: Date;
}): Promise<Result<QuotaItemResult, "QUOTA_EXCEEDED">> {
  return getDb().transaction(async (tx) => {
    await lockOwnerRow(tx, params.ownerId);
    const currentUsed = await computeOwnerUsedBytes(tx, params.ownerId, params.now);
    const nextUsed = currentUsed + params.declaredSize;
    if (nextUsed > params.quotaBytes) {
      return err("QUOTA_EXCEEDED");
    }

    const [created] = await tx
      .insert(items)
      .values({
        id: params.id,
        ownerId: params.ownerId,
        kind: "file",
        fileName: params.fileName,
        mimeType: params.mimeType,
        declaredSize: params.declaredSize,
        objectKey: params.objectKey,
        status: "pending",
        expiresAt: params.expiresAt,
      })
      .returning();

    if (!created) {
      throw new Error("Failed to insert pending file item");
    }

    return ok({ item: created, usedBytes: nextUsed });
  });
}

/**
 * Atomically re-checks quota under an owner row lock and promotes a pending item to active.
 */
export async function confirmUploadWithQuota(params: {
  id: string;
  ownerId: string;
  verifiedSize: number;
  quotaBytes: number;
  now: Date;
}): Promise<Result<QuotaItemResult, "NOT_FOUND" | "QUOTA_EXCEEDED">> {
  return getDb().transaction(async (tx) => {
    await lockOwnerRow(tx, params.ownerId);

    const [existing] = await tx
      .select()
      .from(items)
      .where(
        and(
          eq(items.id, params.id),
          eq(items.ownerId, params.ownerId),
          eq(items.status, "pending"),
        ),
      )
      .limit(1);

    if (!existing) {
      return err("NOT_FOUND");
    }

    const activeUsed = await computeOwnerActiveBytes(
      tx,
      params.ownerId,
      params.now,
    );
    const nextUsed = activeUsed + params.verifiedSize;
    if (nextUsed > params.quotaBytes) {
      await tx
        .update(items)
        .set({ status: "deleted", textBody: null })
        .where(
          and(
            eq(items.id, params.id),
            eq(items.ownerId, params.ownerId),
            eq(items.status, "pending"),
          ),
        );
      return err("QUOTA_EXCEEDED");
    }

    const [updated] = await tx
      .update(items)
      .set({
        status: "active",
        verifiedSize: params.verifiedSize,
      })
      .where(
        and(
          eq(items.id, params.id),
          eq(items.ownerId, params.ownerId),
          eq(items.status, "pending"),
        ),
      )
      .returning();

    if (!updated) {
      return err("NOT_FOUND");
    }

    return ok({ item: updated, usedBytes: nextUsed });
  });
}

/**
 * Marks an owned active or pending item as deleted.
 */
export async function markOwnedItemDeleted(
  id: string,
  ownerId: string,
): Promise<ItemRow | null> {
  const [updated] = await getDb()
    .update(items)
    .set({ status: "deleted", textBody: null })
    .where(
      and(
        eq(items.id, id),
        eq(items.ownerId, ownerId),
        or(eq(items.status, "active"), eq(items.status, "pending")),
      ),
    )
    .returning();
  return updated ?? null;
}
