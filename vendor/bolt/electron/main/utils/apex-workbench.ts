/*
 * Apex local patch: manage the bundled Apex workbench preview server.
 *
 * The packaged desktop app renders the workbench through Electron's request
 * handler, but it also starts a real Vite preview server on :5173. That keeps
 * the bridge (:3001) and workbench (:5173) available to external browsers and
 * makes desktop startup consistent with `pnpm dev:all` and the Docker image.
 *
 * No provider keys are passed to this process; the workbench build contains
 * only the placeholder bridge token configured at build time.
 */

import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { app, ipcMain } from 'electron';

const WORKBENCH_PORT = Number(process.env.APEX_WORKBENCH_PORT ?? 5173);
const HEALTH_URL = `http://127.0.0.1:${WORKBENCH_PORT}/`;

export interface ApexWorkbenchStatus {
  running: boolean;
  managed: boolean;
  port: number;
}

let workbenchProcess: ChildProcess | null = null;
let ipcRegistered = false;
let quitHookRegistered = false;

async function fetchWithTimeout(url: string, timeoutMs: number): Promise<Response> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);

  try {
    return await fetch(url, { signal: controller.signal });
  } finally {
    clearTimeout(timeout);
  }
}

async function workbenchHealthy(): Promise<boolean> {
  try {
    const response = await fetchWithTimeout(HEALTH_URL, 1500);
    return response.ok;
  } catch {
    return false;
  }
}

export function isWorkbenchServerManaged(): boolean {
  return workbenchProcess !== null && workbenchProcess.exitCode === null;
}

export function getWorkbenchStatus(): ApexWorkbenchStatus {
  return {
    running: isWorkbenchServerManaged(),
    managed: isWorkbenchServerManaged(),
    port: WORKBENCH_PORT
  };
}

export async function stopApexWorkbench(): Promise<void> {
  if (!workbenchProcess) {
    return;
  }

  const child = workbenchProcess;
  workbenchProcess = null;

  if (child.exitCode !== null) {
    return;
  }

  child.kill();

  if (process.platform === 'win32' && child.pid) {
    spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' });
  }
}

function registerIpc(): void {
  if (ipcRegistered) {
    return;
  }

  ipcRegistered = true;

  ipcMain.handle('apex:workbench-status', () => getWorkbenchStatus());
  ipcMain.handle('apex:workbench-restart', async () => {
    await stopApexWorkbench();
    await startApexWorkbench();
    return getWorkbenchStatus();
  });
}

function registerQuitHook(): void {
  if (quitHookRegistered) {
    return;
  }

  quitHookRegistered = true;
  app.on('before-quit', () => {
    void stopApexWorkbench();
  });
}

export async function startApexWorkbench(): Promise<void> {
  registerIpc();
  registerQuitHook();

  if (!app.isPackaged) {
    console.log('Skipping managed workbench server in development; pnpm dev:all starts it.');
    return;
  }

  if (process.env.APEX_DISABLE_WORKBENCH_SERVER === '1') {
    console.log('Managed workbench server disabled by APEX_DISABLE_WORKBENCH_SERVER.');
    return;
  }

  if (await workbenchHealthy()) {
    console.log(`Apex workbench already healthy at ${HEALTH_URL}`);
    return;
  }

  const appPath = app.getAppPath();
  const viteEntry = path.join(appPath, 'node_modules', 'vite', 'bin', 'vite.js');
  const buildAssets = path.join(appPath, 'build', 'client', 'assets');

  if (!fs.existsSync(viteEntry) || !fs.existsSync(buildAssets)) {
    console.error('Apex workbench runtime not found. Run `pnpm build:bridge` before packaging.');
    return;
  }

  workbenchProcess = spawn(
    process.execPath,
    [viteEntry, 'preview', '--host', '127.0.0.1', '--port', String(WORKBENCH_PORT), '--strictPort'],
    {
      cwd: appPath,
      env: {
        ...process.env,
        NODE_ENV: 'production',
        ELECTRON_RUN_AS_NODE: '1'
      },
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true
    }
  );

  workbenchProcess.stdout?.on('data', (data: Buffer) => {
    console.log(`[Apex workbench] ${data.toString().trim()}`);
  });

  workbenchProcess.stderr?.on('data', (data: Buffer) => {
    console.error(`[Apex workbench] ${data.toString().trim()}`);
  });

  workbenchProcess.on('exit', (code, signal) => {
    console.log(`Apex workbench server exited (code=${code ?? 'null'}, signal=${signal ?? 'none'})`);
  });

  for (let attempt = 0; attempt < 120; attempt += 1) {
    if (await workbenchHealthy()) {
      console.log(`Apex workbench ready at http://127.0.0.1:${WORKBENCH_PORT}`);
      return;
    }

    if (workbenchProcess.exitCode !== null) {
      console.error('Apex workbench process exited before becoming healthy.');
      workbenchProcess = null;
      return;
    }

    await new Promise((resolve) => setTimeout(resolve, 500));
  }

  console.error(`Apex workbench did not become healthy on port ${WORKBENCH_PORT}.`);
}
