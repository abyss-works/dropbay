import { index, integer, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { items } from "./items";

export const shares = pgTable(
  "shares",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    itemId: uuid("item_id")
      .notNull()
      .references(() => items.id, { onDelete: "cascade" }),
    mode: text("mode", { enum: ["code", "link"] }).notNull(),
    codeHash: text("code_hash"),
    tokenHash: text("token_hash"),
    pinHash: text("pin_hash"),
    maxDownloads: integer("max_downloads"),
    downloadCount: integer("download_count").notNull().default(0),
    failedAttempts: integer("failed_attempts").notNull().default(0),
    expiresAt: timestamp("expires_at", { withTimezone: true }),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("shares_code_hash_idx").on(table.codeHash),
    index("shares_token_hash_idx").on(table.tokenHash),
    index("shares_item_id_idx").on(table.itemId),
  ],
);

export type ShareRow = typeof shares.$inferSelect;
export type NewShareRow = typeof shares.$inferInsert;
