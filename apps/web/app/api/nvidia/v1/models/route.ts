import { NextResponse, type NextRequest } from "next/server";
import {
  DEFAULT_NVIDIA_BASE_URL,
  fetchProviderModels,
  PROVIDER_DEFINITIONS,
  type ProviderCredential
} from "@apex/models";
import {
  providerAdapterCredential,
  providerSecrets,
  redactSecret,
  resolveActiveRuntime,
  resolveSharedCredential
} from "../../../../../lib/provider-config";
import { verifiedChatModelIds } from "../../../../../lib/server-config";

export const runtime = "nodejs";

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
      "Access-Control-Allow-Methods": "GET, OPTIONS",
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

export async function GET(request: NextRequest) {
  const headers = cors(request);
  if (!headers) {
    return NextResponse.json({ error: "Origin is not allowed." }, { status: 403 });
  }

  const active = resolveActiveRuntime();

  if (active.status === "invalid") {
    return NextResponse.json(
      { error: `The activated ${PROVIDER_DEFINITIONS[active.provider].shortLabel} key is no longer available.` },
      { status: 401, headers }
    );
  }

  if (active.status === "none" && !resolveSharedCredential()) {
    return NextResponse.json(
      { error: "No active Apex provider key configured." },
      { status: 401, headers }
    );
  }

  let credential: ProviderCredential;
  let secrets: Array<string | undefined>;
  let sharedNvidia: boolean;

  if (active.status === "ready") {
    credential = providerAdapterCredential(active.provider, active);
    secrets = providerSecrets(active);
    sharedNvidia = active.provider === "nvidia" && active.source === "apex";
  } else {
    const shared = resolveSharedCredential()!;
    credential = {
      provider: "nvidia",
      apiKey: shared.apiKey,
      baseUrl: shared.baseUrl || DEFAULT_NVIDIA_BASE_URL,
      credentialKind: "apiKey"
    };
    secrets = providerSecrets(shared);
    sharedNvidia = true;
  }

  try {
    const rawModels = await fetchProviderModels(credential, 30_000);
    const allowed = new Set(verifiedChatModelIds);
    const data = rawModels
      .filter((model) => !sharedNvidia || allowed.has(model.id))
      .map((model) => ({
        ...model,
        object: "model",
        owned_by: model.owned_by ?? PROVIDER_DEFINITIONS[credential.provider].shortLabel
      }));

    return NextResponse.json({ object: "list", data }, { status: 200, headers });
  } catch (error) {
    return NextResponse.json(
      { error: redactSecret(error instanceof Error ? error.message : String(error), secrets) },
      { status: 502, headers }
    );
  }
}
