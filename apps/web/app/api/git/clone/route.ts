import { NextResponse, type NextRequest } from "next/server";
import { attachSessionCookie, resolveSession } from "../../../../lib/session";

export const runtime = "nodejs";

const MAX_FILE_BYTES = 100 * 1024;
const MAX_TOTAL_BYTES = 500 * 1024;

function parseRepoUrl(input: string): { owner: string; repo: string; branch: string } | null {
  const value = input.trim().replace(/#.*$/, "");
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    return null;
  }
  if (parsed.protocol !== "https:" || parsed.hostname.toLowerCase() !== "github.com") {
    return null;
  }
  const segments = parsed.pathname.split("/").filter(Boolean);
  if (segments.length < 2) return null;
  const owner = decodeURIComponent(segments[0]);
  const repo = decodeURIComponent(segments[1]).replace(/\.git$/, "");
  const branchMatch = /#([^?#]+)$/.exec(input.trim());
  const branch = branchMatch?.[1]?.trim() || "HEAD";
  return { owner, repo, branch };
}

export async function POST(request: NextRequest) {
  const session = resolveSession(request);
  let body: { repoUrl?: unknown; branch?: unknown };
  try {
    body = (await request.json()) as { repoUrl?: unknown; branch?: unknown };
  } catch {
    const response = NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
    attachSessionCookie(response, session);
    return response;
  }

  const repoUrl = typeof body.repoUrl === "string" ? body.repoUrl : "";
  const branchOverride = typeof body.branch === "string" && body.branch.trim() ? body.branch.trim() : undefined;
  const parsed = parseRepoUrl(repoUrl);
  if (!parsed) {
    const response = NextResponse.json({ error: "Use an HTTPS GitHub repository URL." }, { status: 400 });
    attachSessionCookie(response, session);
    return response;
  }
  const owner = parsed.owner;
  const repo = parsed.repo;
  const branch = branchOverride || parsed.branch;

  const headers: Record<string, string> = {
    Accept: "application/vnd.github+json",
    "User-Agent": "apex-app-builder",
  };

  try {
    // Resolve default branch if needed
    let ref = branch === "HEAD" ? undefined : branch;
    if (!ref) {
      const repoRes = await fetch(`https://api.github.com/repos/${owner}/${repo}`, { headers });
      if (!repoRes.ok) throw new Error(`Repository not found (${repoRes.status}).`);
      const repoJson = (await repoRes.json()) as { default_branch?: string };
      ref = repoJson.default_branch || "main";
    }

    const treeRes = await fetch(
      `https://api.github.com/repos/${owner}/${repo}/git/trees/${encodeURIComponent(ref)}?recursive=1`,
      { headers },
    );
    if (!treeRes.ok) throw new Error(`Could not read repository tree (${treeRes.status}).`);
    const treeJson = (await treeRes.json()) as { tree?: Array<{ path: string; type: string; size?: number; sha: string }> };
    const entries = treeJson.tree || [];

    const files: Array<{ path: string; content: string }> = [];
    const skipped: string[] = [];
    let totalBytes = 0;

    const importable = (p: string) => {
      const lower = p.toLowerCase();
      if (lower.includes("node_modules/") || lower.includes("/.git/")) return false;
      if (/\.(png|jpg|jpeg|gif|webp|ico|svg|woff|woff2|ttf|eot|mp4|mp3|zip|tar|gz|bin|exe|dll|so|dylib|pdf)$/i.test(lower)) return false;
      return true;
    };

    for (const entry of entries) {
      if (entry.type !== "blob") continue;
      if (!importable(entry.path)) {
        skipped.push(entry.path);
        continue;
      }
      if ((entry.size || 0) > MAX_FILE_BYTES) {
        skipped.push(entry.path);
        continue;
      }
      if (totalBytes + (entry.size || 0) > MAX_TOTAL_BYTES) {
        skipped.push(entry.path);
        continue;
      }

      const contentRes = await fetch(
        `https://api.github.com/repos/${owner}/${repo}/contents/${entry.path.split("/").map(encodeURIComponent).join("/")}?ref=${encodeURIComponent(ref)}`,
        { headers },
      );
      if (!contentRes.ok) {
        skipped.push(entry.path);
        continue;
      }
      const contentJson = (await contentRes.json()) as { content?: string; encoding?: string };
      if (contentJson.encoding !== "base64" || !contentJson.content) {
        skipped.push(entry.path);
        continue;
      }
      const content = Buffer.from(contentJson.content, "base64").toString("utf8");
      files.push({ path: entry.path, content });
      totalBytes += entry.size || 0;
    }

    const response = NextResponse.json({
      provider: "github",
      host: "github.com",
      owner,
      repo,
      branch: ref,
      cloneUrl: `https://github.com/${owner}/${repo}.git`,
      webUrl: `https://github.com/${owner}/${repo}`,
      commit: ref,
      files,
      skipped,
      credentialSource: "public",
    });
    attachSessionCookie(response, session);
    return response;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    const response = NextResponse.json({ error: message }, { status: 400 });
    attachSessionCookie(response, session);
    return response;
  }
}
