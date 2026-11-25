import { NextResponse, type NextRequest } from "next/server";
import {
  createProviderClient,
  inferProfile,
  isProviderId,
  type ProviderId
} from "@apex/models";
import {
  activeProviderView,
  resolveProviderCredential,
  redactSecret
} from "../../../../lib/provider-config";
import { verifiedChatModelIds } from "../../../../lib/server-config";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  const providerParam = request.nextUrl.searchParams.get("provider");
  if (!isProviderId(providerParam)) {
    return NextResponse.json({ error: "Use provider=nvidia or provider=openrouter." }, { status: 400 });
  }
  const provider: ProviderId = providerParam;

  const credential = resolveProviderCredential(provider);
  if (!credential) {
    return NextResponse.json(
      { error: `Add a ${provider === "nvidia" ? "NVIDIA" : "OpenRouter"} key first.` },
      { status: 401 }
    );
  }

  try {
    const client = createProviderClient(provider, {
      apiKey: credential.apiKey,
      baseUrl: credential.baseUrl,
      timeoutMs: 30_000
    });
    const rawModels = await client.listModels();
    const profiles = rawModels.map(inferProfile);

    if (provider === "nvidia" && credential.source === "apex") {
      const verified = new Set(verifiedChatModelIds);
      for (const profile of profiles) {
        if (!verified.has(profile.id)) {
          profile.usable = false;
          profile.rejectReason = "Chat endpoint unavailable for the shared key.";
        }
      }
    }

    const active = activeProviderView();
    return NextResponse.json(
      {
        provider,
        source: credential.source,
        models: profiles,
        activeModelId: active?.provider === provider ? active.model : null,
        total: profiles.length,
        usable: profiles.filter((profile) => profile.usable).length
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return NextResponse.json(
      { error: redactSecret(message, [credential.apiKey]) },
      { status: 502 }
    );
  }
}
