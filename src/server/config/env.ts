import "server-only";
import { z } from "zod";

const envSchema = z.object({
  DATABASE_URL: z.string().min(1),
  VALKEY_URL: z.string().min(1),
  S3_ENDPOINT: z.string().url(),
  S3_REGION: z.string().min(1),
  S3_BUCKET: z.string().min(1),
  S3_ACCESS_KEY_ID: z.string().min(1),
  S3_SECRET_ACCESS_KEY: z.string().min(1),
  S3_FORCE_PATH_STYLE: z
    .enum(["true", "false"])
    .optional()
    .default("true")
    .transform((value) => value === "true"),
  BETTER_AUTH_URL: z.string().url(),
  BETTER_AUTH_SECRET: z.string().min(32),
  GOOGLE_CLIENT_ID: z.string().optional().default(""),
  GOOGLE_CLIENT_SECRET: z.string().optional().default(""),
  TURNSTILE_SITE_KEY: z.string().optional().default(""),
  TURNSTILE_SECRET_KEY: z.string().optional().default(""),
  CRON_SECRET: z.string().optional().default(""),
  ENABLE_DEV_AUTH: z
    .enum(["true", "false"])
    .optional()
    .default("false")
    .transform((value) => value === "true"),
  REALTIME_TRANSPORT: z.enum(["pg", "valkey"]).default("pg"),
  DB_POOL_MAX: z.coerce.number().int().min(5).max(100).default(20),
});

export type Env = z.infer<typeof envSchema>;

let cachedEnv: Env | null = null;

/**
 * Validates and returns server environment variables.
 * Defers validation during build when SKIP_ENV_VALIDATION=1.
 */
export function getEnv(): Env {
  if (cachedEnv) {
    return cachedEnv;
  }

  const parsed = envSchema.safeParse(process.env);
  if (!parsed.success) {
    const issues = parsed.error.issues
      .map((issue) => `${issue.path.join(".")}: ${issue.message}`)
      .join("; ");
    throw new Error(`Invalid environment configuration: ${issues}`);
  }

  if (process.env.NODE_ENV === "production" && parsed.data.ENABLE_DEV_AUTH) {
    throw new Error("ENABLE_DEV_AUTH must not be enabled in production");
  }

  cachedEnv = parsed.data;
  return cachedEnv;
}

if (process.env.SKIP_ENV_VALIDATION !== "1") {
  getEnv();
}
