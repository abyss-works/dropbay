import { NextResponse } from "next/server";
import { verifyCronSecret } from "@/server/security/internalAuth";
import { runCleanupExpired } from "@/server/usecases/cleanup";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  if (!verifyCronSecret(request.headers.get("authorization"))) {
    return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });
  }

  const summary = await runCleanupExpired();
  if (summary.failedItems > 0) {
    return NextResponse.json({ ok: false, ...summary }, { status: 500 });
  }
  return NextResponse.json({ ok: true, ...summary }, { status: 200 });
}
