import "server-only";
import { makeSignature } from "better-auth/crypto";
import { headers } from "next/headers";
import { getEnv } from "../config/env";
import { getAuth } from "./index";

export type ServerSession = NonNullable<
  Awaited<ReturnType<ReturnType<typeof getAuth>["api"]["getSession"]>>
>;

/**
 * Returns whether Google OAuth credentials are configured.
 */
export function isGoogleAuthEnabled(): boolean {
  const env = getEnv();
  return (
    env.GOOGLE_CLIENT_ID.trim().length > 0 &&
    env.GOOGLE_CLIENT_SECRET.trim().length > 0
  );
}

/**
 * Returns whether local/dev session creation is enabled (always false in production).
 */
export function isDevAuthEnabled(): boolean {
  if (process.env.NODE_ENV === "production") {
    return false;
  }
  return getEnv().ENABLE_DEV_AUTH;
}

/**
 * Resolves the current Better Auth session from incoming request headers.
 */
export async function getServerSession(): Promise<ServerSession | null> {
  const incomingHeaders = await headers();
  const session = await getAuth().api.getSession({
    headers: incomingHeaders,
  });
  return session ?? null;
}

function normalizeSameSite(sameSite: unknown): "Strict" | "Lax" | "None" {
  if (typeof sameSite === "string") {
    const lower = sameSite.toLowerCase();
    if (lower === "strict") return "Strict";
    if (lower === "none") return "None";
  }
  return "Lax";
}

/**
 * Creates or reuses a dev user, issues a Better Auth session, and returns signed Set-Cookie headers.
 * Strictly blocked in production or when ENABLE_DEV_AUTH is disabled.
 */
export async function createDevSessionCookies(
  email: string,
  name: string,
): Promise<string[]> {
  if (process.env.NODE_ENV === "production" || !getEnv().ENABLE_DEV_AUTH) {
    throw new Error("Dev session creation is disabled");
  }

  const ctx = await getAuth().$context;
  const existing = await ctx.internalAdapter.findUserByEmail(email);
  let user = existing?.user ?? null;

  if (!user) {
    user = await ctx.internalAdapter.createUser(
      {
        email,
        name,
        emailVerified: true,
      },
      { method: "dev" },
    );
  } else if (user.name !== name) {
    user = await ctx.internalAdapter.updateUser(user.id, { name });
  }

  const session = await ctx.internalAdapter.createSession(user.id);
  const signature = await makeSignature(session.token, ctx.secret);
  const signedToken = `${session.token}.${signature}`;

  const cookieName = ctx.authCookies.sessionToken.name;
  const attrs = ctx.authCookies.sessionToken.attributes;

  const cookieParts = [
    `${cookieName}=${encodeURIComponent(signedToken)}`,
    `Path=${attrs.path || "/"}`,
  ];
  if (attrs.httpOnly !== false) {
    cookieParts.push("HttpOnly");
  }
  if (attrs.secure) {
    cookieParts.push("Secure");
  }
  cookieParts.push(`SameSite=${normalizeSameSite(attrs.sameSite)}`);
  if (typeof attrs.maxAge === "number") {
    cookieParts.push(`Max-Age=${attrs.maxAge}`);
  }

  return [cookieParts.join("; ")];
}
