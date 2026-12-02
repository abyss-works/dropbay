import path from "node:path";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { closeDb, getDb } from "@/server/db/client";

async function main() {
  const migrationsFolder = path.resolve(process.cwd(), "drizzle");
  await migrate(getDb(), { migrationsFolder });
  console.log("Database migrations applied successfully.");
}

main()
  .catch((error: unknown) => {
    console.error("Database migration failed:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await closeDb();
  });
