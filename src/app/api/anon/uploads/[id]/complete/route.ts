import { NextResponse } from "next/server";
import { extractClientIp } from "@/server/security/turnstile";
import { completeAnonFileDrop } from "@/server/usecases/anon";

export const dynamic = "force-dynamic";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  const body = await request.json().catch(() => ({}));
  const clientIp = extractClientIp(request.headers);
  const result = await completeAnonFileDrop(id, body, clientIp);
  if (!result.ok) {
    return NextResponse.json(
      { error: result.error.code, message: result.error.message },
      { status: result.error.status },
    );
  }

  return NextResponse.json(result.value);
}
