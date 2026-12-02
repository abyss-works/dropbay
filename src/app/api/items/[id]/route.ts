import { NextResponse } from "next/server";
import { getServerSession } from "@/server/auth/session";
import { deleteUserItem } from "@/server/usecases/items";

export const dynamic = "force-dynamic";

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });
  }

  const { id } = await context.params;
  const result = await deleteUserItem(session.user.id, id);
  if (!result.ok) {
    return NextResponse.json(
      { error: result.error.code, message: result.error.message },
      { status: result.error.status },
    );
  }

  return NextResponse.json(result.value);
}
