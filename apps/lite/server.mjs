#!/usr/bin/env node
/**
 * Apex Light GUI server.
 *
 * One Node process, no Next.js, no React, no Electron, no WebContainers.
 * It reuses the same Apex packages and encrypted credential vault as the
 * full app, then serves a small Apex-branded bolt-style browser UI.
 */

import { createReadStream, existsSync, readFileSync, statSync } from "node:fs";
import { createServer } from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { scanSystem } from "./system-profile.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const publicDir = path.join(here, "public");

/** Load the existing apps/web/.env.local without printing any values. */
function loadLocalEnv() {
  const envFile = path.join(here, "..", "web", ".env.local");
  if (!existsSync(envFile)) return;
  for (const line of readFileSync(envFile, "utf8").split(/\r?\n/)) {
    const match = line.match(/^([A-Z0-9_]+)\s*=\s*(.*)$/);
    if (!match || process.env[match[1]] !== undefined) continue;
    let value = match[2].trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    process.env[match[1]] = value;
  }
}

loadLocalEnv();
const sessionId = "apex-lite";
const host = process.env.APEX_LITE_HOST ?? "127.0.0.1";
const port = Number(process.env.APEX_LITE_PORT ?? 4173);

const models = await import("../../packages/models/src/index.ts");
const sandbox = await import("../../packages/sandbox/src/index.ts");
const orchestrator = await import("../../packages/orchestrator/src/index.ts");
const hybrid = await import("../../packages/hybrid/src/index.ts");
const providerConfig = await import("../web/lib/provider-config.ts");
const serverConfig = await import("../web/lib/server-config.ts");

const {
  BuildEngine,
  hybridController,
} = orchestrator;
const {
  createProviderClient,
  discoverModels,
  inferProfile,
  isProviderId,
  ModelRouter,
  PROVIDER_DEFINITIONS,
} = models;
const {
  activeProviderView,
  providerStatuses,
  redactSecret,
  resolveActiveRuntime,
  resolveProviderCredential,
  setProviderCredential,
  activeProviderStore,
} = providerConfig;
const { resolveCredentials, verifiedChatModelIds } = serverConfig;
const { isApexAgentMode, summarizeContext } = hybrid;

function sendJson(response, status, body, extraHeaders = {}) {
  const payload = JSON.stringify(body);
  response.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": Buffer.byteLength(payload),
    "Cache-Control": "no-store",
    ...extraHeaders,
  });
  response.end(payload);
}

function readJson(request) {
  return new Promise((resolve, reject) => {
    let body = "";
    request.on("data", (chunk) => {
      body += chunk;
      if (body.length > 1_000_000) {
        reject(new Error("Request body is too large."));
        request.destroy();
      }
    });
    request.on("end", () => {
      try {
        resolve(body ? JSON.parse(body) : {});
      } catch {
        reject(new Error("Invalid JSON body."));
      }
    });
    request.on("error", reject);
  });
}

function safeError(error, secrets = []) {
  const message = error instanceof Error ? error.message : String(error);
  return redactSecret(message, secrets.filter(Boolean));
}

function activeRuntimeOrShared() {
  const active = resolveActiveRuntime();
  if (active.status === "ready") {
    return {
      apiKey: active.apiKey,
      baseUrl: active.baseUrl,
      source: active.source,
      provider: active.provider,
      model: active.model,
    };
  }

  const shared = resolveCredentials(sessionId);
  if (shared) {
    return {
      apiKey: shared.apiKey,
      baseUrl: shared.baseUrl,
      source: shared.source,
      provider: "nvidia",
      model: null,
      roleModelIds: shared.roleModelIds,
    };
  }

  return null;
}

async function providerModels(provider) {
  const credential = resolveProviderCredential(provider);
  if (!credential) return { error: "Save a key for this provider first.", status: 401 };
  try {
    const client = createProviderClient(provider, {
      apiKey: credential.apiKey,
      baseUrl: credential.baseUrl,
      timeoutMs: 20_000,
    });
    const models = await client.listModels();
    return { models: models.map((model) => ({ id: model.id, name: model.name ?? model.id })) };
  } catch (error) {
    return { error: safeError(error, [credential.apiKey]), status: 502 };
  }
}

function serveStatic(response, pathname) {
  const requested = pathname === "/" ? "index.html" : pathname.slice(1);
  const target = path.resolve(publicDir, requested);
  if (!target.startsWith(publicDir) || !existsSync(target) || !statSync(target).isFile()) {
    sendJson(response, 404, { error: "Not found." });
    return;
  }

  const type = target.endsWith(".html")
    ? "text/html; charset=utf-8"
    : target.endsWith(".css")
      ? "text/css; charset=utf-8"
      : target.endsWith(".js")
        ? "text/javascript; charset=utf-8"
        : "application/octet-stream";
  response.writeHead(200, { "Content-Type": type, "Cache-Control": "no-cache" });
  createReadStream(target).pipe(response);
}

async function handleApi(request, response, url) {
  const pathname = url.pathname;

  if (pathname === "/api/health" && request.method === "GET") {
    return sendJson(response, 200, {
      ok: true,
      service: "apex-light",
      mode: "light",
      runtime: "node:http",
    });
  }

  if (pathname === "/api/system" && request.method === "GET") {
    return sendJson(response, 200, scanSystem());
  }

  if (pathname === "/api/providers" && request.method === "GET") {
    return sendJson(response, 200, {
      providers: providerStatuses(),
      active: activeProviderView(),
      system: scanSystem(),
    });
  }

  if (pathname === "/api/providers/keys" && request.method === "POST") {
    const body = await readJson(request);
    if (!isProviderId(body.provider)) {
      return sendJson(response, 400, { error: "Choose NVIDIA or OpenRouter." });
    }
    const apiKey = typeof body.apiKey === "string" ? body.apiKey.trim() : "";
    if (!apiKey) return sendJson(response, 400, { error: "API key is required." });
    const baseUrl =
      typeof body.baseUrl === "string" && body.baseUrl.trim()
        ? body.baseUrl.trim()
        : PROVIDER_DEFINITIONS[body.provider].defaultBaseUrl;
    const saved = setProviderCredential(body.provider, { apiKey, baseUrl });
    return sendJson(response, 200, { credential: saved });
  }

  if (pathname === "/api/providers/active" && request.method === "GET") {
    return sendJson(response, 200, { active: activeProviderView() });
  }

  if (pathname === "/api/providers/active" && request.method === "POST") {
    const body = await readJson(request);
    if (!isProviderId(body.provider)) {
      return sendJson(response, 400, { error: "Choose NVIDIA or OpenRouter." });
    }
    const model = typeof body.model === "string" ? body.model.trim() : "";
    if (!model) return sendJson(response, 400, { error: "Choose a model to activate." });
    const credential = resolveProviderCredential(body.provider);
    if (!credential) return sendJson(response, 401, { error: "Save a provider key first." });

    try {
      const client = createProviderClient(body.provider, {
        apiKey: credential.apiKey,
        baseUrl: credential.baseUrl,
        timeoutMs: 20_000,
      });
      const catalog = await client.listModels();
      if (!catalog.some((candidate) => candidate.id === model)) {
        return sendJson(response, 400, { error: `${model} is not in this provider's catalog.` });
      }
    } catch (error) {
      return sendJson(response, 502, { error: safeError(error, [credential.apiKey]) });
    }

    const active = activeProviderStore.set({
      provider: body.provider,
      model,
      tested: true,
      credentialSource: credential.source === "apex" ? "apex" : undefined,
      updatedAt: new Date().toISOString(),
    });
    return sendJson(response, 200, { active });
  }

  if (pathname === "/api/models" && request.method === "GET") {
    const requested = url.searchParams.get("provider");
    const active = activeProviderView();
    const provider = isProviderId(requested)
      ? requested
      : active?.provider ?? "nvidia";
    const result = await providerModels(provider);
    return sendJson(response, result.error ? result.status : 200, result);
  }

  if (pathname === "/api/build" && request.method === "POST") {
    const body = await readJson(request);
    const prompt = typeof body.prompt === "string" ? body.prompt.trim() : "";
    if (!prompt) return sendJson(response, 400, { error: "Prompt is required." });

    const runtime = activeRuntimeOrShared();
    if (!runtime) {
      return sendJson(response, 401, { error: "No Apex model is available. Add a key in Settings." });
    }

    try {
      const client = createProviderClient(runtime.provider, {
        apiKey: runtime.apiKey,
        baseUrl: runtime.baseUrl,
      });
      const profiles =
        runtime.provider === "nvidia"
          ? await discoverModels(
              { apiKey: runtime.apiKey, baseUrl: runtime.baseUrl },
              runtime.source === "apex" ? { verifiedChatModelIds } : {},
            )
          : (await client.listModels()).map(inferProfile);
      const preferences = { ...(runtime.roleModelIds ?? {}) };
      if (runtime.model) {
        for (const role of ["classifier", "planner", "coder", "repair", "summarizer", "vision"]) {
          preferences[role] = runtime.model;
        }
      }
      if (body.preferredModels && typeof body.preferredModels === "object") {
        for (const [role, model] of Object.entries(body.preferredModels)) {
          if (typeof model === "string" && model.trim() && role in preferences) {
            preferences[role] = model.trim();
          }
        }
      }
      const router = new ModelRouter(profiles, preferences);
      const engine = new BuildEngine({
        client,
        router,
        sandbox: createSandboxProvider(),
      });
      const result = await engine.build({
        prompt,
        sessionId,
        preferredModels: preferences,
      });
      hybridController.register(sessionId, result.files, "apex-light-build");
      return sendJson(response, 200, result);
    } catch (error) {
      return sendJson(response, 500, {
        error: safeError(error, [runtime.apiKey]),
        details: typeof error?.lastContent === "string" ? error.lastContent.slice(0, 2000) : undefined,
      });
    }
  }

  if (pathname === "/api/hybrid" && request.method === "GET") {
    const mode = hybridController.getMode(sessionId);
    return sendJson(response, 200, {
      projectId: sessionId,
      snapshots: hybridController.listSnapshots(sessionId),
      tools: hybridController.describeToolsForMode(mode),
      mode,
      capabilities: hybridController.describeCapabilities(sessionId),
    });
  }

  if (pathname === "/api/hybrid" && request.method === "POST") {
    const body = await readJson(request);
    const requestedMode = body.mode;
    if (requestedMode !== undefined && !isApexAgentMode(requestedMode)) {
      return sendJson(response, 400, { error: "Unknown agent mode." });
    }
    const mode = isApexAgentMode(requestedMode) ? requestedMode : hybridController.getMode(sessionId);

    if (body.action === "mode") {
      if (!isApexAgentMode(requestedMode)) {
        return sendJson(response, 400, { error: "mode is required." });
      }
      const active = hybridController.setMode(requestedMode, sessionId);
      return sendJson(response, 200, {
        mode: active,
        capabilities: hybridController.describeCapabilities(sessionId),
      });
    }

    if (body.action === "prepare") {
      if (typeof body.prompt !== "string" || !body.prompt.trim()) {
        return sendJson(response, 400, { error: "prompt is required." });
      }
      return sendJson(response, 200, hybridController.preparePrompt(body.prompt, mode, sessionId));
    }

    if (body.action === "summary") {
      if (!Array.isArray(body.messages)) {
        return sendJson(response, 400, { error: "messages must be an array." });
      }
      const messages = body.messages.filter(
        (message) =>
          message &&
          typeof message === "object" &&
          typeof message.role === "string" &&
          typeof message.content === "string",
      );
      return sendJson(response, 200, { summary: summarizeContext(messages) });
    }

    if (body.action === "restore") {
      if (typeof body.snapshotId !== "string" || !body.snapshotId) {
        return sendJson(response, 400, { error: "snapshotId is required." });
      }
      const files = hybridController.restoreSnapshot(sessionId, body.snapshotId);
      if (!files) return sendJson(response, 404, { error: "Snapshot was not found." });
      return sendJson(response, 200, {
        name: "restore_snapshot",
        output: `Restored snapshot ${body.snapshotId.slice(0, 8)}.`,
        files,
      });
    }

    if (typeof body.toolCall !== "string" || !body.toolCall.trim()) {
      return sendJson(response, 400, { error: "toolCall must be a <tool> string." });
    }

    try {
      const result = await hybridController.runToolCall(sessionId, body.toolCall, { mode });
      return sendJson(response, 200, result);
    } catch (error) {
      return sendJson(response, 400, { error: safeError(error) });
    }
  }

  return sendJson(response, 404, { error: "Not found." });
}

const server = createServer(async (request, response) => {
  try {
    const url = new URL(request.url ?? "/", `http://${host}:${port}`);
    if (url.pathname.startsWith("/api/")) {
      await handleApi(request, response, url);
      return;
    }
    serveStatic(response, url.pathname);
  } catch (error) {
    sendJson(response, 500, { error: safeError(error) });
  }
});

server.listen(port, host, () => {
  const scan = scanSystem();
  console.log("Apex Light GUI");
  console.log(`  URL:        http://${host}:${port}`);
  console.log(`  Mode:       Light (recommended: ${scan.recommendation.mode})`);
  console.log(`  Runtime:    node:http + Apex packages`);
  console.log(`  Hardware:   ${scan.cpuCores} cores, ${scan.totalMemoryGb} GB RAM, ${scan.storage} storage`);
});
