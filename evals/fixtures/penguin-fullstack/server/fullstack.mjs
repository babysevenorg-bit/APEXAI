/*
 * Penguin Demo full-stack server.
 *
 * One Node process serves the browser app, the real Penguin DB API and the
 * native-console-compatible /_apex/db page. It never invents data or secrets:
 * every read and write goes through the generated PGlite handler.
 */
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { penguinHandler } from './apex-db.mjs';

const PORT = Number(process.env.PORT || 3000);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PUBLIC_DIR = path.resolve(ROOT, 'public');

const CONTENT_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
};

function send(response, status, body, contentType = 'text/plain; charset=utf-8') {
  response.writeHead(status, { 'content-type': contentType, 'cache-control': 'no-store' });
  response.end(body);
}

function publicTarget(pathname) {
  let decoded;

  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    return undefined;
  }

  const relative = decoded === '/' ? 'index.html' : decoded.replace(/^\/+/, '');
  const target = path.resolve(PUBLIC_DIR, relative);

  if (!target.startsWith(PUBLIC_DIR + path.sep)) {
    return undefined;
  }

  return target;
}

const server = http.createServer(async (request, response) => {
  try {
    const url = new URL(request.url || '/', 'http://localhost');

    // Browser API prefix maps directly onto the generated review-first DB API.
    if (url.pathname === '/app-api' || url.pathname.startsWith('/app-api/')) {
      request.url = '/_apex/db/' + url.pathname.replace(/^\/app-api\/?/, '') + url.search;
      await penguinHandler(request, response);
      return;
    }

    // The real Penguin console stays available on its canonical path.
    if (url.pathname === '/_apex/db' || url.pathname.startsWith('/_apex/db/')) {
      await penguinHandler(request, response);
      return;
    }

    const target = publicTarget(url.pathname);

    if (!target) {
      send(response, 403, 'Outside the public folder.');
      return;
    }

    const content = await readFile(target);
    send(response, 200, content, CONTENT_TYPES[path.extname(target).toLowerCase()] || 'application/octet-stream');
  } catch (error) {
    if (!response.headersSent) {
      send(response, error.code === 'ENOENT' ? 404 : 400, error instanceof Error ? error.message : String(error));
    }
  }
});

server.listen(PORT, () => {
  console.log(`Penguin Demo full-stack app ready: http://localhost:${PORT}`);
  console.log(`Penguin DB console: http://localhost:${PORT}/_apex/db`);
});

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    server.close(() => process.exit(0));
  });
}
