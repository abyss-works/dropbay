import { describe, expect, it } from "vitest";
import {
  LIMITS,
  computeExpiresAt,
  isInlinePreviewMime,
  normalizeShareCode,
  validateUploadCandidate,
} from "./limits";

describe("isInlinePreviewMime", () => {
  it("allows safe raster image MIME types", () => {
    expect(isInlinePreviewMime("image/jpeg")).toBe(true);
    expect(isInlinePreviewMime("image/png")).toBe(true);
    expect(isInlinePreviewMime("image/webp")).toBe(true);
    expect(isInlinePreviewMime("image/gif")).toBe(true);
    expect(isInlinePreviewMime("image/avif")).toBe(true);
    expect(isInlinePreviewMime("IMAGE/PNG; charset=utf-8")).toBe(true);
  });

  it("rejects SVG, HTML, and non-image MIME types", () => {
    expect(isInlinePreviewMime("image/svg+xml")).toBe(false);
    expect(isInlinePreviewMime("text/html")).toBe(false);
    expect(isInlinePreviewMime("application/javascript")).toBe(false);
    expect(isInlinePreviewMime("application/pdf")).toBe(false);
  });
});

describe("validateUploadCandidate", () => {
  it("enforces authenticated text limit at 100KB", () => {
    expect(
      validateUploadCandidate({
        authenticated: true,
        kind: "text",
        sizeBytes: LIMITS.AUTH_TEXT_MAX_BYTES,
      }),
    ).toEqual({ ok: true, value: undefined });

    expect(
      validateUploadCandidate({
        authenticated: true,
        kind: "text",
        sizeBytes: LIMITS.AUTH_TEXT_MAX_BYTES + 1,
      }),
    ).toEqual({ ok: false, error: "SIZE_LIMIT_EXCEEDED" });
  });

  it("enforces anonymous text limit at 20KB", () => {
    expect(
      validateUploadCandidate({
        authenticated: false,
        kind: "text",
        sizeBytes: LIMITS.ANON_TEXT_MAX_BYTES,
      }),
    ).toEqual({ ok: true, value: undefined });

    expect(
      validateUploadCandidate({
        authenticated: false,
        kind: "text",
        sizeBytes: LIMITS.ANON_TEXT_MAX_BYTES + 1,
      }),
    ).toEqual({ ok: false, error: "SIZE_LIMIT_EXCEEDED" });
  });

  it("enforces authenticated file limit at 2GB", () => {
    expect(
      validateUploadCandidate({
        authenticated: true,
        kind: "file",
        sizeBytes: LIMITS.AUTH_FILE_MAX_BYTES,
      }),
    ).toEqual({ ok: true, value: undefined });

    expect(
      validateUploadCandidate({
        authenticated: true,
        kind: "file",
        sizeBytes: LIMITS.AUTH_FILE_MAX_BYTES + 1,
      }),
    ).toEqual({ ok: false, error: "SIZE_LIMIT_EXCEEDED" });
  });

  it("enforces anonymous file limit at 20MB", () => {
    expect(
      validateUploadCandidate({
        authenticated: false,
        kind: "image",
        sizeBytes: LIMITS.ANON_FILE_MAX_BYTES,
      }),
    ).toEqual({ ok: true, value: undefined });

    expect(
      validateUploadCandidate({
        authenticated: false,
        kind: "image",
        sizeBytes: LIMITS.ANON_FILE_MAX_BYTES + 1,
      }),
    ).toEqual({ ok: false, error: "SIZE_LIMIT_EXCEEDED" });
  });

  it("rejects zero or negative sizes", () => {
    expect(
      validateUploadCandidate({
        authenticated: true,
        kind: "file",
        sizeBytes: 0,
      }),
    ).toEqual({ ok: false, error: "INVALID_SIZE" });
  });
});

describe("computeExpiresAt", () => {
  it("computes expiration date or returns null", () => {
    const now = new Date("2026-01-01T00:00:00.000Z");
    expect(computeExpiresAt(now, null)).toBeNull();
    expect(computeExpiresAt(now, LIMITS.ANON_TTL_MS)?.toISOString()).toBe(
      "2026-01-01T00:10:00.000Z",
    );
  });
});

describe("normalizeShareCode", () => {
  it("strips whitespace/hyphens and uppercases valid 6-char codes", () => {
    expect(normalizeShareCode(" 123-456 ")).toEqual({
      ok: true,
      value: "123456",
    });
    expect(normalizeShareCode("ab1-2cd")).toEqual({
      ok: true,
      value: "AB12CD",
    });
  });

  it("rejects malformed share codes", () => {
    expect(normalizeShareCode("12345")).toEqual({
      ok: false,
      error: "INVALID_SHARE_CODE",
    });
    expect(normalizeShareCode("1234567")).toEqual({
      ok: false,
      error: "INVALID_SHARE_CODE",
    });
    expect(normalizeShareCode("AB12!@")).toEqual({
      ok: false,
      error: "INVALID_SHARE_CODE",
    });
  });
});
