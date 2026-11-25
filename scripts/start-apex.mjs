#!/usr/bin/env node

/**
 * Apex launcher with automatic hardware mode selection.
 *
 * Prints a best-effort device scan, recommends Apex Light or Apex Max, then
 * starts the selected edition. The existing `dev:all` and workbench design are
 * untouched; this is an additional entry point.
 */

import { spawn } from "node:child_process";
import { createInterface } from "node:readline/promises";
import { stdin, stdout } from "node:process";
import { scanSystem, resolveLaunchMode } from "../apps/lite/system-profile.mjs";

const args = new Set(process.argv.slice(2));

if (args.has("--help") || args.has("-h")) {
  console.log(`Apex launcher

Usage:
  pnpm start:apex                Scan this PC, recommend a mode, then launch
  pnpm start:apex --scan-only    Print the scan and recommendation only
  pnpm start:apex --light        Force Apex Light
  pnpm start:apex --max          Force Apex Max
  pnpm start:apex --yes          Accept the recommendation without asking

Environment:
  APEX_MODE=light|max            Same as --light / --max
`);
  process.exit(0);
}

const scanned = scanSystem();
const recommendation = scanned.recommendation;

console.log("Apex launcher — device scan");
console.log(`  System:        ${scanned.platform} ${scanned.arch} (${scanned.release})`);
console.log(`  CPU:           ${scanned.cpuModel}`);
console.log(`  CPU cores:     ${scanned.cpuCores}`);
console.log(`  Memory:        ${scanned.totalMemoryGb} GB total, ${scanned.freeMemoryGb} GB free`);
console.log(`  Storage:       ${scanned.storage}`);
console.log("");
console.log(`  ${recommendation.headline}`);
console.log(`  ${recommendation.summary}`);
for (const reason of recommendation.reasons) console.log(`    • ${reason}`);
console.log("");
for (const profile of scanned.profiles) {
  console.log(`  ${profile.id.padEnd(5)} ${profile.label}: ${profile.description}`);
}
console.log("");

if (args.has("--scan-only")) process.exit(0);

let requested = process.env.APEX_MODE ?? "";
if (args.has("--light")) requested = "light";
if (args.has("--max")) requested = "max";

let selected = resolveLaunchMode({ arg: requested, scanned });

if (selected.source === "auto" && stdin.isTTY && !args.has("--yes")) {
  const prompt = createInterface({ input: stdin, output: stdout });
  try {
    const answer = (await prompt.question(`Choose Apex mode [light/max] (Enter for ${selected.mode}): `))
      .trim()
      .toLowerCase();
    if (answer === "light" || answer === "max") {
      selected = { mode: answer, source: "requested" };
    }
  } finally {
    prompt.close();
  }
}

console.log(`Launching ${selected.mode === "light" ? "Apex Light" : "Apex Max"} (${selected.source}).`);

const command = process.platform === "win32" ? "pnpm.cmd" : "pnpm";
const childArgs = selected.mode === "light" ? ["lite"] : ["dev:all"];
const child = spawn(command, childArgs, {
  stdio: "inherit",
  shell: process.platform === "win32",
});

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => {
    if (!child.killed) child.kill(signal);
  });
}

child.on("error", (error) => {
  console.error(`Could not start Apex: ${error.message}`);
  process.exit(1);
});

child.on("exit", (code, signal) => {
  process.exit(code ?? (signal ? 1 : 0));
});
