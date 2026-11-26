import { NextResponse, type NextRequest } from "next/server";
import {
  allowDatabaseRequest,
  connectorStatusPayload,
  DATABASE_LIMITS,
  deleteCredential,
  errorResponse,
  invalidConnectorResponse,
  rateLimitedResponse,
  readBoundedJson,
  saveCredential
} from "../../../../lib/database-api";
import { isDatabaseConnectorId } from "@apex/models";

export const runtime = "nodejs";

interface RouteContext {
  params: Promise<{ connector: string }>;
}

export async function GET(request: NextRequest, { params }: RouteContext) {
  if (!allowDatabaseRequest(request)) return rateLimitedResponse();
  const { connector } = await params;
  const payload = connectorStatusPayload(connector);
  return payload
    ? NextResponse.json(payload, { headers: { "Cache-Control": "no-store" } })
    : invalidConnectorResponse();
}

export async function POST(request: NextRequest, { params }: RouteContext) {
  if (!allowDatabaseRequest(request)) return rateLimitedResponse();
  const { connector } = await params;

  if (!isDatabaseConnectorId(connector)) return invalidConnectorResponse();

  try {
    const body = await readBoundedJson(request, DATABASE_LIMITS.MAX_SECRET_CHARS * 4);
    return NextResponse.json(saveCredential(connector, body), { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function DELETE(request: NextRequest, { params }: RouteContext) {
  if (!allowDatabaseRequest(request)) return rateLimitedResponse();
  const { connector } = await params;

  if (!isDatabaseConnectorId(connector)) return invalidConnectorResponse();

  return NextResponse.json(deleteCredential(connector), { headers: { "Cache-Control": "no-store" } });
}
