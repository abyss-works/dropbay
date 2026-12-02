import { LIMITS } from "@/domain/limits";
import type { ItemDto, RealtimeItemEvent } from "@/domain/schemas";

const BYTE_UNITS = ["B", "KB", "MB", "GB", "TB"] as const;

/**
 * Formats a byte count into a compact human-readable string.
 */
export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) {
    return "0 B";
  }

  let unitIndex = 0;
  let value = bytes;
  while (value >= 1024 && unitIndex < BYTE_UNITS.length - 1) {
    value /= 1024;
    unitIndex += 1;
  }

  const decimals = unitIndex === 0 ? 0 : value >= 10 ? 1 : 2;
  const formatted = Number(value.toFixed(decimals)).toString();
  return `${formatted} ${BYTE_UNITS[unitIndex]}`;
}

/**
 * Formats remaining time until expiration in compact Korean labels.
 */
export function formatRemainingTime(
  expiresAt: string | null,
  nowMs: number = Date.now(),
): string {
  if (!expiresAt) {
    return "만료 없음";
  }

  const targetMs = Date.parse(expiresAt);
  if (Number.isNaN(targetMs)) {
    return "만료 없음";
  }

  const diffMs = targetMs - nowMs;
  if (diffMs <= 0) {
    return "만료됨";
  }

  const totalMinutes = Math.floor(diffMs / 60_000);
  if (totalMinutes < 1) {
    return "1분 미만";
  }
  if (totalMinutes < 60) {
    return `${totalMinutes}분 남음`;
  }

  const totalHours = Math.floor(totalMinutes / 60);
  if (totalHours < 24) {
    return `${totalHours}시간 남음`;
  }

  const totalDays = Math.floor(totalHours / 24);
  return `${totalDays}일 남음`;
}

/**
 * Applies a realtime item event to the current item list without duplicates.
 */
export function mergeRealtimeEvent(
  items: ItemDto[],
  event: RealtimeItemEvent,
  maxItems: number = LIMITS.MAX_LIST_ITEMS,
): ItemDto[] {
  if (event.type === "item.created") {
    const exists = items.some((item) => item.id === event.item.id);
    if (exists) {
      return items.map((item) => (item.id === event.item.id ? event.item : item));
    }
    return [event.item, ...items].slice(0, maxItems);
  }

  if (event.type === "item.deleted") {
    return items.filter((item) => item.id !== event.itemId);
  }

  return items;
}
