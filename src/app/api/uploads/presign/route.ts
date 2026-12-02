import { NextResponse } from "next/server";
import { getServerSession } from "@/server/auth/session";
import { presignUserUpload } from "@/server/usecases/items";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });
  }

  const body = await request.json().catch(() => null);
  const result = await presignUserUpload(session.user.id, body);
  if (!result.ok) {
    return NextResponse.json(
      { error: result.error.code, message: result.error.message },
      { status: result.error.status },
    );
  }

  return NextResponse.json(result.value, { status: 201 });
}
