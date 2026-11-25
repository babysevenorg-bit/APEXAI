import { NextResponse, type NextRequest } from "next/server";
import { isProviderId } from "@apex/models";
import { autoSelectModel } from "../../../../lib/provider-auto";
import {
  redactSecret,
  resolveProviderCredential,
  resolveSharedCredential
} from "../../../../lib/provider-config";

export const runtime = "nodejs";
export const maxDuration = 180;

export async function POST(request: NextRequest) {
  let body: { provider?: unknown };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  if (!isProviderId(body.provider)) {
    return NextResponse.json({ error: "Choose NVIDIA or OpenRouter." }, { status: 400 });
  }

  const credential = resolveProviderCredential(body.provider);

  if (!credential) {
    return NextResponse.json({ error: "Save a provider key first." }, { status: 401 });
  }

  try {
    const result = await autoSelectModel(body.provider);
    return NextResponse.json(
      { ok: true, ...result },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return NextResponse.json(
      {
        ok: false,
        error: redactSecret(message, [credential.apiKey, resolveSharedCredential()?.apiKey])
      },
      { status: 502 }
    );
  }
}
