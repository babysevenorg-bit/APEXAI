import { randomUUID } from "node:crypto";
import type { NextRequest, NextResponse } from "next/server";

export const SESSION_COOKIE = "apex_session";

export interface SessionInfo {
  sessionId: string;
  isNew: boolean;
}

export function resolveSession(request: NextRequest): SessionInfo {
  const existing = request.cookies.get(SESSION_COOKIE)?.value;
  return existing ? { sessionId: existing, isNew: false } : { sessionId: randomUUID(), isNew: true };
}

export function attachSessionCookie(response: NextResponse, session: SessionInfo): void {
  if (!session.isNew) return;
  response.cookies.set(SESSION_COOKIE, session.sessionId, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 30
  });
}
