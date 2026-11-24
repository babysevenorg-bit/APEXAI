import { NextResponse } from "next/server";
import { hasProductionSecret } from "../../../lib/server-config";

export async function GET() {
  return NextResponse.json({
    ok: true,
    service: "apex-by-spyro-companies",
    phase: "foundation",
    encryptedCredentialStorage: hasProductionSecret
  });
}
