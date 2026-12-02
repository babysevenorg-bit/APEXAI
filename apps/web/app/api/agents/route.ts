import { NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Local coding-agent discovery (Codex / Claude Code / Gemini CLI) is provided
 * by the Electron main process in the desktop app. The web bridge has no local
 * CLI agents, but MUST return valid JSON instead of a Next 404 HTML page, or
 * the workbench `await response.json()` throws `Unexpected token '<'`.
 *
 * Shape matches the Electron `/apex-api/agents` payload; an empty list means
 * "no local agents here", NOT an error. Optional Codex connect is unaffected.
 */
export function GET() {
  return NextResponse.json({ agents: [] }, { status: 200, headers: { "Cache-Control": "no-store" } });
}
