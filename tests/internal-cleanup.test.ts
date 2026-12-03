import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockGetEnv, mockRunCleanupExpired } = vi.hoisted(() => ({
  mockGetEnv: vi.fn(),
  mockRunCleanupExpired: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/server/config/env", () => ({
  getEnv: mockGetEnv,
}));
vi.mock("@/server/usecases/cleanup", () => ({
  runCleanupExpired: mockRunCleanupExpired,
}));

import { POST } from "@/app/api/internal/cleanup/route";
import { verifyBearerSecret } from "@/server/security/internalAuth";

describe("verifyBearerSecret", () => {
  it("rejects empty or whitespace-only expected secrets", () => {
    expect(verifyBearerSecret("Bearer some-token", "")).toBe(false);
    expect(verifyBearerSecret("Bearer some-token", "   ")).toBe(false);
  });

  it("rejects missing, malformed, or non-Bearer authorization headers", () => {
    expect(verifyBearerSecret(null, "super-secret")).toBe(false);
    expect(verifyBearerSecret("", "super-secret")).toBe(false);
    expect(verifyBearerSecret("Basic super-secret", "super-secret")).toBe(false);
    expect(verifyBearerSecret("bearer super-secret", "super-secret")).toBe(false);
    expect(verifyBearerSecret("Bearer ", "super-secret")).toBe(false);
    expect(verifyBearerSecret("Bearer    ", "super-secret")).toBe(false);
  });

  it("rejects wrong tokens of same or different length", () => {
    expect(verifyBearerSecret("Bearer wrong-secret", "super-secret")).toBe(false);
    expect(verifyBearerSecret("Bearer short", "super-secret")).toBe(false);
    expect(verifyBearerSecret("Bearer super-secret-extra", "super-secret")).toBe(
      false,
    );
  });

  it("accepts matching Bearer tokens", () => {
    expect(verifyBearerSecret("Bearer super-secret", "super-secret")).toBe(true);
  });
});

describe("POST /api/internal/cleanup", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetEnv.mockReturnValue({ CRON_SECRET: "test-cron-secret-value" });
  });

  it("returns 401 and does not run cleanup when Authorization header is missing or invalid", async () => {
    const missingReq = new Request("http://localhost/api/internal/cleanup", {
      method: "POST",
    });
    const missingRes = await POST(missingReq);
    expect(missingRes.status).toBe(401);
    expect(await missingRes.json()).toEqual({ error: "UNAUTHORIZED" });

    const wrongReq = new Request("http://localhost/api/internal/cleanup", {
      method: "POST",
      headers: { Authorization: "Bearer wrong-token" },
    });
    const wrongRes = await POST(wrongReq);
    expect(wrongRes.status).toBe(401);
    expect(await wrongRes.json()).toEqual({ error: "UNAUTHORIZED" });

    expect(mockRunCleanupExpired).not.toHaveBeenCalled();
  });

  it("returns 401 when CRON_SECRET is not configured", async () => {
    mockGetEnv.mockReturnValue({ CRON_SECRET: "" });
    const req = new Request("http://localhost/api/internal/cleanup", {
      method: "POST",
      headers: { Authorization: "Bearer anything" },
    });
    const res = await POST(req);
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: "UNAUTHORIZED" });
    expect(mockRunCleanupExpired).not.toHaveBeenCalled();
  });

  it("returns 200 with cleanup summary when authorized", async () => {
    mockRunCleanupExpired.mockResolvedValue({
      cleanedItems: 3,
      failedItems: 0,
      revokedShares: 2,
    });

    const req = new Request("http://localhost/api/internal/cleanup", {
      method: "POST",
      headers: { Authorization: "Bearer test-cron-secret-value" },
    });
    const res = await POST(req);

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      ok: true,
      cleanedItems: 3,
      failedItems: 0,
      revokedShares: 2,
    });
    expect(mockRunCleanupExpired).toHaveBeenCalledTimes(1);
  });

  it("returns 500 with ok: false when cleanup reports failed items", async () => {
    mockRunCleanupExpired.mockResolvedValue({
      cleanedItems: 1,
      failedItems: 1,
      revokedShares: 0,
    });

    const req = new Request("http://localhost/api/internal/cleanup", {
      method: "POST",
      headers: { Authorization: "Bearer test-cron-secret-value" },
    });
    const res = await POST(req);

    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({
      ok: false,
      cleanedItems: 1,
      failedItems: 1,
      revokedShares: 0,
    });
    expect(mockRunCleanupExpired).toHaveBeenCalledTimes(1);
  });
});
