import { NextResponse } from "next/server";
import { getServerSession } from "@/server/auth/session";
import { completeUserUpload } from "@/server/usecases/items";

export const dynamic = "force-dynamic";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });
  }

  const { id } = await context.params;
  const body = await request.json().catch(() => ({}));
  const result = await completeUserUpload(session.user.id, id, body);
  if (!result.ok) {
    return NextResponse.json(
      { error: result.error.code, message: result.error.message },
      { status: result.error.status },
    );
  }

  return NextResponse.json(result.value);
}
