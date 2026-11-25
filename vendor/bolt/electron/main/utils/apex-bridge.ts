/*
 * Apex local patch: manage the bundled Apex bridge process.
 *
 * The packaged desktop app carries a Next.js standalone build of Apex core and
 * starts it automatically on port 3001. API keys are supplied at runtime and
 * encrypted with Electron safeStorage before being written to disk. The key is
 * never returned to the renderer.
 */

import { spawn, type ChildProcess } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { app, BrowserWindow, ipcMain, safeStorage } from 'electron';
import { store } from './store';

const BRIDGE_PORT = Number(process.env.APEX_BRIDGE_PORT ?? 3001);
const HEALTH_URL = `http://127.0.0.1:${BRIDGE_PORT}/api/health`;
const DEFAULT_NVIDIA_BASE_URL = 'https://integrate.api.nvidia.com/v1';
const KEY_FIELD = 'apexBridgeEncryptedKey';
const SECRET_FIELD = 'apexBridgeEncryptedAppSecret';
const KEY_PROTOCOL = 'apex-bridge-key://';

type KeySource = 'environment' | 'stored' | 'none';

export interface ApexBridgeStatus {
  running: boolean;
  hasKey: boolean;
  keySource: KeySource;
  maskedKey?: string;
  port: number;
}

let bridgeProcess: ChildProcess | null = null;
let ipcRegistered = false;
let quitHookRegistered = false;
let promptOpen = false;

function maskKey(key: string): string {
  if (key.length <= 10) {
    return '••••';
  }

  return `${key.slice(0, 7)}••••${key.slice(-4)}`;
}

async function fetchWithTimeout(url: string, timeoutMs: number, init?: RequestInit): Promise<Response> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);

  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timeout);
  }
}

function encryptionAvailable(): boolean {
  try {
    return safeStorage.isEncryptionAvailable();
  } catch {
    return false;
  }
}

function readEncrypted(field: string): string | null {
  const raw = store.get(field);

  if (typeof raw !== 'string' || raw.length === 0 || !encryptionAvailable()) {
    return null;
  }

  try {
    return safeStorage.decryptString(Buffer.from(raw, 'base64'));
  } catch {
    return null;
  }
}

function writeEncrypted(field: string, value: string): boolean {
  if (!encryptionAvailable()) {
    return false;
  }

  store.set(field, safeStorage.encryptString(value).toString('base64'));
  return true;
}

function resolvedKey(): { key: string | null; source: KeySource } {
  const fromEnv = process.env.NVIDIA_API_KEY?.trim();

  if (fromEnv) {
    return { key: fromEnv, source: 'environment' };
  }

  const fromStore = readEncrypted(KEY_FIELD);

  if (fromStore) {
    return { key: fromStore, source: 'stored' };
  }

  return { key: null, source: 'none' };
}

function resolvedAppSecret(): string {
  const fromEnv = process.env.APP_KEY_SECRET?.trim();

  if (fromEnv) {
    return fromEnv;
  }

  const fromStore = readEncrypted(SECRET_FIELD);

  if (fromStore) {
    return fromStore;
  }

  const generated = randomBytes(32).toString('hex');
  writeEncrypted(SECRET_FIELD, generated);
  return generated;
}

async function bridgeHealthy(): Promise<boolean> {
  try {
    const response = await fetchWithTimeout(HEALTH_URL, 1500);
    return response.ok;
  } catch {
    return false;
  }
}

function resolveServerPath(): string {
  if (app.isPackaged) {
    return path.join(process.resourcesPath as string, 'bridge', 'apps', 'web', 'server.js');
  }

  const repoRoot = path.resolve(app.getAppPath(), '..', '..');
  return path.join(repoRoot, 'apps', 'web', '.next', 'standalone', 'apps', 'web', 'server.js');
}

async function setPromptError(window: BrowserWindow, message: string): Promise<void> {
  const script = `(() => {
    const element = document.getElementById('apex-key-error');
    if (element) {
      element.textContent = ${JSON.stringify(message)};
      element.style.display = 'block';
    }
  })()`;

  await window.webContents.executeJavaScript(script).catch(() => undefined);
}

async function verifyKey(key: string): Promise<boolean> {
  const baseUrl = (process.env.NVIDIA_BASE_URL ?? DEFAULT_NVIDIA_BASE_URL).replace(/\/+$/, '');

  try {
    const response = await fetchWithTimeout(`${baseUrl}/models`, 12000, {
      headers: { Authorization: `Bearer ${key}` }
    });

    return response.ok;
  } catch {
    return false;
  }
}

function promptForBridgeKey(): Promise<string | null> {
  if (promptOpen) {
    return Promise.resolve(null);
  }

  promptOpen = true;

  return new Promise((resolve) => {
    const window = new BrowserWindow({
      width: 580,
      height: 480,
      resizable: false,
      minimizable: false,
      maximizable: false,
      title: 'Connect Apex to NVIDIA',
      webPreferences: {
        nodeIntegration: false,
        contextIsolation: true,
        sandbox: true
      }
    });

    let settled = false;

    const finish = (key: string | null) => {
      if (settled) {
        return;
      }

      settled = true;
      promptOpen = false;
      resolve(key);
      window.close();
    };

    window.setMenuBarVisibility(false);
    window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));

    const storageNote = encryptionAvailable()
      ? 'Stored encrypted on this device with Electron safeStorage.'
      : 'OS encryption is unavailable, so this key will be kept for this session only.';

    const html = `<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <title>Connect Apex to NVIDIA</title>
  <style>
    :root { color-scheme: dark; font-family: Inter, system-ui, sans-serif; }
    body { margin: 0; background: #0d1117; color: #eef2f6; padding: 36px; }
    h1 { font-size: 24px; margin: 0 0 12px; }
    p { line-height: 1.55; color: #aab4c0; margin: 0 0 20px; }
    label { display: block; font-size: 13px; font-weight: 600; margin-bottom: 8px; }
    input { width: 100%; box-sizing: border-box; padding: 12px; border-radius: 8px; border: 1px solid #344050; background: #161b22; color: #fff; font-size: 14px; }
    #apex-key-error { display: none; color: #ff9b9b; font-size: 13px; margin-top: 10px; }
    .note { font-size: 12px; color: #8191a4; margin-top: 12px; }
    .actions { display: flex; gap: 10px; margin-top: 24px; }
    button { border: 0; border-radius: 8px; padding: 11px 18px; font-size: 14px; cursor: pointer; }
    .primary { background: #76b900; color: #08110a; font-weight: 700; }
    .secondary { background: #222a34; color: #dce3ea; }
  </style>
</head>
<body>
  <h1>Connect Apex to NVIDIA</h1>
  <p>Paste your free NVIDIA NIM API key to enable Apex on this device. Apex verifies it with NVIDIA, keeps it server-side, and never returns it to the browser.</p>
  <form id="apex-key-form">
    <label for="apex-key-input">NVIDIA API key</label>
    <input id="apex-key-input" type="password" autocomplete="off" spellcheck="false" placeholder="nvapi-..." required />
    <div id="apex-key-error"></div>
    <p class="note">${storageNote}</p>
    <div class="actions">
      <button class="primary" type="submit">Connect</button>
      <button class="secondary" id="apex-key-skip" type="button">Continue without key</button>
    </div>
  </form>
  <script>
    document.getElementById('apex-key-form').addEventListener('submit', function (event) {
      event.preventDefault();
      var key = document.getElementById('apex-key-input').value.trim();
      if (key) {
        window.location.href = '${KEY_PROTOCOL}submit?key=' + encodeURIComponent(key);
      }
    });
    document.getElementById('apex-key-skip').addEventListener('click', function () {
      window.location.href = '${KEY_PROTOCOL}skip';
    });
  </script>
</body>
</html>`;

    window.webContents.on('will-navigate', (event, url) => {
      if (!url.startsWith(KEY_PROTOCOL)) {
        return;
      }

      event.preventDefault();

      if (url.startsWith(`${KEY_PROTOCOL}skip`)) {
        finish(null);
        return;
      }

      void (async () => {
        const key = new URL(url).searchParams.get('key')?.trim() ?? '';

        if (!key.startsWith('nvapi-')) {
          await setPromptError(window, 'That does not look like an NVIDIA key. It should start with nvapi-.');
          return;
        }

        await setPromptError(window, 'Verifying with NVIDIA...');

        if (!(await verifyKey(key))) {
          await setPromptError(window, 'NVIDIA rejected that key. Check it and try again.');
          return;
        }

        finish(key);
      })();
    });

    window.on('closed', () => {
      if (!settled) {
        settled = true;
        promptOpen = false;
        resolve(null);
      }
    });

    void window.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);
  });
}

export function getBridgeStatus(): ApexBridgeStatus {
  const { key, source } = resolvedKey();

  return {
    running: bridgeProcess !== null && bridgeProcess.exitCode === null,
    hasKey: Boolean(key),
    keySource: source,
    maskedKey: key ? maskKey(key) : undefined,
    port: BRIDGE_PORT
  };
}

export async function stopApexBridge(): Promise<void> {
  if (!bridgeProcess) {
    return;
  }

  const child = bridgeProcess;
  bridgeProcess = null;

  if (child.exitCode !== null) {
    return;
  }

  child.kill();

  if (process.platform === 'win32' && child.pid) {
    spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true });
  }
}

function registerBridgeIpc(): void {
  if (ipcRegistered) {
    return;
  }

  ipcRegistered = true;

  ipcMain.handle('apex:bridge-status', () => getBridgeStatus());
  ipcMain.handle('apex:bridge-restart', async () => {
    await stopApexBridge();
    await startApexBridge();
    return getBridgeStatus();
  });
}

function registerQuitHook(): void {
  if (quitHookRegistered) {
    return;
  }

  quitHookRegistered = true;
  app.on('before-quit', () => {
    void stopApexBridge();
  });
}

export async function startApexBridge(): Promise<void> {
  registerBridgeIpc();
  registerQuitHook();

  if (await bridgeHealthy()) {
    console.log(`Apex bridge already healthy on ${HEALTH_URL}`);
    return;
  }

  let { key } = resolvedKey();

  if (!key) {
    key = await promptForBridgeKey();

    if (!key) {
      console.warn('Apex bridge started without a shared key. Add a key from the Apex dashboard.');
    } else if (!writeEncrypted(KEY_FIELD, key)) {
      console.warn('OS encryption unavailable; the Apex key will only be kept for this session.');
    }
  }

  const serverPath = resolveServerPath();

  if (!fs.existsSync(serverPath)) {
    console.error(`Apex bridge runtime not found at ${serverPath}. Run \`pnpm build:bridge\` first.`);
    return;
  }

  const serverCwd = path.resolve(path.dirname(serverPath), '../..');
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    NODE_ENV: 'production',
    PORT: String(BRIDGE_PORT),
    HOSTNAME: '127.0.0.1',
    NVIDIA_BASE_URL: process.env.NVIDIA_BASE_URL ?? DEFAULT_NVIDIA_BASE_URL,
    NVIDIA_CHAT_MODELS: process.env.NVIDIA_CHAT_MODELS ?? '',
    NVIDIA_API_KEY: key ?? '',
    APP_KEY_SECRET: resolvedAppSecret(),
    APEX_CREDENTIALS_FILE: path.join(app.getPath('userData'), 'credentials.json'),
    NEXT_PUBLIC_WORKBENCH_URL: process.env.NEXT_PUBLIC_WORKBENCH_URL ?? `http://localhost:5173`,
    APEX_BRIDGE_MANAGED: '1',
    ELECTRON_RUN_AS_NODE: '1'
  };

  bridgeProcess = spawn(process.execPath, [serverPath], {
    cwd: serverCwd,
    env,
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true
  });

  bridgeProcess.stdout?.on('data', (data: Buffer) => {
    console.log(`[Apex bridge] ${data.toString().trim()}`);
  });

  bridgeProcess.stderr?.on('data', (data: Buffer) => {
    console.error(`[Apex bridge] ${data.toString().trim()}`);
  });

  bridgeProcess.on('exit', (code, signal) => {
    console.log(`Apex bridge exited (code=${code ?? 'null'}, signal=${signal ?? 'none'})`);
  });

  for (let attempt = 0; attempt < 60; attempt += 1) {
    if (await bridgeHealthy()) {
      console.log(`Apex bridge ready on http://127.0.0.1:${BRIDGE_PORT}`);
      return;
    }

    if (bridgeProcess.exitCode !== null) {
      console.error('Apex bridge process exited before becoming healthy.');
      bridgeProcess = null;
      return;
    }

    await new Promise((resolve) => setTimeout(resolve, 500));
  }

  console.error(`Apex bridge did not become healthy on port ${BRIDGE_PORT}.`);
}
