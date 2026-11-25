/*
 * Apex local patch: report workbench status for the packaged desktop app.
 *
 * The packaged desktop window serves the React Router workbench directly through
 * the Electron protocol handler. Vite's preview server cannot render the server
 * build from inside app.asar, so no separate :5173 process is started in a
 * packaged install. `pnpm dev:all` remains the supported way to expose the
 * workbench on :5173 in development.
 */

import { app, ipcMain } from 'electron';

const WORKBENCH_PORT = Number(process.env.APEX_WORKBENCH_PORT ?? 5173);

export interface ApexWorkbenchStatus {
  running: boolean;
  managed: boolean;
  port: number;
}

let ipcRegistered = false;
let quitHookRegistered = false;

export function isWorkbenchServerManaged(): boolean {
  return false;
}

export function getWorkbenchStatus(): ApexWorkbenchStatus {
  return {
    running: false,
    managed: false,
    port: WORKBENCH_PORT
  };
}

export async function stopApexWorkbench(): Promise<void> {
  // The packaged app has no child workbench server to stop.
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

  if (app.isPackaged) {
    console.log('Packaged Apex serves the workbench inside the desktop window; no :5173 server needed.');
    return;
  }

  console.log('Skipping workbench server in development; run `pnpm dev:all` to expose :5173.');
}
