import { NextResponse, type NextRequest } from "next/server";
import { attachSessionCookie, resolveSession } from "../../../../lib/session";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  const session = resolveSession(request);
  const response = NextResponse.json({
    providers: [
      { id: "github", label: "GitHub", connected: true, credentialSource: "public" },
      { id: "gitlab", label: "GitLab", connected: false, credentialSource: null },
      { id: "bitbucket", label: "Bitbucket", connected: false, credentialSource: null },
    ],
  });
  attachSessionCookie(response, session);
  return response;
}
