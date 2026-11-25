#!/usr/bin/env node

/**
 * Start both Apex local services with one command.
 *
 * - Apex core / OpenAI-compatible bridge: http://localhost:3001
 * - Full Apex workbench:                  http://localhost:5173
 *
 * Services that are already healthy are reused instead of being started twice.
 */

import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const SERVICES = [
  {
    name: 'Apex bridge',
    url: 'http://127.0.0.1:3001/api/health',
    label: 'http://localhost:3001',
    command: 'pnpm',
    args: ['--filter', '@apex/web', 'dev'],
    env: { PORT: '3001', NODE_ENV: 'development' }
  },
  {
    name: 'Apex workbench',
    url: 'http://127.0.0.1:5173/',
    label: 'http://localhost:5173',
    command: 'pnpm',
    args: ['--dir', 'vendor/bolt', 'dev'],
    env: { NODE_ENV: 'development' }
  }
];

const children = [];
let shuttingDown = false;

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function isHealthy(url, timeoutMs = 1500) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(url, { signal: controller.signal });
    return response.ok;
  } catch {
    return false;
  } finally {
    clearTimeout(timeout);
  }
}

function pipeLogs(child, name) {
  child.stdout?.on('data', (data) => {
    process.stdout.write(`[${name}] ${data.toString()}`);
  });
  child.stderr?.on('data', (data) => {
    process.stderr.write(`[${name}] ${data.toString()}`);
  });
}

function terminateChild(child) {
  if (!child || child.exitCode !== null) {
    return;
  }

  child.kill('SIGTERM');

  if (process.platform === 'win32' && child.pid) {
    spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' });
  }

  setTimeout(() => {
    if (child.exitCode === null) {
      child.kill('SIGKILL');
    }
  }, 2000).unref();
}

function cleanup(exitCode = 0) {
  if (shuttingDown) {
    return;
  }

  shuttingDown = true;
  console.log('\n🛑 Stopping Apex local services...');

  for (const child of children) {
    terminateChild(child);
  }

  setTimeout(() => process.exit(exitCode), 300).unref();
}

process.on('SIGINT', () => cleanup(0));
process.on('SIGTERM', () => cleanup(0));

async function startService(service) {
  if (await isHealthy(service.url)) {
    console.log(`✅ ${service.name} already running at ${service.label}`);
    return;
  }

  console.log(`🚀 Starting ${service.name}...`);

  const child = spawn(service.command, service.args, {
    cwd: root,
    env: { ...process.env, ...service.env },
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true
  });

  children.push(child);
  pipeLogs(child, service.name);

  child.on('exit', (code, signal) => {
    if (shuttingDown) {
      return;
    }

    console.error(`❌ ${service.name} exited unexpectedly (code=${code ?? 'null'}, signal=${signal ?? 'none'})`);
    cleanup(1);
  });

  for (let attempt = 0; attempt < 120; attempt += 1) {
    if (await isHealthy(service.url)) {
      console.log(`✅ ${service.name} ready at ${service.label}`);
      return;
    }

    if (child.exitCode !== null) {
      throw new Error(`${service.name} exited before becoming healthy`);
    }

    await delay(1000);
  }

  throw new Error(`Timed out waiting for ${service.name} at ${service.label}`);
}

async function main() {
  console.log('Apex local services\n');

  for (const service of SERVICES) {
    await startService(service);
  }

  console.log('\nApex is ready:');
  console.log(`  Bridge:    ${SERVICES[0].label}`);
  console.log(`  Workbench: ${SERVICES[1].label}`);
  console.log('\nPress Ctrl+C to stop services started by this command.');

  // Keep the supervisor alive while the child servers run.
  await new Promise(() => {});
}

main().catch((error) => {
  console.error(`❌ ${error instanceof Error ? error.message : String(error)}`);
  cleanup(1);
});
