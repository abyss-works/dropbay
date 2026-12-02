import { bigint, index, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { user } from "./auth";

export const items = pgTable(
  "items",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    ownerId: text("owner_id").references(() => user.id, { onDelete: "cascade" }),
    kind: text("kind", { enum: ["text", "file", "image"] }).notNull(),
    textBody: text("text_body"),
    fileName: text("file_name"),
    mimeType: text("mime_type"),
    declaredSize: bigint("declared_size", { mode: "number" }).notNull(),
    verifiedSize: bigint("verified_size", { mode: "number" }),
    objectKey: text("object_key"),
    status: text("status", { enum: ["pending", "ready", "expired", "deleted"] })
      .notNull()
      .default("pending"),
    expiresAt: timestamp("expires_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("items_owner_created_idx").on(table.ownerId, table.createdAt),
    index("items_status_expires_idx").on(table.status, table.expiresAt),
  ],
);

export type ItemRow = typeof items.$inferSelect;
export type NewItemRow = typeof items.$inferInsert;
