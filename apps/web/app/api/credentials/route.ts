import { NextResponse, type NextRequest } from "next/server";
import type { AgentRole } from "@apex/core";
import { DEFAULT_NVIDIA_BASE_URL, NvidiaClient, maskApiKey } from "@apex/models";
import { attachSessionCookie, resolveSession, SESSION_COOKIE } from "../../../lib/session";
import {
  defaultBaseUrl,
  hasProductionSecret,
  resolveCredentials,
  sharedApiKey,
  vault
} from "../../../lib/server-config";

function roleModelIdsFrom(value: unknown): Partial<Record<AgentRole, string>> | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) return undefined;
  const result: Partial<Record<AgentRole, string>> = {};
  for (const [key, modelId] of Object.entries(value)) {
    if (typeof modelId === "string" && modelId.trim()) {
      result[key as AgentRole] = modelId.trim();
    }
  }
  return result;
}

export async function GET(request: NextRequest) {
  const session = resolveSession(request);
  const userRecord = vault.get(session.sessionId);
  const resolved = resolveCredentials(session.sessionId);

  const response = NextResponse.json({
    configured: Boolean(resolved),
    source: resolved?.source ?? null,
    userConfigured: Boolean(userRecord),
    sharedKeyAvailable: Boolean(sharedApiKey),
    maskedApiKey: resolved ? maskApiKey(resolved.apiKey) : undefined,
    baseUrl: userRecord?.baseUrl ?? defaultBaseUrl,
    updatedAt: userRecord?.updatedAt,
    productionSecret: hasProductionSecret
  });
  attachSessionCookie(response, session);
  return response;
}

export async function POST(request: NextRequest) {
  let body: { apiKey?: unknown; baseUrl?: unknown; roleModelIds?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const apiKey = typeof body.apiKey === "string" ? body.apiKey.trim() : "";
  const baseUrl =
    typeof body.baseUrl === "string" && body.baseUrl.trim()
      ? body.baseUrl.trim().replace(/\/+$/, "")
      : defaultBaseUrl || DEFAULT_NVIDIA_BASE_URL;

  if (!apiKey) {
    return NextResponse.json({ error: "NVIDIA API key is required." }, { status: 400 });
  }

  try {
    const client = new NvidiaClient({ apiKey, baseUrl });
    const models = await client.listModels();
    const session = resolveSession(request);
    vault.set(session.sessionId, {
      apiKey,
      baseUrl,
      roleModelIds: roleModelIdsFrom(body.roleModelIds)
    });

    const response = NextResponse.json({
      ok: true,
      source: "user" as const,
      userConfigured: true,
      sharedKeyAvailable: Boolean(sharedApiKey),
      maskedApiKey: maskApiKey(apiKey),
      baseUrl,
      modelCount: models.length
    });
    attachSessionCookie(response, session);
    return response;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return NextResponse.json({ error: `Could not verify that API key: ${message}` }, { status: 401 });
  }
}

export async function DELETE(request: NextRequest) {
  const session = resolveSession(request);
  vault.delete(session.sessionId);
  const response = NextResponse.json({
    ok: true,
    configured: Boolean(sharedApiKey),
    source: sharedApiKey ? ("apex" as const) : null
  });
  if (!session.isNew) {
    response.cookies.set(SESSION_COOKIE, "", { path: "/", maxAge: 0 });
  }
  return response;
}
