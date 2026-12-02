import { NextResponse } from "next/server";
import { getServerSession } from "@/server/auth/session";
import { getEnv } from "@/server/config/env";
import { createUserShare, listUserItemShares } from "@/server/usecases/shares";

export const dynamic = "force-dynamic";

function resolveBaseUrl(): string {
  return getEnv().BETTER_AUTH_URL;
}

export async function GET(request: Request) {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const itemId = searchParams.get("itemId") ?? "";
  const result = await listUserItemShares(session.user.id, itemId);
  if (!result.ok) {
    return NextResponse.json(
      { error: result.error.code, message: result.error.message },
      { status: result.error.status },
    );
  }

  return NextResponse.json({ shares: result.value });
}

export async function POST(request: Request) {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });
  }

  const body = await request.json().catch(() => null);
  const result = await createUserShare(
    session.user.id,
    body,
    resolveBaseUrl(),
  );
  if (!result.ok) {
    return NextResponse.json(
      { error: result.error.code, message: result.error.message },
      { status: result.error.status },
    );
  }

  return NextResponse.json({ share: result.value }, { status: 201 });
}
