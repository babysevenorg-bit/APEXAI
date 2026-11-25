#!/usr/bin/env node
/**
 * Apex hardware scan for the Light / Max launcher.
 *
 * This is intentionally dependency-free and best-effort. It never reads keys,
 * prompts, or project files; it only reports local device capability signals.
 */

import { readFileSync, readdirSync } from "node:fs";
import { execFileSync } from "node:child_process";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";

const SAMPLING_MS = 300;

function toGb(bytes) {
  return Math.round((bytes / 1024 ** 3) * 10) / 10;
}

function readFirst(pathname) {
  try {
    return readFileSync(pathname, "utf8").trim();
  } catch {
    return null;
  }
}

function linuxStorage() {
  try {
    const devices = readdirSync("/sys/block").filter((name) =>
      /^(sd|hd|nvme|vd|mmcblk|xvd)/.test(name),
    );
    let ssd = 0;
    let hdd = 0;
    for (const device of devices) {
      const rotational = readFirst(path.join("/sys/block", device, "queue", "rotational"));
      if (rotational === "0") ssd += 1;
      if (rotational === "1") hdd += 1;
    }
    if (hdd > 0 && ssd === 0) return "hdd";
    if (ssd > 0) return "ssd";
    return "unknown";
  } catch {
    return "unknown";
  }
}

function windowsStorage() {
  try {
    const output = execFileSync(
      "powershell",
      ["-NoProfile", "-Command", "(Get-PhysicalDisk).MediaType -join ','"],
      { encoding: "utf8", timeout: 2500, stdio: ["ignore", "pipe", "ignore"] },
    );
    const value = output.toLowerCase();
    if (value.includes("hdd")) return "hdd";
    if (value.includes("ssd")) return "ssd";
    return "unknown";
  } catch {
    return "unknown";
  }
}

function macStorage() {
  try {
    const output = execFileSync("diskutil", ["info", "/"], {
      encoding: "utf8",
      timeout: 2500,
      stdio: ["ignore", "pipe", "ignore"],
    });
    return /solid state/i.test(output) ? "ssd" : /rotational|hard disk/i.test(output) ? "hdd" : "unknown";
  } catch {
    return "unknown";
  }
}

function storageType(platform) {
  if (platform === "linux") return linuxStorage();
  if (platform === "win32") return windowsStorage();
  if (platform === "darwin") return macStorage();
  return "unknown";
}

/**
 * Decide which Apex edition fits this machine. RAM and CPU are weighted more
 * heavily than disk type because a browser GUI is RAM-bound on low-end PCs.
 */
export function recommendMode(profile) {
  const reasons = [];
  let score = 0;

  const memory = profile.totalMemoryGb;
  const cores = profile.cpuCores;
  const storage = profile.storage;

  if (memory >= 16) {
    score += 3;
    reasons.push(`${memory} GB RAM supports Max comfortably.`);
  } else if (memory >= 8) {
    score += 2;
    reasons.push(`${memory} GB RAM can run Max for typical builds.`);
  } else {
    reasons.push(`${memory} GB RAM is below the 8 GB Max target.`);
  }

  if (cores >= 4) {
    score += 2;
    reasons.push(`${cores} CPU cores support the full workbench.`);
  } else {
    reasons.push(`${cores} CPU core(s) favor Light mode.`);
  }

  if (storage === "ssd") {
    score += 1;
    reasons.push("SSD storage keeps the full workbench responsive.");
  } else if (storage === "hdd") {
    score -= 2;
    reasons.push("HDD storage makes the full workbench feel slow; Light is safer.");
  } else {
    reasons.push("Storage type could not be detected; using conservative limits.");
  }

  if (profile.freeMemoryGb < 2) {
    score -= 1;
    reasons.push(`Only ${profile.freeMemoryGb} GB RAM is currently free.`);
  }

  const mode = score >= 5 && memory >= 8 ? "max" : "light";
  return {
    mode,
    score,
    reasons,
    headline: mode === "light" ? "Apex Light is recommended" : "Apex Max is available",
    summary:
      mode === "light"
        ? "Use the lightweight browser GUI. It keeps the Apex look without the heavy desktop stack."
        : "Your PC can run the full Apex workbench with WebContainer preview and tools.",
  };
}

export function scanSystem() {
  const totalMemoryGb = toGb(os.totalmem());
  const freeMemoryGb = toGb(os.freemem());
  const cpuCores = os.cpus().length || 1;
  const platform = os.platform();

  const profile = {
    platform,
    arch: os.arch(),
    release: os.release(),
    cpuCores,
    cpuModel: os.cpus()[0]?.model ?? "Unknown CPU",
    totalMemoryGb,
    freeMemoryGb,
    storage: storageType(platform),
    sampledAt: new Date().toISOString(),
  };

  return {
    ...profile,
    recommendation: recommendMode(profile),
    profiles: [
      {
        id: "light",
        label: "Apex Light",
        description: "Browser GUI, one Node process, no Electron/WebContainers. Target: 4 GB RAM, HDD or SSD.",
      },
      {
        id: "max",
        label: "Apex Max",
        description: "Full Apex workbench from vendor/bolt with WebContainer preview. Target: 8 GB+ RAM and SSD.",
      },
    ],
  };
}

export function resolveLaunchMode({ arg, env, scanned }) {
  const requested = String(arg || env || "").toLowerCase();
  if (requested === "light" || requested === "max") return { mode: requested, source: "requested" };
  return { mode: scanned.recommendation.mode, source: "auto" };
}

export const SYSTEM_SCAN_HINT = `Scan completes in about ${SAMPLING_MS}ms and reads no credentials.`;

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  console.log(JSON.stringify(scanSystem(), null, 2));
}
