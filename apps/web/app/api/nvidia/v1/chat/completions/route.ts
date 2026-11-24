import { NextResponse, type NextRequest } from "next/server";
import { DEFAULT_NVIDIA_BASE_URL } from "@apex/models";
import { sharedApiKey, verifiedChatModelIds } from "../../../../../../lib/server-config";

export const runtime = "nodejs";
export const maxDuration = 180;

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization"
};

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: cors });
}

export async function POST(request: NextRequest) {
  if (!sharedApiKey) {
    return NextResponse.json({ error: "No shared Apex NVIDIA key configured." }, { status: 401, headers: cors });
  }

  let body: { model?: unknown; stream?: unknown };
  try {
    body = (await request.json()) as { model?: unknown; stream?: unknown };
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400, headers: cors });
  }

  const model = typeof body.model === "string" ? body.model : "";
  if (!verifiedChatModelIds.includes(model)) {
    return NextResponse.json(
      { error: `Model '${model}' is not in the Apex verified chat allowlist.` },
      { status: 400, headers: cors }
    );
  }

  const baseUrl = (process.env.NVIDIA_BASE_URL ?? DEFAULT_NVIDIA_BASE_URL).replace(/\/+$/, "");

  try {
    const upstream = await fetch(`${baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${sharedApiKey}`
      },
      body: JSON.stringify({ ...body, model, stream: body.stream === true }),
      signal: AbortSignal.timeout(180_000),
      cache: "no-store"
    });

    if (!upstream.ok) {
      const detail = await upstream.text().catch(() => "");
      return NextResponse.json(
        { error: `NVIDIA request failed (${upstream.status}).`, detail: detail.slice(0, 1000) },
        { status: upstream.status, headers: cors }
      );
    }

    return new Response(upstream.body, {
      status: 200,
      headers: {
        ...cors,
        "Content-Type": upstream.headers.get("content-type") ?? "application/json",
        "Cache-Control": "no-cache, no-transform"
      }
    });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : String(error) },
      { status: 502, headers: cors }
    );
  }
}
