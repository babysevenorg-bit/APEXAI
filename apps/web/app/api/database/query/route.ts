import { NextResponse, type NextRequest } from "next/server";
import { describeDatabaseError, isReadOnlySql, runReadOnlyQuery } from "../../../../lib/database";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function corsHeaders(request: NextRequest): Record<string, string> {
  const origin = request.headers.get("origin") ?? "";
  const isLocal = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin);

  return {
    "Access-Control-Allow-Origin": isLocal ? origin : request.nextUrl.origin,
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    Vary: "Origin",
    "Cache-Control": "no-store"
  };
}

export function OPTIONS(request: NextRequest) {
  return new NextResponse(null, { status: 204, headers: corsHeaders(request) });
}

/**
 * Run one read-only SQL statement against the host Supabase local database.
 * Writes, multi-statement input, and oversized queries are rejected.
 */
export async function POST(request: NextRequest) {
  let body: unknown;

  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Request body must be JSON." },
      { status: 400, headers: corsHeaders(request) }
    );
  }

  const sql = typeof (body as { sql?: unknown } | null)?.sql === "string" ? (body as { sql: string }).sql : "";

  if (!isReadOnlySql(sql)) {
    return NextResponse.json(
      { error: "Only one read-only SELECT, WITH, EXPLAIN, VALUES, or SHOW statement is allowed." },
      { status: 400, headers: corsHeaders(request) }
    );
  }

  try {
    const result = await runReadOnlyQuery(sql);

    return NextResponse.json(result, { status: 200, headers: corsHeaders(request) });
  } catch (error) {
    console.warn("[Apex database query]", describeDatabaseError(error));

    return NextResponse.json(
      { error: describeDatabaseError(error) },
      { status: 503, headers: corsHeaders(request) }
    );
  }
}
