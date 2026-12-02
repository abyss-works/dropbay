import { NextResponse } from "next/server";
import { extractClientIp } from "@/server/security/turnstile";
import { presignAnonFileDrop } from "@/server/usecases/anon";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const clientIp = extractClientIp(request.headers);
  const result = await presignAnonFileDrop(body, clientIp);
  if (!result.ok) {
    return NextResponse.json(
      { error: result.error.code, message: result.error.message },
      { status: result.error.status },
    );
  }

  return NextResponse.json(result.value, { status: 201 });
}
