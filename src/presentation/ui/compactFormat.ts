export type FileIconKind =
  | "image"
  | "video"
  | "audio"
  | "archive"
  | "document"
  | "file";

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;

/**
 * Formats an ISO expiration timestamp into a compact single-token duration.
 * Examples: "∞", "0m", "<1m", "15m", "3h", "7d".
 */
export function formatCompactDuration(
  expiresAt: string | null,
  now: Date = new Date(),
): string {
  if (!expiresAt) {
    return "∞";
  }

  const targetMs = Date.parse(expiresAt);
  if (Number.isNaN(targetMs)) {
    return "∞";
  }

  const diffMs = targetMs - now.getTime();
  if (diffMs <= 0) {
    return "0m";
  }
  if (diffMs < MINUTE_MS) {
    return "<1m";
  }
  if (diffMs < HOUR_MS) {
    return `${Math.floor(diffMs / MINUTE_MS)}m`;
  }
  if (diffMs < DAY_MS) {
    return `${Math.floor(diffMs / HOUR_MS)}h`;
  }
  return `${Math.floor(diffMs / DAY_MS)}d`;
}

/**
 * Formats download count and optional max downloads as a compact ratio token.
 * Examples: "2/5", "3/∞".
 */
export function formatCompactQuota(
  downloadCount: number,
  maxDownloads: number | null,
): string {
  if (maxDownloads === null) {
    return `${downloadCount}/∞`;
  }
  return `${downloadCount}/${maxDownloads}`;
}

const IMAGE_EXTS = new Set([
  "png",
  "jpg",
  "jpeg",
  "gif",
  "webp",
  "svg",
  "avif",
  "bmp",
  "ico",
  "heic",
  "heif",
]);

const VIDEO_EXTS = new Set(["mp4", "mov", "webm", "mkv", "avi", "m4v"]);

const AUDIO_EXTS = new Set(["mp3", "wav", "ogg", "flac", "m4a", "aac", "opus"]);

const ARCHIVE_EXTS = new Set([
  "zip",
  "tar",
  "gz",
  "tgz",
  "rar",
  "7z",
  "bz2",
  "xz",
]);

const DOCUMENT_EXTS = new Set([
  "pdf",
  "doc",
  "docx",
  "xls",
  "xlsx",
  "ppt",
  "pptx",
  "txt",
  "md",
  "csv",
  "json",
  "xml",
  "rtf",
  "hwp",
  "hwpx",
]);

const ARCHIVE_MIMES = new Set([
  "application/zip",
  "application/x-zip-compressed",
  "application/x-tar",
  "application/gzip",
  "application/x-gzip",
  "application/x-7z-compressed",
  "application/vnd.rar",
  "application/x-rar-compressed",
]);

const DOCUMENT_MIMES = new Set([
  "application/pdf",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.ms-excel",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/vnd.ms-powerpoint",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  "application/json",
  "application/xml",
  "application/rtf",
]);

function extractExtension(fileName: string | null): string | null {
  if (!fileName) return null;
  const trimmed = fileName.trim();
  const dotIndex = trimmed.lastIndexOf(".");
  if (dotIndex <= 0 || dotIndex === trimmed.length - 1) {
    return null;
  }
  return trimmed.slice(dotIndex + 1).toLowerCase();
}

/**
 * Classifies a file into a coarse semantic icon category based on MIME type and filename.
 */
export function getFileIconKind(
  mimeType: string | null,
  fileName: string | null,
): FileIconKind {
  const normalizedMime = mimeType?.split(";")[0]?.trim().toLowerCase() ?? "";

  if (normalizedMime) {
    if (normalizedMime.startsWith("image/")) return "image";
    if (normalizedMime.startsWith("video/")) return "video";
    if (normalizedMime.startsWith("audio/")) return "audio";
    if (ARCHIVE_MIMES.has(normalizedMime)) return "archive";
    if (
      normalizedMime.startsWith("text/") ||
      DOCUMENT_MIMES.has(normalizedMime)
    ) {
      return "document";
    }
  }

  const ext = extractExtension(fileName);
  if (ext) {
    if (IMAGE_EXTS.has(ext)) return "image";
    if (VIDEO_EXTS.has(ext)) return "video";
    if (AUDIO_EXTS.has(ext)) return "audio";
    if (ARCHIVE_EXTS.has(ext)) return "archive";
    if (DOCUMENT_EXTS.has(ext)) return "document";
  }

  return "file";
}
