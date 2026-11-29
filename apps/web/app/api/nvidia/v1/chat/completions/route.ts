import { NextResponse, type NextRequest } from "next/server";
import {
  chatWithProvider,
  DEFAULT_NVIDIA_BASE_URL,
  PROVIDER_DEFINITIONS,
  resolveChatCompletionModel,
  type ProviderCredential
} from "@apex/models";
import {
  providerAdapterCredential,
  providerSecrets,
  redactSecret,
  resolveActiveRuntime,
  resolveSharedCredential
} from "../../../../../../lib/provider-config";
import { verifiedChatModelIds } from "../../../../../../lib/server-config";

export const runtime = "nodejs";
export const maxDuration = 180;

function cors(request: NextRequest): Record<string, string> | null {
  const origin = request.headers.get("origin");
  const self = request.nextUrl.origin;
  const configured = (process.env.APEX_PUBLIC_ORIGIN ?? "")
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean);

  if (!origin || origin === self || configured.includes(origin)) {
    return {
      "Access-Control-Allow-Origin": origin ?? self,
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type, Authorization",
      Vary: "Origin"
    };
  }

  return null;
}

export async function OPTIONS(request: NextRequest) {
  const headers = cors(request);
  return headers
    ? new NextResponse(null, { status: 204, headers })
    : NextResponse.json({ error: "Origin is not allowed." }, { status: 403 });
}

export async function POST(request: NextRequest) {
  const headers = cors(request);
  if (!headers) {
    return NextResponse.json({ error: "Origin is not allowed." }, { status: 403 });
  }

  const active = resolveActiveRuntime();

  if (active.status === "invalid") {
    return NextResponse.json(
      {
        error: `The activated ${PROVIDER_DEFINITIONS[active.provider].shortLabel} key is no longer available. Reactivate a model in Apex API Keys.`
      },
      { status: 401, headers }
    );
  }

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400, headers });
  }

  const requestedModel = typeof body.model === "string" ? body.model : "";
  let credential: ProviderCredential;
  let label: string;
  let secrets: Array<string | undefined>;

  if (active.status === "ready") {
    const sharedNvidia = active.provider === "nvidia" && active.source === "apex";

    body.model = resolveChatCompletionModel({
      activeProvider: active.provider,
      activeSource: active.source,
      activeModel: active.model,
      requestedModel,
      verifiedModelIds: sharedNvidia ? verifiedChatModelIds : [requestedModel]
    });

    credential = providerAdapterCredential(active.provider, active);
    label = PROVIDER_DEFINITIONS[active.provider].shortLabel;
    secrets = providerSecrets(active);
  } else {
    const shared = resolveSharedCredential();

    if (!shared) {
      return NextResponse.json(
        { error: "No active Apex provider key configured. Add a key in Apex API Keys." },
        { status: 401, headers }
      );
    }

    if (!verifiedChatModelIds.includes(requestedModel)) {
      return NextResponse.json(
        { error: `Model '${requestedModel}' is not in the Apex verified chat allowlist.` },
        { status: 400, headers }
      );
    }

    body.model = requestedModel;
    credential = {
      provider: "nvidia",
      apiKey: shared.apiKey,
      baseUrl: shared.baseUrl || DEFAULT_NVIDIA_BASE_URL,
      credentialKind: "apiKey"
    };
    label = PROVIDER_DEFINITIONS.nvidia.shortLabel;
    secrets = providerSecrets(shared);
  }

  try {
    const response = await chatWithProvider(credential, body, 180_000);

    return new Response(response.body, {
      status: 200,
      headers: {
        ...headers,
        "Content-Type": response.headers.get("content-type") ?? "application/json",
        "Cache-Control": "no-cache, no-transform",
        "X-Apex-Model": String(body.model)
      }
    });
  } catch (error) {
    const message = redactSecret(error instanceof Error ? error.message : String(error), secrets);

    console.warn("[Apex chat upstream failure]", {
      provider: credential.provider,
      model: body.model,
      stream: body.stream === true,
      messages: Array.isArray(body.messages) ? body.messages.length : null,
      tools: Array.isArray(body.tools) ? body.tools.length : null,
      error: message.slice(0, 500)
    });

    return NextResponse.json({ error: `${label} request failed. ${message}` }, { status: 502, headers });
  }
}
