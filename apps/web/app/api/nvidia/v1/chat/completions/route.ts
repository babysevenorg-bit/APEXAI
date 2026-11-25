import { NextResponse, type NextRequest } from "next/server";
import { DEFAULT_NVIDIA_BASE_URL, PROVIDER_DEFINITIONS } from "@apex/models";
import { redactSecret, resolveActiveRuntime } from "../../../../../../lib/provider-config";
import { sharedApiKey, verifiedChatModelIds } from "../../../../../../lib/server-config";

export const runtime = "nodejs";
export const maxDuration = 180;

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization"
};

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: cors });
}

export async function POST(request: NextRequest) {
  const active = resolveActiveRuntime();

  if (active.status === "invalid") {
    return NextResponse.json(
      {
        error: `The activated ${PROVIDER_DEFINITIONS[active.provider].shortLabel} key is no longer available. Reactivate a model in Apex API Keys.`
      },
      { status: 401, headers: cors }
    );
  }

  let body: { model?: unknown; stream?: unknown };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400, headers: cors });
  }

  const requestedModel = typeof body.model === "string" ? body.model : "";

  if (active.status === "ready") {
    /*
     * The workbench starts with the Laguna default baked into its build. A model
     * activated in Apex API Keys must win, including OpenRouter models that the
     * workbench has never seen. The active model is therefore authoritative.
     */
    body.model = active.model;
  } else {
    if (!sharedApiKey) {
      return NextResponse.json(
        { error: "No active Apex provider key configured. Add a key in Apex API Keys." },
        { status: 401, headers: cors }
      );
    }
    if (!verifiedChatModelIds.includes(requestedModel)) {
      return NextResponse.json(
        { error: `Model '${requestedModel}' is not in the Apex verified chat allowlist.` },
        { status: 400, headers: cors }
      );
    }
    body.model = requestedModel;
  }

  const runtime =
    active.status === "ready"
      ? active
      : {
          provider: "nvidia" as const,
          apiKey: sharedApiKey!,
          baseUrl: (process.env.NVIDIA_BASE_URL ?? DEFAULT_NVIDIA_BASE_URL).replace(/\/+$/, ""),
          label: PROVIDER_DEFINITIONS.nvidia.shortLabel
        };

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    Authorization: `Bearer ${runtime.apiKey}`
  };
  if (runtime.provider === "openrouter") {
    headers["HTTP-Referer"] = "https://apex.spyrocompanies.com";
    headers["X-Title"] = "Apex by Spyro Companies";
  }

  try {
    const upstream = await fetch(`${runtime.baseUrl}/chat/completions`, {
      method: "POST",
      headers,
      body: JSON.stringify({ ...body, stream: body.stream === true }),
      signal: AbortSignal.timeout(180_000),
      cache: "no-store"
    });

    if (!upstream.ok) {
      const detail = await upstream.text().catch(() => "");
      return NextResponse.json(
        {
          error: `${runtime.label} request failed (${upstream.status}).`,
          detail: redactSecret(detail, [runtime.apiKey])
        },
        { status: upstream.status, headers: cors }
      );
    }

    return new Response(upstream.body, {
      status: 200,
      headers: {
        ...cors,
        "Content-Type": upstream.headers.get("content-type") ?? "application/json",
        "Cache-Control": "no-cache, no-transform",
        "X-Apex-Model": String(body.model)
      }
    });
  } catch (error) {
    return NextResponse.json(
      { error: redactSecret(error instanceof Error ? error.message : String(error), [runtime.apiKey]) },
      { status: 502, headers: cors }
    );
  }
}
