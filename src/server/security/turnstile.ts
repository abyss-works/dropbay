import "server-only";
import { getEnv } from "../config/env";

const TURNSTILE_VERIFY_URL =
  "https://challenges.cloudflare.com/turnstile/v0/siteverify";

export type TurnstileVerifyResult = {
  ok: boolean;
  skipped: boolean;
};

/**
 * Verifies a Cloudflare Turnstile token against siteverify.
 * Allows skipping only in non-production environments when TURNSTILE_SECRET_KEY is unset.
 */
export async function verifyTurnstileToken(
  token: string | undefined,
  remoteIp: string,
): Promise<TurnstileVerifyResult> {
  const secretKey = getEnv().TURNSTILE_SECRET_KEY.trim();
  if (!secretKey) {
    if (process.env.NODE_ENV === "production") {
      return { ok: false, skipped: false };
    }
    return { ok: true, skipped: true };
  }

  const normalizedToken = token?.trim() ?? "";
  if (!normalizedToken) {
    return { ok: false, skipped: false };
  }

  try {
    const form = new URLSearchParams({
      secret: secretKey,
      response: normalizedToken,
    });
    if (remoteIp && remoteIp !== "unknown") {
      form.set("remoteip", remoteIp);
    }

    const response = await fetch(TURNSTILE_VERIFY_URL, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: form.toString(),
      signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) {
      return { ok: false, skipped: false };
    }

    const payload = (await response.json().catch(() => null)) as {
      success?: boolean;
    } | null;
    return { ok: payload?.success === true, skipped: false };
  } catch {
    return { ok: false, skipped: false };
  }
}

/**
 * Extracts the client IP from request headers (`cf-connecting-ip`, then `x-forwarded-for`).
 */
export function extractClientIp(headers: Headers): string {
  const cfIp = headers.get("cf-connecting-ip")?.trim();
  if (cfIp) {
    return cfIp;
  }

  const xff = headers.get("x-forwarded-for");
  if (xff) {
    const first = xff.split(",")[0]?.trim();
    if (first) {
      return first;
    }
  }

  return "unknown";
}
