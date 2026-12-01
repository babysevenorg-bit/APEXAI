import { NextResponse, type NextRequest } from "next/server";
import { describeDatabaseError, readPublicSchema } from "../../../../lib/database";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const tables = await readPublicSchema();

    return NextResponse.json(
      { engine: "supabase-local", tables },
      { status: 200, headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    console.warn("[Apex database schema]", describeDatabaseError(error));

    return NextResponse.json(
      { error: describeDatabaseError(error), tables: [] },
      { status: 503, headers: { "Cache-Control": "no-store" } }
    );
  }
}

export function OPTIONS(request: NextRequest) {
  const origin = request.headers.get("origin") ?? "";
  const isLocal = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin);

  return new NextResponse(null, {
    status: 204,
    headers: {
      "Access-Control-Allow-Origin": isLocal ? origin : request.nextUrl.origin,
      "Access-Control-Allow-Methods": "GET, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
      Vary: "Origin"
    }
  });
}
