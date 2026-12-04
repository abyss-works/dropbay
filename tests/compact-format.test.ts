import { describe, expect, it } from "vitest";
import {
  formatCompactDuration,
  formatCompactQuota,
  getFileIconKind,
} from "@/presentation/ui/compactFormat";

describe("compactFormat", () => {
  describe("formatCompactDuration", () => {
    const now = new Date("2026-01-01T12:00:00.000Z");

    it("returns infinity symbol when expiresAt is null or invalid", () => {
      expect(formatCompactDuration(null, now)).toBe("∞");
      expect(formatCompactDuration("not-a-date", now)).toBe("∞");
    });

    it("returns 0m when already expired", () => {
      expect(formatCompactDuration("2026-01-01T12:00:00.000Z", now)).toBe("0m");
      expect(formatCompactDuration("2026-01-01T11:55:00.000Z", now)).toBe("0m");
    });

    it("returns <1m when remaining time is under 60 seconds", () => {
      expect(formatCompactDuration("2026-01-01T12:00:45.000Z", now)).toBe("<1m");
      expect(formatCompactDuration("2026-01-01T12:00:01.000Z", now)).toBe("<1m");
    });

    it("formats minutes, hours, and days compactly", () => {
      expect(formatCompactDuration("2026-01-01T12:15:30.000Z", now)).toBe("15m");
      expect(formatCompactDuration("2026-01-01T15:20:00.000Z", now)).toBe("3h");
      expect(formatCompactDuration("2026-01-08T12:00:00.000Z", now)).toBe("7d");
    });
  });

  describe("formatCompactQuota", () => {
    it("formats bounded and unbounded download quotas", () => {
      expect(formatCompactQuota(2, 5)).toBe("2/5");
      expect(formatCompactQuota(0, 1)).toBe("0/1");
      expect(formatCompactQuota(3, null)).toBe("3/∞");
    });
  });

  describe("getFileIconKind", () => {
    it("classifies by MIME type first", () => {
      expect(getFileIconKind("image/png", "photo.bin")).toBe("image");
      expect(getFileIconKind("video/mp4", "clip.bin")).toBe("video");
      expect(getFileIconKind("audio/mpeg", "track.bin")).toBe("audio");
      expect(getFileIconKind("application/zip", "bundle.bin")).toBe("archive");
      expect(getFileIconKind("application/pdf", "doc.bin")).toBe("document");
      expect(getFileIconKind("text/plain; charset=utf-8", "note.bin")).toBe(
        "document",
      );
    });

    it("falls back to filename extension when MIME type is generic or absent", () => {
      expect(getFileIconKind("application/octet-stream", "banner.webp")).toBe(
        "image",
      );
      expect(getFileIconKind(null, "demo.mov")).toBe("video");
      expect(getFileIconKind(null, "voice.m4a")).toBe("audio");
      expect(getFileIconKind(null, "backup.tar.gz")).toBe("archive");
      expect(getFileIconKind(null, "notes.md")).toBe("document");
      expect(getFileIconKind(null, "README")).toBe("file");
      expect(getFileIconKind(null, null)).toBe("file");
    });
  });
});
