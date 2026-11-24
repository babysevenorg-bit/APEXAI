import { NextResponse, type NextRequest } from "next/server";
import { DEFAULT_NVIDIA_BASE_URL } from "@apex/models";
import { sharedApiKey, verifiedChatModelIds } from "../../../../../lib/server-config";

export const runtime = "nodejs";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization"
};

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: cors });
}

export async function GET() {
  if (!sharedApiKey) {
    return NextResponse.json({ error: "No shared Apex NVIDIA key configured." }, { status: 401, headers: cors });
  }

  try {
    const response = await fetch(`${(process.env.NVIDIA_BASE_URL ?? DEFAULT_NVIDIA_BASE_URL).replace(/\/+$/, "")}/models`, {
      headers: { Authorization: `Bearer ${sharedApiKey}` },
      cache: "no-store"
    });
    const payload = (await response.json()) as { data?: Array<{ id: string; owned_by?: string }> };
    const allowed = new Set(verifiedChatModelIds);
    const data = (payload.data ?? [])
      .filter((model) => allowed.has(model.id))
      .map((model) => ({ ...model, object: "model", owned_by: model.owned_by ?? "nvidia" }));

    return NextResponse.json({ object: "list", data }, { status: response.ok ? 200 : response.status, headers: cors });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : String(error) },
      { status: 502, headers: cors }
    );
  }
}
