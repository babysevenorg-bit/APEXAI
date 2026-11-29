import { NextResponse, type NextRequest } from "next/server";
import {
  fetchProviderModels,
  isProviderId,
  PROVIDER_DEFINITIONS,
  validateProviderCredentialInput,
  type ProviderId,
  type ValidatedProviderCredential
} from "@apex/models";
import {
  activeProviderView,
  deleteProviderCredential,
  providerAdapterCredential,
  providerSecrets,
  providerStatuses,
  redactSecret,
  setProviderCredential
} from "../../../lib/provider-config";

export const runtime = "nodejs";

function payload() {
  return { providers: providerStatuses(), active: activeProviderView() };
}

function parseProvider(value: unknown): ProviderId | null {
  return isProviderId(value) ? value : null;
}

function storedValue(value: ValidatedProviderCredential) {
  return {
    apiKey: value.apiKey,
    baseUrl: value.baseUrl,
    credentialKind: value.credentialKind,
    ...(value.region ? { region: value.region } : {}),
    ...(value.accessKeyId ? { accessKeyId: value.accessKeyId } : {}),
    ...(value.sessionToken ? { sessionToken: value.sessionToken } : {})
  };
}

export async function GET() {
  return NextResponse.json(payload(), { headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: NextRequest) {
  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const validation = validateProviderCredentialInput(body);
  if (!validation.ok) {
    return NextResponse.json({ error: validation.error }, { status: 400 });
  }

  const value = validation.value;
  const definition = PROVIDER_DEFINITIONS[value.provider];

  try {
    const models = await fetchProviderModels(providerAdapterCredential(value.provider, value), 20_000);

    if (!models.length) {
      return NextResponse.json(
        { error: `${definition.shortLabel} returned no models. Check the key and endpoint.` },
        { status: 401 }
      );
    }

    setProviderCredential(value.provider, storedValue(value));
    return NextResponse.json({ ...payload(), modelCount: models.length });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return NextResponse.json(
      { error: `Could not verify that key: ${redactSecret(message, providerSecrets(value))}` },
      { status: 401 }
    );
  }
}

export async function DELETE(request: NextRequest) {
  let body: { provider?: unknown } = {};
  try {
    body = (await request.json()) as typeof body;
  } catch {
    // Treat an empty body as no provider rather than failing the request.
  }

  const provider = parseProvider(body.provider);
  if (!provider) {
    return NextResponse.json({ error: "Choose a supported provider to remove." }, { status: 400 });
  }

  deleteProviderCredential(provider);
  return NextResponse.json(payload());
}
