import { NextResponse, type NextRequest } from "next/server";
import { discoverModels, ModelRouter } from "@apex/models";
import { attachSessionCookie, resolveSession } from "../../../lib/session";
import { resolveCredentials, verifiedChatModelIds } from "../../../lib/server-config";

export async function GET(request: NextRequest) {
  const session = resolveSession(request);
  const credentials = resolveCredentials(session.sessionId);

  if (!credentials) {
    const response = NextResponse.json({ error: "No shared model key available." }, { status: 401 });
    attachSessionCookie(response, session);
    return response;
  }

  try {
    const profiles = await discoverModels(
      {
        apiKey: credentials.apiKey,
        baseUrl: credentials.baseUrl
      },
      credentials.source === "apex" ? { verifiedChatModelIds } : {}
    );
    const router = new ModelRouter(profiles, credentials.roleModelIds);
    const response = NextResponse.json({
      models: profiles,
      recommendations: router.recommendations(),
      total: profiles.length,
      usable: profiles.filter((profile) => profile.usable).length
    });
    attachSessionCookie(response, session);
    return response;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    const response = NextResponse.json({ error: message.split(credentials.apiKey).join("[redacted]") }, { status: 502 });
    attachSessionCookie(response, session);
    return response;
  }
}
