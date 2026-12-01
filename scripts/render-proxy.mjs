#!/usr/bin/env node
/**
 * Single-ingress reverse proxy for hosting Apex (bridge + workbench) on Render.
 *
 * Render exposes exactly one port ($PORT). This forwards:
 *   - /apex-api/*           -> Apex bridge  (NEXT bridge rewrites /apex-api -> /api)
 *   - /api/health           -> Apex bridge  (Render health check)
 *   - everything else       -> workbench (Vite preview)
 *
 * No secrets are read or logged here. COOP/COEP/CORP headers are added so the
 * in-browser WebContainer build environment works under a single origin.
 */
import http from 'node:http';

const PORT = Number(process.env.PORT ?? 10000);
const BRIDGE_PORT = Number(process.env.BRIDGE_PORT ?? 3001);
const WORKBENCH_PORT = Number(process.env.WORKBENCH_PORT ?? 5173);

const HOP_BY_HOP = new Set([
  'connection',
  'keep-alive',
  'proxy-authenticate',
  'proxy-authorization',
  'te',
  'trailer',
  'transfer-encoding',
  'upgrade',
]);

function targetFor(url) {
  if (url.startsWith('/apex-api/') || url === '/apex-api' || url.startsWith('/api/health')) {
    return BRIDGE_PORT;
  }

  return WORKBENCH_PORT;
}

function isWebContainerAsset(url) {
  return true; // same-origin everything; let upstream set its own caching
}

const server = http.createServer((req, res) => {
  const url = req.url ?? '/';
  const port = targetFor(url);

  const headers = { ...req.headers };
  headers.host = `127.0.0.1:${port}`;
  headers['x-forwarded-host'] = req.headers.host ?? '';
  headers['x-forwarded-proto'] = req.headers['x-forwarded-proto'] ?? 'https';

  const proxy = http.request(
    { host: '127.0.0.1', port, path: url, method: req.method, headers },
    (upstream) => {
      const out = { ...upstream.headers };

      for (const key of HOP_BY_HOP) {
        delete out[key];
      }

      /* Cross-origin isolation for in-browser WebContainers. */
      out['cross-origin-opener-policy'] = 'same-origin';
      out['cross-origin-embedder-policy'] = 'credentialless';
      out['cross-origin-resource-policy'] = 'cross-origin';

      res.writeHead(upstream.statusCode ?? 502, out);
      upstream.pipe(res);
    },
  );

  proxy.on('error', (err) => {
    res.writeHead(502, { 'content-type': 'text/plain' });
    res.end(`Apex upstream unavailable: ${err.message}`);
  });

  req.pipe(proxy);
});

/* WebSocket passthrough (Vite HMR) on the same port. */
server.on('upgrade', (req, socket, head) => {
  const port = targetFor(req.url ?? '/');
  const proxy = http.request({ host: '127.0.0.1', port, path: req.url, method: req.method, headers: req.headers });

  proxy.on('upgrade', (upstreamReq, upstreamSocket, upstreamHead) => {
    socket.write(
      `HTTP/1.1 101 Switching Protocols\r\n${Object.entries(upstreamReq.headers)
        .map(([k, v]) => `${k}: ${v}`)
        .join('\r\n')}\r\n\r\n`,
    );
    upstreamSocket.pipe(socket);
    socket.pipe(upstreamSocket);
  });

  proxy.on('error', () => socket.destroy());
  proxy.end(head);
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`[render-proxy] :${PORT} -> bridge :${BRIDGE_PORT}, workbench :${WORKBENCH_PORT}`);
});

void isWebContainerAsset;
