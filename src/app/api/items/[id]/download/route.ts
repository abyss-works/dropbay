import { NextResponse } from "next/server";
import { getServerSession } from "@/server/auth/session";
import { getUserItemDownload } from "@/server/usecases/items";

export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });
  }

  const { id } = await context.params;
  const url = new URL(request.url);
  const requestInline = url.searchParams.get("inline") === "1";
  const shouldRedirect = url.searchParams.get("redirect") === "1";

  const result = await getUserItemDownload(session.user.id, id, requestInline);
  if (!result.ok) {
    return NextResponse.json(
      { error: result.error.code, message: result.error.message },
      { status: result.error.status },
    );
  }

  if (shouldRedirect) {
    return NextResponse.redirect(result.value.url, { status: 302 });
  }

  return NextResponse.json(result.value);
}
