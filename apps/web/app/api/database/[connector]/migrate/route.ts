import { NextResponse, type NextRequest } from "next/server";
import {
  allowDatabaseRequest,
  applyDatabaseWrite,
  DATABASE_LIMITS,
  errorResponse,
  invalidConnectorResponse,
  rateLimitedResponse,
  readBoundedJson
} from "../../../../../lib/database-api";
import { isDatabaseConnectorId } from "@apex/models";

export const runtime = "nodejs";

interface RouteContext {
  params: Promise<{ connector: string }>;
}

export async function POST(request: NextRequest, { params }: RouteContext) {
  if (!allowDatabaseRequest(request)) return rateLimitedResponse();
  const { connector } = await params;

  if (!isDatabaseConnectorId(connector)) return invalidConnectorResponse();

  try {
    const body = await readBoundedJson(request, DATABASE_LIMITS.MAX_SQL_CHARS * 2);
    return NextResponse.json(await applyDatabaseWrite(connector, body, "migration"), {
      headers: { "Cache-Control": "no-store" }
    });
  } catch (error) {
    return errorResponse(error);
  }
}
