import { NextResponse, type NextRequest } from "next/server";
import { allowDatabaseRequest, rateLimitedResponse, statusPayload } from "../../../lib/database-api";

export const runtime = "nodejs";

export function GET(request: NextRequest) {
  if (!allowDatabaseRequest(request)) return rateLimitedResponse();
  return NextResponse.json(statusPayload(), { headers: { "Cache-Control": "no-store" } });
}
