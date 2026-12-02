import "server-only";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { nextCookies } from "better-auth/next-js";
import { getEnv } from "../config/env";
import { getDb } from "../db/client";
import * as schema from "../db/schema";

let authInstance: ReturnType<typeof createAuth> | null = null;

function createAuth() {
  const env = getEnv();
  const hasGoogle =
    env.GOOGLE_CLIENT_ID.trim().length > 0 &&
    env.GOOGLE_CLIENT_SECRET.trim().length > 0;

  return betterAuth({
    baseURL: env.BETTER_AUTH_URL,
    secret: env.BETTER_AUTH_SECRET,
    database: drizzleAdapter(getDb(), {
      provider: "pg",
      schema,
    }),
    session: {
      cookieCache: {
        enabled: true,
        maxAge: 60,
      },
    },
    ...(hasGoogle
      ? {
          socialProviders: {
            google: {
              clientId: env.GOOGLE_CLIENT_ID,
              clientSecret: env.GOOGLE_CLIENT_SECRET,
            },
          },
        }
      : {}),
    plugins: [nextCookies()],
  });
}

/**
 * Returns the lazily initialized Better Auth instance.
 */
export function getAuth() {
  if (!authInstance) {
    authInstance = createAuth();
  }
  return authInstance;
}
