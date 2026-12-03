import path from "node:path";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { closeDb, getPool } from "@/server/db/client";
import * as schema from "@/server/db/schema";

const MIGRATE_LOCK_KEY = 72839401;

async function main() {
  const migrationsFolder = path.resolve(process.cwd(), "drizzle");
  const client = await getPool().connect();
  let lockAcquired = false;
  let clientError: boolean | undefined;

  try {
    await client.query("SELECT pg_advisory_lock($1)", [MIGRATE_LOCK_KEY]);
    lockAcquired = true;
    await migrate(drizzle(client, { schema }), { migrationsFolder });
    console.log("Database migrations applied successfully.");
  } finally {
    if (lockAcquired) {
      try {
        await client.query("SELECT pg_advisory_unlock($1)", [MIGRATE_LOCK_KEY]);
      } catch {
        clientError = true;
      }
    }
    client.release(clientError);
  }
}

main()
  .catch((error: unknown) => {
    console.error("Database migration failed:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await closeDb();
  });
