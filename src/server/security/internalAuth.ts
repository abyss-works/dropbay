import "server-only";
import { createHash, timingSafeEqual } from "node:crypto";
import { getEnv } from "../config/env";

/**
 * Verifies an Authorization Bearer header against an expected secret using
 * SHA-256 digests and constant-time comparison so neither timing nor length leaks.
 */
export function verifyBearerSecret(
  authHeader: string | null,
  expectedSecret: string,
): boolean {
  if (expectedSecret.trim().length === 0 || !authHeader) {
    return false;
  }

  if (!authHeader.startsWith("Bearer ")) {
    return false;
  }

  const token = authHeader.slice("Bearer ".length);
  if (token.trim().length === 0) {
    return false;
  }

  const actualDigest = createHash("sha256").update(token, "utf8").digest();
  const expectedDigest = createHash("sha256")
    .update(expectedSecret, "utf8")
    .digest();
  return timingSafeEqual(actualDigest, expectedDigest);
}

/**
 * Verifies the incoming Authorization header against the configured CRON_SECRET.
 */
export function verifyCronSecret(authHeader: string | null): boolean {
  return verifyBearerSecret(authHeader, getEnv().CRON_SECRET);
}
