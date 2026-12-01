import { NextResponse, type NextRequest } from "next/server";
import { attachSessionCookie, resolveSession } from "../../../../lib/session";
import { issueBotToken } from "../../../../lib/bot-token";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  const session = resolveSession(request);
  const token = issueBotToken(session.sessionId);
  const origin = request.nextUrl.origin;
  const response = NextResponse.json({
    token,
    endpoint: `${origin}/api/bot/v1/chat/completions`,
    scope: "bot-dev",
    note: "Dev-only token. Replace with your own provider key for production.",
  });
  attachSessionCookie(response, session);
  return response;
}

export async function GET(request: NextRequest) {
  return POST(request);
}
