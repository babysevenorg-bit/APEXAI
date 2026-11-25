import { NextResponse, type NextRequest } from "next/server";
import { createProviderClient, isProviderId } from "@apex/models";
import { redactSecret, resolveProviderCredential } from "../../../../lib/provider-config";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function POST(request: NextRequest) {
  let body: { provider?: unknown; model?: unknown };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  if (!isProviderId(body.provider)) {
    return NextResponse.json({ error: "Choose NVIDIA or OpenRouter." }, { status: 400 });
  }
  const model = typeof body.model === "string" ? body.model.trim() : "";
  if (!model) {
    return NextResponse.json({ error: "Choose a model to test." }, { status: 400 });
  }

  const credential = resolveProviderCredential(body.provider);
  if (!credential) {
    return NextResponse.json({ error: "Save a provider key first." }, { status: 401 });
  }

  const started = Date.now();
  try {
    const client = createProviderClient(body.provider, {
      apiKey: credential.apiKey,
      baseUrl: credential.baseUrl,
      timeoutMs: 45_000
    });
    const response = await client.chat({
      model,
      messages: [{ role: "user", content: "Reply with exactly OK." }],
      temperature: 0,
      maxTokens: 16
    });
    return NextResponse.json({
      ok: true,
      provider: body.provider,
      model,
      content: response.content.slice(0, 240),
      latencyMs: Date.now() - started
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return NextResponse.json(
      {
        ok: false,
        provider: body.provider,
        model,
        error: redactSecret(message, [credential.apiKey])
      },
      { status: 502 }
    );
  }
}
