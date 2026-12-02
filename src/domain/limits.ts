import { err, ok, type Result } from "./result";

export const LIMITS = {
  AUTH_TEXT_MAX_BYTES: 100 * 1024,
  AUTH_FILE_MAX_BYTES: 2 * 1024 * 1024 * 1024,
  ANON_TEXT_MAX_BYTES: 20 * 1024,
  ANON_FILE_MAX_BYTES: 20 * 1024 * 1024,
  ANON_TTL_MS: 10 * 60 * 1000,
  PENDING_UPLOAD_TTL_MS: 60 * 60 * 1000,
  SHARE_CODE_MAX_FAILURES: 5,
} as const;

const INLINE_PREVIEW_MIMES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
  "image/avif",
]);

/**
 * Checks whether a MIME type is safe to render inline in a browser preview.
 * Explicitly excludes active/scriptable formats such as SVG and HTML.
 */
export function isInlinePreviewMime(mime: string): boolean {
  const baseMime = mime.split(";")[0]?.trim().toLowerCase() ?? "";
  return INLINE_PREVIEW_MIMES.has(baseMime);
}

export type UploadCandidateInput = {
  authenticated: boolean;
  kind: "text" | "file" | "image";
  sizeBytes: number;
};

export type UploadCandidateError = "INVALID_SIZE" | "SIZE_LIMIT_EXCEEDED";

/**
 * Validates whether a payload size fits within the PoC limits for the caller's auth state.
 */
export function validateUploadCandidate(
  input: UploadCandidateInput,
): Result<void, UploadCandidateError> {
  if (!Number.isFinite(input.sizeBytes) || input.sizeBytes <= 0) {
    return err("INVALID_SIZE");
  }

  const maxBytes =
    input.kind === "text"
      ? input.authenticated
        ? LIMITS.AUTH_TEXT_MAX_BYTES
        : LIMITS.ANON_TEXT_MAX_BYTES
      : input.authenticated
        ? LIMITS.AUTH_FILE_MAX_BYTES
        : LIMITS.ANON_FILE_MAX_BYTES;

  if (input.sizeBytes > maxBytes) {
    return err("SIZE_LIMIT_EXCEEDED");
  }

  return ok(undefined);
}

/**
 * Computes expiration timestamp from a reference time and TTL in milliseconds.
 * Returns null when no expiration is configured.
 */
export function computeExpiresAt(now: Date, ttlMs: number | null): Date | null {
  if (ttlMs === null) {
    return null;
  }
  return new Date(now.getTime() + ttlMs);
}

/**
 * Normalizes a 6-character share code by removing spaces/hyphens and uppercasing.
 */
export function normalizeShareCode(
  raw: string,
): Result<string, "INVALID_SHARE_CODE"> {
  const normalized = raw.replace(/[\s-]+/g, "").toUpperCase();
  if (!/^[A-Z0-9]{6}$/.test(normalized)) {
    return err("INVALID_SHARE_CODE");
  }
  return ok(normalized);
}
