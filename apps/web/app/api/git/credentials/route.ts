import { NextResponse, type NextRequest } from "next/server";
import { attachSessionCookie, resolveSession } from "../../../../lib/session";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  const session = resolveSession(request);
  const response = NextResponse.json({ ok: true });
  attachSessionCookie(response, session);
  return response;
}

export async function POST(request: NextRequest) {
  const session = resolveSession(request);
  const response = NextResponse.json({ ok: true });
  attachSessionCookie(response, session);
  return response;
}

export async function DELETE(request: NextRequest) {
  const session = resolveSession(request);
  const response = NextResponse.json({ ok: true });
  attachSessionCookie(response, session);
  return response;
}
