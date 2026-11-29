import { NextResponse, type NextRequest } from "next/server";
import { isProviderId, providerProbeText } from "@apex/models";
import {
  providerAdapterCredential,
  providerSecrets,
  redactSecret,
  resolveProviderCredential
} from "../../../../lib/provider-config";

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
    return NextResponse.json({ error: "Choose a supported provider." }, { status: 400 });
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
    const content = await providerProbeText(providerAdapterCredential(body.provider, credential), model, 45_000);

    return NextResponse.json({
      ok: true,
      provider: body.provider,
      model,
      content: content.slice(0, 240),
      latencyMs: Date.now() - started
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return NextResponse.json(
      {
        ok: false,
        provider: body.provider,
        model,
        error: redactSecret(message, providerSecrets(credential))
      },
      { status: 502 }
    );
  }
}
