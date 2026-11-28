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
     * The activated model is the default, not a lock. Honor a model chosen in
     * the chat picker, while shared NVIDIA keys stay inside the verified
     * allowlist so credentials cannot be used for unvetted endpoints.
     */
    const sharedNvidia = active.provider === "nvidia" && active.source === "apex";
    const requestedAllowed = sharedNvidia ? verifiedChatModelIds.includes(requestedModel) : Boolean(requestedModel);
    body.model = requestedAllowed ? requestedModel : active.model;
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

  const payload = JSON.stringify({ ...body, stream: body.stream === true });
  const maxAttempts = 3;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const upstream = await fetch(`${runtime.baseUrl}/chat/completions`, {
        method: "POST",
        headers,
        body: payload,
        signal: AbortSignal.timeout(180_000),
        cache: "no-store"
      });

      if (!upstream.ok) {
        const detail = await upstream.text().catch(() => "");
        const redactedDetail = redactSecret(detail, [runtime.apiKey]);

        console.warn("[Apex chat upstream failure]", {
          attempt,
          status: upstream.status,
          model: body.model,
          stream: body.stream === true,
          messages: Array.isArray((body as { messages?: unknown }).messages)
            ? (body as { messages?: unknown[] }).messages?.length
            : null,
          tools: Array.isArray((body as { tools?: unknown }).tools)
            ? (body as { tools?: unknown[] }).tools?.length
            : null,
          detail: redactedDetail.slice(0, 500)
        });

        if ([502, 503, 504].includes(upstream.status) && attempt < maxAttempts) {
          await new Promise((resolve) => setTimeout(resolve, attempt * 600));
          continue;
        }

        return NextResponse.json(
          { error: `${runtime.label} request failed (${upstream.status}).`, detail: redactedDetail },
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
      const message = redactSecret(error instanceof Error ? error.message : String(error), [runtime.apiKey]);

      if (attempt < maxAttempts) {
        await new Promise((resolve) => setTimeout(resolve, attempt * 600));
        continue;
      }

      return NextResponse.json({ error: message }, { status: 502, headers: cors });
    }
  }

  return NextResponse.json(
    { error: `${runtime.label} request failed after ${maxAttempts} attempts.` },
    { status: 502, headers: cors }
  );
}
