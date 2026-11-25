import { NextResponse } from "next/server";
import { resolveActiveRuntime } from "../../../../../lib/provider-config";

export const runtime = "nodejs";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization"
};

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: cors });
}

/** Public, secret-free hint so the workbench can show the activated model. */
export async function GET() {
  const active = resolveActiveRuntime();
  const body =
    active.status === "ready"
      ? {
          active: true,
          provider: active.provider,
          model: active.model,
          label: active.label,
          source: active.source
        }
      : { active: false, provider: null, model: null, label: null, source: null };

  return NextResponse.json(body, { status: 200, headers: { ...cors, "Cache-Control": "no-store" } });
}
