import { NextResponse } from "next/server";
import { checkHealth } from "@/server/usecases/health";

export const dynamic = "force-dynamic";

export async function GET() {
  const status = await checkHealth();
  return NextResponse.json(status, {
    status: status.ok ? 200 : 503,
  });
}
