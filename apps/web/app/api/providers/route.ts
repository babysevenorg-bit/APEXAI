import { NextResponse, type NextRequest } from "next/server";
import {
  createProviderClient,
  isProviderId,
  PROVIDER_DEFINITIONS,
  type ProviderId
} from "@apex/models";
import {
  activeProviderView,
  deleteProviderCredential,
  providerStatuses,
  setProviderCredential
} from "../../../lib/provider-config";

export const runtime = "nodejs";

function payload() {
  return { providers: providerStatuses(), active: activeProviderView() };
}

function parseProvider(value: unknown): ProviderId | null {
  return isProviderId(value) ? value : null;
}

export async function GET() {
  return NextResponse.json(payload(), { headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: NextRequest) {
  let body: { provider?: unknown; apiKey?: unknown; baseUrl?: unknown };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const provider = parseProvider(body.provider);
  if (!provider) {
    return NextResponse.json({ error: "Choose NVIDIA or OpenRouter." }, { status: 400 });
  }

  const apiKey = typeof body.apiKey === "string" ? body.apiKey.trim() : "";
  if (!apiKey) {
    return NextResponse.json({ error: `${PROVIDER_DEFINITIONS[provider].shortLabel} API key is required.` }, { status: 400 });
  }

  const rawBaseUrl =
    typeof body.baseUrl === "string" && body.baseUrl.trim()
      ? body.baseUrl.trim()
      : PROVIDER_DEFINITIONS[provider].defaultBaseUrl;
  const baseUrl = rawBaseUrl.replace(/\/+$/, "");

  if (!/^https?:\/\//i.test(baseUrl)) {
    return NextResponse.json({ error: "Base URL must start with http:// or https://." }, { status: 400 });
  }

  try {
    const client = createProviderClient(provider, { apiKey, baseUrl, timeoutMs: 20_000 });
    const models = await client.listModels();
    if (!models.length) {
      return NextResponse.json(
        { error: `${PROVIDER_DEFINITIONS[provider].shortLabel} returned no models. Check the key and endpoint.` },
        { status: 401 }
      );
    }
    setProviderCredential(provider, { apiKey, baseUrl });
    return NextResponse.json({ ...payload(), modelCount: models.length });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return NextResponse.json(
      { error: `Could not verify that key: ${message}` },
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
    return NextResponse.json({ error: "Choose NVIDIA or OpenRouter to remove." }, { status: 400 });
  }

  deleteProviderCredential(provider);
  return NextResponse.json(payload());
}
