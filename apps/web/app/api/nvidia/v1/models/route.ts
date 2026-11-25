import { NextResponse } from "next/server";
import { createProviderClient, PROVIDER_DEFINITIONS } from "@apex/models";
import { redactSecret, resolveActiveRuntime } from "../../../../../lib/provider-config";
import { sharedApiKey, verifiedChatModelIds } from "../../../../../lib/server-config";

export const runtime = "nodejs";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization"
};

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: cors });
}

export async function GET() {
  const active = resolveActiveRuntime();

  if (active.status === "invalid") {
    return NextResponse.json(
      { error: `The activated ${PROVIDER_DEFINITIONS[active.provider].shortLabel} key is no longer available.` },
      { status: 401, headers: cors }
    );
  }

  if (active.status === "none" && !sharedApiKey) {
    return NextResponse.json(
      { error: "No active Apex provider key configured." },
      { status: 401, headers: cors }
    );
  }

  const provider = active.status === "ready" ? active.provider : "nvidia";
  const apiKey = active.status === "ready" ? active.apiKey : sharedApiKey!;
  const baseUrl =
    active.status === "ready"
      ? active.baseUrl
      : (process.env.NVIDIA_BASE_URL ?? PROVIDER_DEFINITIONS.nvidia.defaultBaseUrl).replace(/\/+$/, "");

  try {
    const client = createProviderClient(provider, { apiKey, baseUrl, timeoutMs: 30_000 });
    const rawModels = await client.listModels();
    const allowed = new Set(verifiedChatModelIds);
    const sharedNvidia = provider === "nvidia" && (active.status === "none" || active.source === "apex");
    const data = rawModels
      .filter((model) => !sharedNvidia || allowed.has(model.id))
      .map((model) => ({
        ...model,
        object: "model",
        owned_by: model.owned_by ?? PROVIDER_DEFINITIONS[provider].shortLabel
      }));

    return NextResponse.json({ object: "list", data }, { status: 200, headers: cors });
  } catch (error) {
    return NextResponse.json(
      { error: redactSecret(error instanceof Error ? error.message : String(error), [apiKey]) },
      { status: 502, headers: cors }
    );
  }
}
