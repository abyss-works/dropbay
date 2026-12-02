import { describe, expect, it } from "vitest";
import type { ItemDto } from "@/domain/schemas";
import {
  formatBytes,
  formatRemainingTime,
  mergeRealtimeEvent,
} from "./formatters";

const sampleItem = (id: string): ItemDto => ({
  id,
  kind: "text",
  textBody: `body-${id}`,
  fileName: null,
  mimeType: null,
  sizeBytes: 12,
  isInlinePreview: false,
  expiresAt: null,
  createdAt: "2026-01-01T00:00:00.000Z",
});

describe("formatBytes", () => {
  it("formats zero, bytes, KB, MB, and GB", () => {
    expect(formatBytes(0)).toBe("0 B");
    expect(formatBytes(512)).toBe("512 B");
    expect(formatBytes(1024)).toBe("1 KB");
    expect(formatBytes(1536)).toBe("1.5 KB");
    expect(formatBytes(15 * 1024 * 1024)).toBe("15 MB");
    expect(formatBytes(2 * 1024 * 1024 * 1024)).toBe("2 GB");
  });
});

describe("formatRemainingTime", () => {
  it("formats null, expired, minutes, hours, and days", () => {
    const now = Date.parse("2026-01-01T00:00:00.000Z");
    expect(formatRemainingTime(null, now)).toBe("만료 없음");
    expect(formatRemainingTime("2025-12-31T23:59:00.000Z", now)).toBe("만료됨");
    expect(formatRemainingTime("2026-01-01T00:00:30.000Z", now)).toBe("1분 미만");
    expect(formatRemainingTime("2026-01-01T00:15:00.000Z", now)).toBe("15분 남음");
    expect(formatRemainingTime("2026-01-01T03:00:00.000Z", now)).toBe("3시간 남음");
    expect(formatRemainingTime("2026-01-04T00:00:00.000Z", now)).toBe("3일 남음");
  });
});

describe("mergeRealtimeEvent", () => {
  it("prepends new items without duplicating existing ids", () => {
    const initial = [sampleItem("a"), sampleItem("b")];
    const added = mergeRealtimeEvent(initial, {
      type: "item.created",
      item: sampleItem("c"),
      usedBytes: 36,
    });
    expect(added.map((item) => item.id)).toEqual(["c", "a", "b"]);

    const deduped = mergeRealtimeEvent(added, {
      type: "item.created",
      item: sampleItem("a"),
      usedBytes: 36,
    });
    expect(deduped.map((item) => item.id)).toEqual(["c", "a", "b"]);
  });

  it("removes deleted items and preserves list on resync", () => {
    const initial = [sampleItem("a"), sampleItem("b")];
    const afterDelete = mergeRealtimeEvent(initial, {
      type: "item.deleted",
      itemId: "a",
      usedBytes: 12,
    });
    expect(afterDelete.map((item) => item.id)).toEqual(["b"]);

    const afterResync = mergeRealtimeEvent(afterDelete, { type: "resync" });
    expect(afterResync).toBe(afterDelete);
  });
});
