import { NextResponse, type NextRequest } from "next/server";
import { probeDatabase } from "../../../../lib/database";
import { supabaseLocal } from "../../../../lib/supabase-local";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function corsHeaders(request: NextRequest): Record<string, string> {
  const origin = request.headers.get("origin") ?? "";
  const isLocal = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin);

  return {
    "Access-Control-Allow-Origin": isLocal ? origin : request.nextUrl.origin,
    "Access-Control-Allow-Methods": "GET, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    Vary: "Origin",
    "Cache-Control": "no-store"
  };
}

export function OPTIONS(request: NextRequest) {
  return new NextResponse(null, { status: 204, headers: corsHeaders(request) });
}

/**
 * Report whether the host Supabase stack answers, plus the Studio and API URLs
 * the workbench should show. The database connection string never appears here.
 */
export async function GET(request: NextRequest) {
  const probe = await probeDatabase();

  return NextResponse.json(
    {
      engine: "supabase-local",
      available: probe.available,
      serverVersion: probe.serverVersion,
      studioUrl: supabaseLocal.studioUrl,
      apiUrl: supabaseLocal.apiUrl,
      hint: probe.available
        ? "Supabase local is reachable from Apex."
        : "Supabase local is not running. Start it on the host with npx supabase start."
    },
    { status: 200, headers: corsHeaders(request) }
  );
}
