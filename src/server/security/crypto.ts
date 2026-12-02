import "server-only";
import {
  createHmac,
  randomBytes,
  randomInt,
  scryptSync,
  timingSafeEqual,
} from "node:crypto";
import { getEnv } from "../config/env";

/**
 * Generates a cryptographically random 6-digit numeric share code.
 */
export function generateSixDigitCode(): string {
  return randomInt(0, 1_000_000).toString().padStart(6, "0");
}

/**
 * Generates a URL-safe random token for link shares.
 */
export function generateShareToken(): string {
  return randomBytes(18).toString("base64url");
}

/**
 * Computes a keyed HMAC-SHA256 hex digest for share codes, tokens, or upload tokens.
 */
export function hashShareSecret(
  purpose: "code" | "token" | "upload",
  raw: string,
): string {
  return createHmac("sha256", getEnv().BETTER_AUTH_SECRET)
    .update(`${purpose}:${raw}`)
    .digest("hex");
}

/**
 * Verifies an HMAC-signed token using constant-time comparison.
 */
export function verifySignedToken(
  purpose: "upload",
  raw: string,
  token: string,
): boolean {
  const expected = hashShareSecret(purpose, raw);
  const expectedBuf = Buffer.from(expected, "utf8");
  const actualBuf = Buffer.from(token, "utf8");
  if (expectedBuf.length !== actualBuf.length) {
    return false;
  }
  return timingSafeEqual(expectedBuf, actualBuf);
}

/**
 * Hashes a share PIN with a random 16-byte salt and scrypt.
 */
export function hashPin(pin: string): string {
  const salt = randomBytes(16).toString("hex");
  const derived = scryptSync(pin, salt, 64).toString("hex");
  return `${salt}:${derived}`;
}

/**
 * Verifies a share PIN against a stored salt:hash string using constant-time comparison.
 */
export function verifyPin(pin: string, stored: string): boolean {
  const parts = stored.split(":");
  if (parts.length !== 2) {
    return false;
  }
  const [salt, expectedHex] = parts;
  if (!salt || !expectedHex) {
    return false;
  }
  const expectedBuf = Buffer.from(expectedHex, "hex");
  const actualBuf = scryptSync(pin, salt, 64);
  if (expectedBuf.length !== actualBuf.length) {
    return false;
  }
  return timingSafeEqual(expectedBuf, actualBuf);
}
