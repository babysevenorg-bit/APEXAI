import { NextResponse, type NextRequest } from "next/server";
import { chatWithProvider, DEFAULT_NVIDIA_BASE_URL, PROVIDER_DEFINITIONS } from "@apex/models";
import { resolveSharedCredential, providerSecrets } from "../../../../../../lib/provider-config";
import { verifiedChatModelIds } from "../../../../../../lib/server-config";
import { verifyBotToken } from "../../../../../../lib/bot-token";

export const runtime = "nodejs";
export const maxDuration = 180;

function cors(): Record<string, string> {
  return {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization",
  };
}

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: cors() });
}

export async function POST(request: NextRequest) {
  const headers = cors();

  const auth = request.headers.get("authorization") ?? "";
  const token = auth.startsWith("Bearer ") ? auth.slice(7).trim() : "";
  const payload = token ? verifyBotToken(token) : null;
  if (!payload) {
    return NextResponse.json({ error: "Invalid or expired bot token." }, { status: 401, headers });
  }

  const shared = resolveSharedCredential();
  if (!shared) {
    return NextResponse.json(
      { error: "No shared Apex key available. Configure NVIDIA_API_KEY in the bridge." },
      { status: 503, headers },
    );
  }

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400, headers });
  }

  const requestedModel = typeof body.model === "string" ? body.model : "";
  if (requestedModel && !verifiedChatModelIds.includes(requestedModel)) {
    return NextResponse.json(
      { error: `Model '${requestedModel}' is not in the Apex verified chat allowlist.` },
      { status: 400, headers },
    );
  }

  body.model = requestedModel || verifiedChatModelIds[0];
  const credential = {
    provider: "nvidia" as const,
    apiKey: shared.apiKey,
    baseUrl: shared.baseUrl || DEFAULT_NVIDIA_BASE_URL,
    credentialKind: "apiKey" as const,
  };
  const secrets = providerSecrets(shared);

  try {
    const response = await chatWithProvider(credential, body, 180_000);
    return new Response(response.body, {
      status: 200,
      headers: {
        ...headers,
        "Content-Type": response.headers.get("content-type") ?? "application/json",
        "Cache-Control": "no-cache, no-transform",
        "X-Apex-Bot": "dev",
      },
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return NextResponse.json({ error: `Bot request failed. ${message}` }, { status: 502, headers });
  }
}
