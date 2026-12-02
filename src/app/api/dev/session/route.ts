import { NextResponse } from "next/server";
import { z } from "zod";
import {
  createDevSessionCookies,
  isDevAuthEnabled,
} from "@/server/auth/session";

export const dynamic = "force-dynamic";

const devSessionBodySchema = z.object({
  email: z.string().email().optional(),
  name: z.string().trim().min(1).max(80).optional(),
});

export async function POST(request: Request) {
  if (process.env.NODE_ENV === "production" || !isDevAuthEnabled()) {
    return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
  }

  const rawBody = await request.json().catch(() => ({}));
  const parsed = devSessionBodySchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json({ error: "VALIDATION_ERROR" }, { status: 400 });
  }

  const email = parsed.data.email ?? "dev@dropbay.local";
  const name = parsed.data.name ?? "Dev User";
  const cookies = await createDevSessionCookies(email, name);

  const response = NextResponse.json({ ok: true, email, name });
  for (const cookie of cookies) {
    response.headers.append("Set-Cookie", cookie);
  }
  return response;
}
