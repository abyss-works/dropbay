import { NextResponse } from "next/server";
import { getServerSession } from "@/server/auth/session";
import { listUserItems } from "@/server/usecases/items";

export const dynamic = "force-dynamic";

export async function GET() {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });
  }

  const data = await listUserItems(session.user.id);
  return NextResponse.json(data);
}
