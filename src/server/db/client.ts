import "server-only";
import { sql } from "drizzle-orm";
import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { getEnv } from "../config/env";
import * as schema from "./schema";

let poolInstance: Pool | null = null;
let dbInstance: NodePgDatabase<typeof schema> | null = null;

/**
 * Returns the shared PostgreSQL connection pool.
 */
export function getPool(): Pool {
  if (!poolInstance) {
    const env = getEnv();
    poolInstance = new Pool({
      connectionString: env.DATABASE_URL,
      max: env.DB_POOL_MAX,
    });
  }
  return poolInstance;
}

/**
 * Returns the shared Drizzle database instance bound to the schema.
 */
export function getDb(): NodePgDatabase<typeof schema> {
  if (!dbInstance) {
    dbInstance = drizzle(getPool(), { schema });
  }
  return dbInstance;
}

/**
 * Executes a lightweight query to verify PostgreSQL connectivity.
 */
export async function pingDb(): Promise<boolean> {
  try {
    await getDb().execute(sql`SELECT 1`);
    return true;
  } catch {
    return false;
  }
}

/**
 * Closes the shared PostgreSQL connection pool for graceful shutdown.
 */
export async function closeDb(): Promise<void> {
  if (poolInstance) {
    await poolInstance.end();
    poolInstance = null;
    dbInstance = null;
  }
}
