/// <reference types="vite/client" />
import path from 'node:path';
import electron, { app, BrowserWindow, ipcMain, protocol, session } from 'electron';
import log from 'electron-log';
import { createRequestHandler } from 'react-router';
import { BoltRouterContext, type BoltCloudflare } from '../../app/lib/cloudflare-context';
import * as pkg from '../../package.json';
import { setupMenu } from './ui/menu';
import { destroyTray, setupTray } from './ui/tray';
import { createWindow } from './ui/window';
import { ensureDefaultApexModel, handleApexApi, stopExpoDeviceSession } from './utils/apex-local';
import { startApexWorkbench } from './utils/apex-workbench';
import { setupAutoUpdater } from './utils/auto-update';
import { isDev, DEFAULT_PORT } from './utils/constants';
import { initCookies, storeCookies } from './utils/cookie';
import { reloadOnChange } from './utils/reload';
import { loadServerBuild, serveAsset } from './utils/serve';
import { initViteServer, viteServer } from './utils/vite-server';

Object.assign(console, log.functions);

let isQuitting = false;

function restoreApexWindow(): void {
  const [existingWindow] = BrowserWindow.getAllWindows();

  if (!existingWindow) {
    return;
  }

  if (existingWindow.isMinimized()) {
    existingWindow.restore();
  }

  existingWindow.show();
  existingWindow.focus();
}

console.debug('main: import.meta.env:', import.meta.env);
console.log('main: isDev:', isDev);
console.log('NODE_ENV:', global.process.env.NODE_ENV);
console.log('isPackaged:', app.isPackaged);

// Log unhandled errors
process.on('uncaughtException', async (error) => {
  console.log('Uncaught Exception:', error);
});

process.on('unhandledRejection', async (error) => {
  console.log('Unhandled Rejection:', error);
});

(() => {
  const root = global.process.env.APP_PATH_ROOT ?? import.meta.env.VITE_APP_PATH_ROOT;

  if (root === undefined) {
    console.log('no given APP_PATH_ROOT or VITE_APP_PATH_ROOT. default path is used.');
    return;
  }

  if (!path.isAbsolute(root)) {
    console.log('APP_PATH_ROOT must be absolute path.');
    global.process.exit(1);
  }

  console.log(`APP_PATH_ROOT: ${root}`);

  const subdirName = pkg.name;

  for (const [key, val] of [
    ['appData', ''],
    ['userData', subdirName],
    ['sessionData', subdirName],
  ] as const) {
    app.setPath(key, path.join(root, val));
  }

  app.setAppLogsPath(path.join(root, subdirName, 'Logs'));
})();

console.log('appPath:', app.getAppPath());

const keys: Parameters<typeof app.getPath>[number][] = ['home', 'appData', 'userData', 'sessionData', 'logs', 'temp'];
keys.forEach((key) => console.log(`${key}:`, app.getPath(key)));
console.log('start whenReady');

/*
 * One Apex process owns the local API and the window. A second launch focuses
 * the existing window instead of racing for the same origin and key stores.
 */
const gotApexLock = app.requestSingleInstanceLock();

if (!gotApexLock) {
  console.log('Another Apex instance is already running. Exiting this launch.');
  app.quit();
  process.exit(0);
}

app.on('second-instance', () => {
  restoreApexWindow();
});

declare global {
  // eslint-disable-next-line @typescript-eslint/naming-convention
  var __electron__: typeof electron;
}

(async () => {
  await app.whenReady();
  console.log('App is ready');

  // The packaged app serves Apex APIs from main, so no bridge child is needed.
  ensureDefaultApexModel();

  /*
   * The React Router server build runs inside Electron main and calls the Apex
   * adapter with `fetch`. There is no real :5173 listener, so resolve those
   * local API calls in-process instead of letting Node try a closed socket.
   */
  const nativeFetch = globalThis.fetch.bind(globalThis);
  const apexApiOrigins = ['http://localhost:5173', 'http://127.0.0.1:5173'];

  globalThis.fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const requestUrl = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    const isApexApi = apexApiOrigins.some((origin) => requestUrl.startsWith(`${origin}/apex-api/`));

    if (isApexApi) {
      const request = input instanceof Request ? new Request(input, init) : new Request(requestUrl, init);
      const response = await handleApexApi(request);

      if (response) {
        return response;
      }
    }

    return nativeFetch(input as RequestInfo, init);
  };

  // The workbench itself is served inside the desktop window in packaged builds.
  await startApexWorkbench();

  // Load any existing cookies from ElectronStore, set as cookie
  await initCookies();

  const serverBuild = await loadServerBuild();

  protocol.handle('http', async (req) => {
    console.log('Handling request for:', req.url);

    const apexResponse = await handleApexApi(req);

    if (apexResponse) {
      return apexResponse;
    }

    if (isDev) {
      console.log('Dev mode: forwarding to vite server');
      return await fetch(req);
    }

    req.headers.append('Referer', req.referrer);

    try {
      const url = new URL(req.url);

      // Forward requests to specific local server ports
      if (url.port !== `${DEFAULT_PORT}`) {
        console.log('Forwarding request to local server:', req.url);
        return await fetch(req);
      }

      // Always try to serve asset first
      const assetPath = path.join(app.getAppPath(), 'build', 'client');
      const res = await serveAsset(req, assetPath);

      if (res) {
        console.log('Served asset:', req.url);
        return res;
      }

      // Forward all cookies to remix server
      const cookies = await session.defaultSession.cookies.get({});

      if (cookies.length > 0) {
        req.headers.set('Cookie', cookies.map((c) => `${c.name}=${c.value}`).join('; '));

        // Store all cookies
        await storeCookies(cookies);
      }

      // Create request handler with the server build
      const handler = createRequestHandler(serverBuild);
      console.log('Handling request with server build:', req.url);

      /*
       * Electron has no Workers bindings, but routes read `context.cloudflare.env`
       * unconditionally, so hand them an empty environment rather than undefined.
       */
      const result = await handler(req, new BoltRouterContext({} as BoltCloudflare, '127.0.0.1'));

      return result;
    } catch (err) {
      console.log('Error handling request:', {
        url: req.url,
        error:
          err instanceof Error
            ? {
                message: err.message,
                stack: err.stack,
                cause: err.cause,
              }
            : err,
      });

      const error = err instanceof Error ? err : new Error(String(err));

      return new Response(`Error handling request to ${req.url}: ${error.stack ?? error.message}`, {
        status: 500,
        headers: { 'content-type': 'text/plain' },
      });
    }
  });

  const rendererURL = await (isDev
    ? (async () => {
        await initViteServer();

        if (!viteServer) {
          throw new Error('Vite server is not initialized');
        }

        const listen = await viteServer.listen();
        global.__electron__ = electron;
        viteServer.printUrls();

        return `http://localhost:${listen.config.server.port}`;
      })()
    : `http://localhost:${DEFAULT_PORT}`);

  console.log('Using renderer URL:', rendererURL);

  const win = await createWindow(rendererURL);

  /*
   * Closing the window hides Apex instead of destroying the renderer. The
   * WebContainer processes and Apex Shell Watch keep running while the PC is
   * awake; the tray or a second launch restores the same window.
   */
  win.on('close', (event) => {
    if (!isQuitting) {
      event.preventDefault();
      win.hide();
    }
  });

  setupTray(
    () => BrowserWindow.getAllWindows()[0] ?? win,
    () => {
      isQuitting = true;
      app.quit();
    },
  );

  app.on('activate', () => {
    const [existingWindow] = BrowserWindow.getAllWindows();

    if (existingWindow) {
      restoreApexWindow();
    } else {
      void createWindow(rendererURL);
    }
  });

  console.log('end whenReady');

  return win;
})()
  .then((win) => {
    // IPC samples : send and recieve.
    let count = 0;
    setInterval(() => win.webContents.send('ping', `hello from main! ${count++}`), 60 * 1000);
    ipcMain.handle('ipcTest', (event, ...args) => console.log('ipc: renderer -> main', { event, ...args }));
    ipcMain.handle('apex:window-restore', () => {
      restoreApexWindow();
    });
    ipcMain.handle('apex:window-is-hidden', () => {
      const [existingWindow] = BrowserWindow.getAllWindows();

      return !existingWindow || existingWindow.isMinimized() || !existingWindow.isVisible();
    });

    return win;
  })
  .then((win) => setupMenu(win));

app.on('window-all-closed', () => {
  // Hidden windows are intentional on non-darwin; only an explicit quit ends Apex.
});

app.on('before-quit', () => {
  isQuitting = true;
  destroyTray();
  stopExpoDeviceSession();
});

reloadOnChange();
setupAutoUpdater();
