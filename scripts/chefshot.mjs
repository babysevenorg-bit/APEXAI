#!/usr/bin/env node
/**
 * Apex Chefshot — a small CLI for driving and inspecting Apex builds.
 *
 * Pattern inspired by chef's chefshot (Apache-2.0). Rewritten locally:
 * no Convex login, no browser automation, no hosted control plane. It talks
 * to the Apex bridge at localhost:3001 and the local eval harness.
 *
 * Usage:
 *   node scripts/chefshot.mjs status
 *   node scripts/chefshot.mjs generate "Build a simple website" [--out file.json] [--model id]
 *   node scripts/chefshot.mjs eval <project-dir-or-json> [task-id]
 *   node scripts/chefshot.mjs files <project-id>
 */
import { spawnSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { resolve } from "node:path";

const BRIDGE_URL = process.env.APEX_BRIDGE_URL ?? "http://127.0.0.1:3001";

function usage() {
  console.log(`Apex Chefshot

Usage:
  node scripts/chefshot.mjs status
  node scripts/chefshot.mjs generate <prompt> [--out file.json] [--model model-id]
  node scripts/chefshot.mjs eval <project-dir-or-json> [task-id]
  node scripts/chefshot.mjs files <project-id>
`);
}

async function status() {
  const response = await fetch(`${BRIDGE_URL}/api/health`);
  const body = await response.json();
  const active = await (await fetch(`${BRIDGE_URL}/api/nvidia/v1/active`)).json();
  console.log(JSON.stringify({
    bridge: response.ok ? "ok" : "unavailable",
    health: body,
    activeModel: active
  }, null, 2));
  process.exitCode = response.ok ? 0 : 1;
}

async function generate(args) {
  const prompt = args[0];
  if (!prompt) throw new Error("generate requires a prompt.");

  let out = "chefshot-messages.json";
  let model;

  for (let index = 1; index < args.length; index++) {
    if (args[index] === "--out") out = args[++index];
    else if (args[index] === "--model") model = args[++index];
    else throw new Error(`Unknown generate option: ${args[index]}`);
  }

  const active = await (await fetch(`${BRIDGE_URL}/api/nvidia/v1/active`)).json();
  const selectedModel = model ?? active.model ?? "poolside/laguna-xs-2.1";

  const response = await fetch(`${BRIDGE_URL}/api/nvidia/v1/chat/completions`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model: selectedModel,
      stream: false,
      messages: [
        {
          role: "system",
          content: "You are Apex, an AI app builder. Reply with a concise implementation plan in JSON: { \"files\": [{ \"path\": \"...\", \"content\": \"...\" }] }."
        },
        { role: "user", content: prompt }
      ]
    })
  });

  const body = await response.json();
  if (!response.ok) throw new Error(body.error ?? `Bridge returned ${response.status}.`);

  const content = body.choices?.[0]?.message?.content ?? "";
  const captured = {
    tool: "chefshot",
    version: 1,
    prompt,
    model: body.model ?? selectedModel,
    createdAt: new Date().toISOString(),
    content,
    usage: body.usage ?? null
  };

  writeFileSync(resolve(out), `${JSON.stringify(captured, null, 2)}\n`);
  console.log(JSON.stringify({ saved: resolve(out), model: captured.model, chars: content.length }, null, 2));
}

async function files(args) {
  const projectId = args[0];
  if (!projectId) throw new Error("files requires a project id.");

  const response = await fetch(
    `${BRIDGE_URL}/api/hybrid?projectId=${encodeURIComponent(projectId)}`
  );
  const body = await response.text();
  if (!response.ok) throw new Error(`Bridge returned ${response.status}: ${body.slice(0, 300)}`);
  console.log(body);
}

function evalCommand(args) {
  const result = spawnSync(process.execPath, [resolve(import.meta.dirname, "../evals/run.mjs"), ...args], {
    stdio: "inherit"
  });
  process.exitCode = result.status ?? 1;
}

async function main() {
  const [command, ...args] = process.argv.slice(2);
  if (!command || command === "--help" || command === "-h") {
    usage();
    return;
  }

  switch (command) {
    case "status":
      await status();
      break;
    case "generate":
      await generate(args);
      break;
    case "eval":
      evalCommand(args);
      break;
    case "files":
      await files(args);
      break;
    default:
      throw new Error(`Unknown command: ${command}`);
  }
}

try {
  await main();
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
}
