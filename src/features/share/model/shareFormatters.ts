import type { PublicShareMetaDto } from "@/domain/schemas";

export type LinkTtlPreset = "1h" | "24h" | "7d";

/**
 * Formats a 6-character share code as two 3-character groups for readability.
 */
export function formatShareCodeDisplay(code: string): string {
  const clean = code.replace(/[\s-]+/g, "").toUpperCase();
  if (clean.length <= 3) {
    return clean;
  }
  return `${clean.slice(0, 3)} ${clean.slice(3, 6)}`;
}

/**
 * Sanitizes user input for a 6-character share code field.
 */
export function sanitizeCodeInput(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9]/g, "").toUpperCase().slice(0, 6);
}

/**
 * Formats download usage against an optional maxDownloads cap.
 */
export function formatDownloadQuota(
  downloadCount: number,
  maxDownloads: number | null,
): string {
  if (maxDownloads === null) {
    return `${downloadCount}회 (무제한)`;
  }
  return `${downloadCount} / ${maxDownloads}회`;
}

/**
 * Converts a link TTL preset into seconds.
 */
export function ttlPresetToSeconds(preset: LinkTtlPreset): number {
  switch (preset) {
    case "1h":
      return 60 * 60;
    case "24h":
      return 24 * 60 * 60;
    case "7d":
      return 7 * 24 * 60 * 60;
  }
}

/**
 * Returns a user-facing Korean message for non-active public share states.
 */
export function formatPublicShareStatusMessage(
  status: PublicShareMetaDto["status"],
): string {
  switch (status) {
    case "expired":
      return "만료된 공유 링크입니다.";
    case "revoked":
      return "철회되었거나 다운로드 횟수가 소진된 공유 링크입니다.";
    case "not_found":
      return "존재하지 않는 공유 링크입니다.";
    case "active":
      return "공유 항목을 확인할 수 있습니다.";
  }
}
