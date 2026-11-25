import { NextResponse, type NextRequest } from "next/server";
import { hybridController } from "@apex/orchestrator";
import { isApexAgentMode, summarizeContext, type ApexAgentMode, type CompactableMessage } from "@apex/hybrid";
import { attachSessionCookie, resolveSession } from "../../../lib/session";

export const runtime = "nodejs";

interface HybridBody {
  projectId?: unknown;
  action?: unknown;
  snapshotId?: unknown;
  toolCall?: unknown;
  prompt?: unknown;
  mode?: unknown;
  messages?: unknown;
}

function authorizedProject(request: NextRequest, requested: unknown): string | null {
  const session = resolveSession(request);
  return typeof requested === "string" && requested === session.sessionId ? requested : null;
}

export async function GET(request: NextRequest) {
  const session = resolveSession(request);
  const projectId = request.nextUrl.searchParams.get("projectId");

  if (!projectId || projectId !== session.sessionId) {
    const response = NextResponse.json({ error: "Unknown project." }, { status: 403 });
    attachSessionCookie(response, session);
    return response;
  }

  const response = NextResponse.json({
    projectId,
    snapshots: hybridController.listSnapshots(projectId),
    tools: hybridController.describeToolsForMode(hybridController.getMode(projectId)),
    mode: hybridController.getMode(projectId),
    capabilities: hybridController.describeCapabilities(projectId)
  });
  attachSessionCookie(response, session);
  return response;
}

export async function POST(request: NextRequest) {
  const session = resolveSession(request);
  let body: HybridBody;

  try {
    body = (await request.json()) as HybridBody;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const projectId = authorizedProject(request, body.projectId);
  if (!projectId) {
    const response = NextResponse.json({ error: "Unknown project." }, { status: 403 });
    attachSessionCookie(response, session);
    return response;
  }

  const requestedMode = body.mode;
  const mode: ApexAgentMode | undefined =
    requestedMode === undefined
      ? undefined
      : isApexAgentMode(requestedMode)
        ? requestedMode
        : undefined;

  if (requestedMode !== undefined && !mode) {
    const response = NextResponse.json({ error: "Unknown agent mode." }, { status: 400 });
    attachSessionCookie(response, session);
    return response;
  }

  if (body.action === "mode") {
    if (!mode) {
      const response = NextResponse.json({ error: "mode is required." }, { status: 400 });
      attachSessionCookie(response, session);
      return response;
    }
    const activeMode = hybridController.setMode(mode, projectId);
    const response = NextResponse.json({
      mode: activeMode,
      capabilities: hybridController.describeCapabilities(projectId)
    });
    attachSessionCookie(response, session);
    return response;
  }

  if (body.action === "prepare") {
    if (typeof body.prompt !== "string" || !body.prompt.trim()) {
      const response = NextResponse.json({ error: "prompt is required." }, { status: 400 });
      attachSessionCookie(response, session);
      return response;
    }
    const response = NextResponse.json(hybridController.preparePrompt(body.prompt, mode, projectId));
    attachSessionCookie(response, session);
    return response;
  }

  if (body.action === "summary") {
    if (!Array.isArray(body.messages)) {
      const response = NextResponse.json({ error: "messages must be an array." }, { status: 400 });
      attachSessionCookie(response, session);
      return response;
    }
    const messages = body.messages.filter(
      (message): message is CompactableMessage =>
        Boolean(
          message &&
          typeof message === "object" &&
          typeof (message as CompactableMessage).role === "string" &&
          typeof (message as CompactableMessage).content === "string"
        ),
    );
    const response = NextResponse.json({ summary: summarizeContext(messages) });
    attachSessionCookie(response, session);
    return response;
  }

  if (body.action === "restore") {
    if (typeof body.snapshotId !== "string" || !body.snapshotId) {
      return NextResponse.json({ error: "snapshotId is required." }, { status: 400 });
    }
    const files = hybridController.restoreSnapshot(projectId, body.snapshotId);
    if (!files) {
      return NextResponse.json({ error: "Snapshot was not found." }, { status: 404 });
    }
    const response = NextResponse.json({
      name: "restore_snapshot",
      output: `Restored snapshot ${body.snapshotId.slice(0, 8)}.`,
      files
    });
    attachSessionCookie(response, session);
    return response;
  }

  const call = typeof body.toolCall === "string" ? body.toolCall : null;
  if (!call) {
    return NextResponse.json({ error: "toolCall must be a <tool> string." }, { status: 400 });
  }

  try {
    const result = await hybridController.runToolCall(projectId, call, mode ? { mode } : {});
    const response = NextResponse.json(result);
    attachSessionCookie(response, session);
    return response;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    const response = NextResponse.json({ error: message }, { status: 400 });
    attachSessionCookie(response, session);
    return response;
  }
}
