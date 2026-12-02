import { err, ok, type Result } from "./result";

export const LIMITS = {
  AUTH_TEXT_MAX_BYTES: 100 * 1024,
  AUTH_FILE_MAX_BYTES: 2 * 1024 * 1024 * 1024,
  AUTH_ACCOUNT_QUOTA_BYTES: 2 * 1024 * 1024 * 1024,
  ANON_TEXT_MAX_BYTES: 20 * 1024,
  ANON_FILE_MAX_BYTES: 20 * 1024 * 1024,
  ANON_TTL_MS: 10 * 60 * 1000,
  DEFAULT_AUTH_TTL_MS: 7 * 24 * 60 * 60 * 1000,
  PENDING_UPLOAD_TTL_MS: 60 * 60 * 1000,
  MULTIPART_THRESHOLD_BYTES: 100 * 1024 * 1024,
  MULTIPART_PART_SIZE_BYTES: 16 * 1024 * 1024,
  MAX_LIST_ITEMS: 200,
  SHARE_CODE_MAX_FAILURES: 5,
  SHARE_CODE_TTL_MS: 10 * 60 * 1000,
  SHARE_LINK_MIN_TTL_MS: 60 * 60 * 1000,
  SHARE_LINK_MAX_TTL_MS: 7 * 24 * 60 * 60 * 1000,
  SHARE_LINK_DEFAULT_TTL_MS: 24 * 60 * 60 * 1000,
  ANON_RATE_LIMIT_MAX: 10,
  ANON_RATE_LIMIT_WINDOW_SEC: 60,
  SHARE_REDEEM_MAX_FAILURES_PER_IP: 5,
  SHARE_REDEEM_LOCK_WINDOW_SEC: 600,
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

const utf8Encoder = new TextEncoder();

/**
 * Returns the UTF-8 byte length of a string.
 */
export function getUtf8ByteLength(text: string): number {
  return utf8Encoder.encode(text).byteLength;
}

/**
 * Determines whether a file upload should use S3 multipart upload.
 */
export function shouldUseMultipart(sizeBytes: number): boolean {
  return sizeBytes > LIMITS.MULTIPART_THRESHOLD_BYTES;
}

/**
 * Computes the number of multipart upload parts for a given total size.
 */
export function computeMultipartPartCount(
  sizeBytes: number,
  partSizeBytes: number = LIMITS.MULTIPART_PART_SIZE_BYTES,
): number {
  if (!Number.isFinite(sizeBytes) || sizeBytes <= 0) {
    return 0;
  }
  if (!Number.isFinite(partSizeBytes) || partSizeBytes <= 0) {
    return 0;
  }
  return Math.ceil(sizeBytes / partSizeBytes);
}

/**
 * Sanitizes a filename for safe HTTP Content-Disposition usage.
 * Removes control characters, path separators, quotes, and semicolons.
 */
export function sanitizeDownloadFilename(fileName: string): string {
  const withoutControls = Array.from(fileName)
    .filter((ch) => {
      const code = ch.charCodeAt(0);
      return code >= 0x20 && code !== 0x7f;
    })
    .join("");
  const collapsed = withoutControls
    .replace(/[/\\";<>|:*?]+/g, "_")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^\.+/, "");

  if (collapsed.length === 0) {
    return "download";
  }

  return collapsed.slice(0, 255);
}
