import { NextResponse } from "next/server";
import { extractClientIp } from "@/server/security/turnstile";
import { accessPublicLinkShare } from "@/server/usecases/shares";

export const dynamic = "force-dynamic";

export async function POST(
  request: Request,
  context: { params: Promise<{ token: string }> },
) {
  const { token } = await context.params;
  const body = await request.json().catch(() => ({}));
  const clientIp = extractClientIp(request.headers);
  const result = await accessPublicLinkShare(token, body, clientIp);
  if (!result.ok) {
    return NextResponse.json(
      { error: result.error.code, message: result.error.message },
      { status: result.error.status },
    );
  }

  return NextResponse.json(result.value);
}
