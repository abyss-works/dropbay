import { describe, expect, it } from "vitest";
import {
  formatDownloadQuota,
  formatPublicShareStatusMessage,
  formatShareCodeDisplay,
  sanitizeCodeInput,
  ttlPresetToSeconds,
} from "./shareFormatters";

describe("shareFormatters", () => {
  it("formats 6-character share codes with a center space", () => {
    expect(formatShareCodeDisplay("123456")).toBe("123 456");
    expect(formatShareCodeDisplay("ab1-2cd")).toBe("AB1 2CD");
    expect(formatShareCodeDisplay("12")).toBe("12");
  });

  it("sanitizes code input to uppercase alphanumeric max 6 chars", () => {
    expect(sanitizeCodeInput(" 12a-34b56 ")).toBe("12A34B");
    expect(sanitizeCodeInput("!@#")).toBe("");
  });

  it("formats download quota for capped and unlimited shares", () => {
    expect(formatDownloadQuota(2, 5)).toBe("2 / 5회");
    expect(formatDownloadQuota(3, null)).toBe("3회 (무제한)");
  });

  it("converts TTL presets to seconds", () => {
    expect(ttlPresetToSeconds("1h")).toBe(3600);
    expect(ttlPresetToSeconds("24h")).toBe(86400);
    expect(ttlPresetToSeconds("7d")).toBe(604800);
  });

  it("returns localized messages for share statuses", () => {
    expect(formatPublicShareStatusMessage("expired")).toContain("만료");
    expect(formatPublicShareStatusMessage("revoked")).toContain("철회");
    expect(formatPublicShareStatusMessage("not_found")).toContain("존재하지 않는");
  });
});
