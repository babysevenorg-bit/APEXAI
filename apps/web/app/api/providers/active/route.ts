import { NextResponse, type NextRequest } from "next/server";
import {
  fetchProviderModels,
  isProviderId,
  PROVIDER_DEFINITIONS,
  type ProviderId
} from "@apex/models";
import {
  activeProviderView,
  activeProviderStore,
  providerAdapterCredential,
  providerSecrets,
  redactSecret,
  resolveProviderCredential
} from "../../../../lib/provider-config";

export const runtime = "nodejs";

export async function GET() {
  return NextResponse.json(
    { active: activeProviderView() },
    { headers: { "Cache-Control": "no-store" } }
  );
}

export async function POST(request: NextRequest) {
  let body: { provider?: unknown; model?: unknown; tested?: unknown };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  if (!isProviderId(body.provider)) {
    return NextResponse.json({ error: "Choose a supported provider." }, { status: 400 });
  }
  const provider: ProviderId = body.provider;
  const model = typeof body.model === "string" ? body.model.trim() : "";
  if (!model) {
    return NextResponse.json({ error: "Choose a model to activate." }, { status: 400 });
  }

  const credential = resolveProviderCredential(provider);
  if (!credential) {
    return NextResponse.json({ error: "Save a provider key first." }, { status: 401 });
  }

  try {
    const models = await fetchProviderModels(providerAdapterCredential(provider, credential), 20_000);
    if (!models.some((candidate) => candidate.id === model)) {
      return NextResponse.json(
        {
          error: `${model} is not in the ${PROVIDER_DEFINITIONS[provider].shortLabel} catalog. Pull models and try again.`
        },
        { status: 400 }
      );
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return NextResponse.json(
      { error: redactSecret(message, providerSecrets(credential)) },
      { status: 502 }
    );
  }

  const active = activeProviderStore.set({
    provider,
    model,
    tested: body.tested === true,
    credentialSource: credential.source,
    updatedAt: new Date().toISOString()
  });
  return NextResponse.json({ active });
}

export async function DELETE() {
  activeProviderStore.delete();
  return NextResponse.json({ active: null });
}
