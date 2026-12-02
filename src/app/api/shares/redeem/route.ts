import { NextResponse } from "next/server";
import { extractClientIp } from "@/server/security/turnstile";
import { redeemShareByCode } from "@/server/usecases/shares";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const clientIp = extractClientIp(request.headers);
  const result = await redeemShareByCode(body, clientIp);
  if (!result.ok) {
    return NextResponse.json(
      { error: result.error.code, message: result.error.message },
      { status: result.error.status },
    );
  }

  return NextResponse.json(result.value);
}
