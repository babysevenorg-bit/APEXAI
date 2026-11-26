import { WORK_DIR } from '~/utils/constants';
import { path } from '~/utils/path';

/**
 * Apex's deterministic, text-only local database kit.
 *
 * This module is pure: `planLocalDatabaseKit` only inspects the file map and
 * returns the exact writes to make. `applyLocalDatabaseKit` performs those
 * writes through a caller-supplied writer so the chat client can serialize
 * them with the rest of the project's mutations.
 */

export const APEX_DATABASE_PORT = 5544;
export const APEX_DATABASE_VIEWER_PATH = '/_apex/db';
export const APEX_DATABASE_SCRIPT = 'npm run apex:db';
export const APEX_DATABASE_MIGRATION = 'db/migrations/0001_init.sql';
export const APEX_DATABASE_SEED = 'db/seed.sql';

export const APEX_DATABASE_DEPENDENCIES: Record<string, string> = {
  '@electric-sql/pglite': '^0.6.0',
  '@electric-sql/pglite-tools': '^0.5.0',
};

/** Runtime state is never a portable project artifact. */
export const APEX_DATABASE_GITIGNORE_ENTRIES = ['.apex-db/'] as const;

export interface ProjectFileEntry {
  type?: 'file' | 'folder';
  content?: string;
  isBinary?: boolean;
}

export type ProjectFileMap = Record<string, ProjectFileEntry | undefined>;

export interface LocalDatabaseWrite {
  path: string;
  content: string;
  created: boolean;
}

export interface LocalDatabasePlan {
  writes: LocalDatabaseWrite[];

  /** Existing files the kit deliberately left untouched. */
  preserved: string[];

  /** Dependency names added to package.json by this plan. */
  addedDependencies: string[];

  /** Script names added to package.json by this plan. */
  addedScripts: string[];

  /** Ignore entries added to .gitignore by this plan. */
  addedGitignoreEntries: string[];
}

export interface LocalDatabaseKitResult extends LocalDatabasePlan {
  applied: boolean;
}

const APEX_DB_SERVER = `import http from 'node:http';
import { mkdir, readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';
import { pgDump } from '@electric-sql/pglite-tools/pg_dump';

/*
 * Apex local database sidecar: one PGlite (Postgres-compatible) database,
 * a real viewer at /_apex/db, and read-only HTTP APIs for the generated app.
 * No credentials are needed; data stays inside this project's .apex-db folder.
 */

const PORT = Number(process.env.APEX_DB_PORT || 5544);
const VIEWER_PATH = '/_apex/db';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DATA_DIR = path.resolve(ROOT, process.env.APEX_DB_DATA_DIR || '.apex-db/pgdata');
const MAX_BODY_BYTES = 20000;
const DEFAULT_ROW_LIMIT = 100;
const MAX_ROW_LIMIT = 500;

const CORS_HEADERS = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET, POST, OPTIONS',
  'access-control-allow-headers': 'content-type',
};

await mkdir(path.dirname(DATA_DIR), { recursive: true });
const pg = await PGlite.create({ dataDir: DATA_DIR });

function sendJson(response, status, value) {
  const body = JSON.stringify(value);
  response.writeHead(status, { 'content-type': 'application/json; charset=utf-8', ...CORS_HEADERS });
  response.end(body);
}

function sendText(response, status, body, contentType) {
  response.writeHead(status, { 'content-type': contentType, ...CORS_HEADERS });
  response.end(body);
}

function readBody(request) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    request.on('data', (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        reject(new Error('Request body is too large.'));
        request.destroy();
        return;
      }
      chunks.push(chunk);
    });
    request.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    request.on('error', reject);
  });
}

function safeIdentifier(value) {
  if (typeof value !== 'string' || !/^[A-Za-z_][A-Za-z0-9_]*$/.test(value)) {
    throw new Error('Use a plain SQL table name (letters, digits and underscores).');
  }
  return '"' + value + '"';
}

function readOnlyQuery(sql) {
  if (typeof sql !== 'string' || !sql.trim()) {
    throw new Error('Supply a SQL query.');
  }
  const statement = sql.trim().replace(/;\\s*$/, '');
  if (/;/.test(statement)) {
    throw new Error('Run one statement at a time. Schema changes belong in db/migrations.');
  }
  if (!/^(SELECT|WITH|SHOW|EXPLAIN|VALUES)\\b/i.test(statement)) {
    throw new Error('The viewer only runs read-only queries. Put schema changes in db/migrations.');
  }
  if (/\\b(INSERT|UPDATE|DELETE|CREATE|DROP|ALTER|TRUNCATE|GRANT|REVOKE|COPY)\\b/i.test(statement)) {
    throw new Error('The viewer only runs read-only queries. Put schema changes in db/migrations.');
  }
  return statement;
}

async function initialize() {
  await pg.exec('CREATE TABLE IF NOT EXISTS apex_migrations (name TEXT PRIMARY KEY, applied_at TIMESTAMPTZ NOT NULL DEFAULT now())');

  const migrationDir = path.join(ROOT, 'db', 'migrations');
  const migrationNames = await readdir(migrationDir).catch(() => []);
  const sqlFiles = migrationNames.filter((name) => name.endsWith('.sql')).sort();

  for (const name of sqlFiles) {
    const applied = await pg.query('SELECT 1 FROM apex_migrations WHERE name = $1', [name]);
    if (applied.rows.length > 0) {
      continue;
    }
    const sql = await readFile(path.join(migrationDir, name), 'utf8');
    await pg.exec(sql);
    await pg.query('INSERT INTO apex_migrations (name) VALUES ($1)', [name]);
  }

  const seed = await readFile(path.join(ROOT, 'db', 'seed.sql'), 'utf8').catch(() => '');
  const seedName = '__apex_seed__';
  const seeded = await pg.query('SELECT 1 FROM apex_migrations WHERE name = $1', [seedName]);

  if (seed.trim() && seeded.rows.length === 0) {
    await pg.exec(seed);
    await pg.query('INSERT INTO apex_migrations (name) VALUES ($1)', [seedName]);
  }
}

async function listTables() {
  const result = await pg.query(
    "SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE' ORDER BY table_name",
  );

  return result.rows.map((row) => row.table_name);
}

const VIEWER_HTML = \`<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Apex local database</title>
<style>
  :root { color-scheme: light dark; font-family: ui-sans-serif, system-ui, sans-serif; }
  body { margin: 0; padding: 24px; background: #f7f7fb; color: #1f1f2e; }
  body.dark { background: #14141c; color: #f2f2f7; }
  h1 { font-size: 20px; margin: 0 0 4px; }
  p { color: #6b6b80; margin: 0 0 20px; }
  .panel { background: white; border: 1px solid #e4e4ec; border-radius: 12px; padding: 16px; margin-bottom: 16px; }
  body.dark .panel { background: #1e1e29; border-color: #34343f; }
  button, textarea { font: inherit; }
  button { border: 1px solid #d5d5e2; border-radius: 8px; background: #fff; color: inherit; padding: 6px 12px; cursor: pointer; }
  button.active { background: #6d28d9; border-color: #6d28d9; color: white; }
  textarea { width: 100%; min-height: 90px; box-sizing: border-box; border: 1px solid #d5d5e2; border-radius: 8px; padding: 10px; background: transparent; color: inherit; }
  table { border-collapse: collapse; width: 100%; font-size: 13px; }
  th, td { text-align: left; padding: 8px; border-bottom: 1px solid #e4e4ec; white-space: pre-wrap; }
  body.dark th, body.dark td { border-color: #34343f; }
  code { background: #eeeafa; border-radius: 4px; padding: 2px 5px; }
  .error { color: #c02626; }
  a { color: #6d28d9; }
</style>
</head>
<body>
<h1>Apex local database</h1>
<p>Real PGlite tables, rows and read-only queries. Schema changes live in <code>db/migrations</code>.</p>
<div class="panel">
  <strong>Tables</strong>
  <div id="tables"></div>
</div>
<div class="panel">
  <strong>Rows</strong>
  <div id="rows"></div>
</div>
<div class="panel">
  <strong>Read-only query</strong>
  <textarea id="sql" spellcheck="false">SELECT * FROM apex_migrations;</textarea>
  <div><button id="run">Run query</button> <button id="dump">Download SQL dump</button></div>
  <pre id="queryResult"></pre>
</div>
<script>
(function () {
  var tables = document.getElementById('tables');
  var rows = document.getElementById('rows');
  var result = document.getElementById('queryResult');
  var selected = null;

  function showError(target, error) {
    target.textContent = error;
    target.className = 'error';
  }

  async function getJson(url) {
    var response = await fetch(url);
    var body = await response.json();
    if (!response.ok || body.error) {
      throw new Error(body.error || ('Request failed: ' + response.status));
    }
    return body;
  }

  function renderTable(target, columns, records) {
    target.textContent = '';
    target.className = '';
    var table = document.createElement('table');
    var head = document.createElement('tr');
    columns.forEach(function (column) {
      var th = document.createElement('th');
      th.textContent = column;
      head.appendChild(th);
    });
    table.appendChild(head);
    records.forEach(function (record) {
      var tr = document.createElement('tr');
      columns.forEach(function (column) {
        var td = document.createElement('td');
        var value = record[column];
        td.textContent = value === null ? 'NULL' : String(value);
        tr.appendChild(td);
      });
      table.appendChild(tr);
    });
    target.appendChild(table);
  }

  async function loadTables() {
    try {
      var body = await getJson('/_apex/db/api/tables');
      tables.textContent = '';
      body.tables.forEach(function (name) {
        var button = document.createElement('button');
        button.textContent = name;
        button.className = name === selected ? 'active' : '';
        button.onclick = function () { selected = name; void loadRows(); void loadTables(); };
        tables.appendChild(button);
      });
      if (!body.tables.length) {
        tables.textContent = 'No tables yet. Write a migration in db/migrations and restart the database.';
      }
    } catch (error) {
      showError(tables, String(error));
    }
  }

  async function loadRows() {
    try {
      if (!selected) {
        rows.textContent = 'Select a table.';
        return;
      }
      var body = await getJson('/_apex/db/api/rows?table=' + encodeURIComponent(selected));
      renderTable(rows, body.columns, body.rows);
    } catch (error) {
      showError(rows, String(error));
    }
  }

  document.getElementById('run').onclick = async function () {
    try {
      var response = await fetch('/_apex/db/api/query', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ sql: document.getElementById('sql').value })
      });
      var body = await response.json();
      if (!response.ok || body.error) {
        throw new Error(body.error || ('Request failed: ' + response.status));
      }
      renderTable(result, body.columns, body.rows);
    } catch (error) {
      showError(result, String(error));
    }
  };

  document.getElementById('dump').onclick = function () {
    window.location.href = '/_apex/db/api/dump';
  };

  void loadTables();
})();
</script>
</body>
</html>\`;

const server = http.createServer(async (request, response) => {
  try {
    if (request.method === 'OPTIONS') {
      response.writeHead(204, CORS_HEADERS);
      response.end();
      return;
    }

    const url = new URL(request.url || '/', 'http://localhost');
    const pathname = url.pathname;

    if (pathname === '/' ) {
      response.writeHead(302, { location: VIEWER_PATH, ...CORS_HEADERS });
      response.end();
      return;
    }

    if (pathname === VIEWER_PATH || pathname === VIEWER_PATH + '/') {
      sendText(response, 200, VIEWER_HTML, 'text/html; charset=utf-8');
      return;
    }

    if (pathname === VIEWER_PATH + '/api/health' || pathname === '/api/health') {
      sendJson(response, 200, { ok: true, engine: 'PGlite', port: PORT, viewer: VIEWER_PATH });
      return;
    }

    if (pathname === VIEWER_PATH + '/api/tables') {
      sendJson(response, 200, { tables: await listTables() });
      return;
    }

    if (pathname === VIEWER_PATH + '/api/rows') {
      const table = safeIdentifier(url.searchParams.get('table'));
      const rawLimit = Number(url.searchParams.get('limit') || DEFAULT_ROW_LIMIT);
      const limit = Math.min(Math.max(Math.trunc(rawLimit) || DEFAULT_ROW_LIMIT, 1), MAX_ROW_LIMIT);
      const result = await pg.query('SELECT * FROM ' + table + ' LIMIT ' + limit);
      sendJson(response, 200, { table: url.searchParams.get('table'), columns: result.fields.map((field) => field.name), rows: result.rows });
      return;
    }

    if (pathname === VIEWER_PATH + '/api/query' && request.method === 'POST') {
      const body = JSON.parse(await readBody(request));
      const result = await pg.query(readOnlyQuery(body.sql));
      sendJson(response, 200, { columns: result.fields.map((field) => field.name), rows: result.rows });
      return;
    }

    if (pathname === VIEWER_PATH + '/api/dump') {
      const dump = await pgDump({ pg, args: ['--no-owner', '--no-privileges'] });
      sendText(response, 200, await dump.text(), 'application/sql; charset=utf-8');
      return;
    }

    sendJson(response, 404, { error: 'Not found. Open ' + VIEWER_PATH + ' for the Apex database viewer.' });
  } catch (error) {
    sendJson(response, 400, { error: error instanceof Error ? error.message : String(error) });
  }
});

await initialize();
server.listen(PORT, () => {
  console.log('Apex local database ready: http://localhost:' + PORT + VIEWER_PATH);
});

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, async () => {
    server.close();
    await pg.close();
    process.exit(0);
  });
}
`;

const APEX_DB_CLIENT = `/*
 * Apex local database client. The HTTP API is served by the sidecar in
 * server/apex-db.mjs. Set VITE_APEX_DB_URL to its preview URL when the
 * generated app is served from a different port, or use configureApexDb().
 * No credentials belong in this file.
 */

const DEFAULT_BASE = '/_apex/db';

function initialBaseUrl() {
  const env = (import.meta as ImportMeta & { env?: Record<string, string | undefined> }).env;
  if (env && typeof env.VITE_APEX_DB_URL === 'string' && env.VITE_APEX_DB_URL.trim()) {
    return env.VITE_APEX_DB_URL.trim();
  }
  if (typeof window !== 'undefined') {
    const global = window as Window & { __APEX_DB_URL__?: string };
    if (global.__APEX_DB_URL__) {
      return global.__APEX_DB_URL__;
    }
  }
  return DEFAULT_BASE;
}

let baseUrl = initialBaseUrl().replace(/\\/$/, '');

export function configureApexDb(options: { baseUrl?: string }) {
  if (options.baseUrl && options.baseUrl.trim()) {
    baseUrl = options.baseUrl.trim().replace(/\\/$/, '');
  }
  return baseUrl;
}

function endpoint(name: string) {
  if (/^https?:\\/\\//i.test(baseUrl)) {
    return new URL(name, baseUrl + '/').toString();
  }
  return baseUrl + name;
}

async function readJson<T>(response: Response): Promise<T> {
  const body = (await response.json()) as T & { error?: string };
  if (!response.ok || body.error) {
    throw new Error(body.error || 'Apex database request failed (' + response.status + ').');
  }
  return body;
}

export async function apexDbHealth(): Promise<{ ok: boolean; engine: string; port: number }> {
  const response = await fetch(endpoint('/api/health'));
  return readJson(response);
}

export async function apexDbTables(): Promise<string[]> {
  const response = await fetch(endpoint('/api/tables'));
  const body = await readJson<{ tables: string[] }>(response);
  return body.tables;
}

export async function apexDbRows<T extends Record<string, unknown>>(table: string, limit = 50) {
  const query = new URLSearchParams({ table, limit: String(limit) });
  const response = await fetch(endpoint('/api/rows?' + query.toString()));
  return readJson<{ table: string; columns: string[]; rows: T[] }>(response);
}

export async function apexDbQuery<T extends Record<string, unknown>>(sql: string) {
  const response = await fetch(endpoint('/api/query'), {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ sql }),
  });
  return readJson<{ columns: string[]; rows: T[] }>(response);
}
`;

const APEX_DB_MIGRATION_SQL = `-- Apex local database starter schema.
-- Add project-specific migrations as new numbered files in db/migrations;
-- never rewrite a migration that has already shipped.
CREATE TABLE IF NOT EXISTS apex_notes (
  id SERIAL PRIMARY KEY,
  title TEXT NOT NULL UNIQUE,
  body TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
`;

const APEX_DB_SEED_SQL = `-- Apex local database sample data. Safe to rerun; the sidecar applies it once.
INSERT INTO apex_notes (title, body) VALUES
  ('Welcome to Apex', 'This row came from db/seed.sql in your local PGlite database.')
ON CONFLICT (title) DO NOTHING;
`;

const APEX_DB_README = `# Apex local database

Apex provisioned a deterministic local PGlite (Postgres-compatible) database. It needs no cloud account and no secrets.

## Commands

- \`${APEX_DATABASE_SCRIPT}\` — start the database sidecar on port ${APEX_DATABASE_PORT}.
- Open the Apex database viewer from the chat toolbar, or visit \`${APEX_DATABASE_VIEWER_PATH}\` on the database preview.
- \`GET ${APEX_DATABASE_VIEWER_PATH}/api/health\` confirms the sidecar is ready.

## Files

- \`server/apex-db.mjs\` — PGlite sidecar with health, viewer, tables, rows, read-only query and dump APIs.
- \`src/apexDb.ts\` — typed client for the HTTP API. Point it at the database preview URL with \`VITE_APEX_DB_URL\` or \`configureApexDb({ baseUrl })\` when the app runs on another port.
- \`db/migrations/*.sql\` — schema. Add new numbered files; do not rewrite existing migrations.
- \`db/seed.sql\` — sample data, applied once.
- \`.env.example\` — non-secret local overrides.

Data lives in \`.apex-db/pgdata\`. Apex adds \`.apex-db/\` to the generated project's \`.gitignore\` so runtime state is never treated as a portable artifact.

The viewer runs read-only SQL. Schema changes belong in migration files, not in the viewer.
`;

const APEX_DB_ENV_EXAMPLE = `# Apex local database — no secrets required.
APEX_DB_PORT=5544
APEX_DB_DATA_DIR=.apex-db/pgdata
# Set this in the app's local env when it is served from a different port:
# VITE_APEX_DB_URL=https://your-database-preview.local-credentialless.webcontainer-api.io
`;

const KIT_TEXT_FILES: ReadonlyArray<{ path: string; content: string }> = [
  { path: 'server/apex-db.mjs', content: APEX_DB_SERVER },
  { path: 'src/apexDb.ts', content: APEX_DB_CLIENT },
  { path: APEX_DATABASE_MIGRATION, content: APEX_DB_MIGRATION_SQL },
  { path: APEX_DATABASE_SEED, content: APEX_DB_SEED_SQL },
  { path: 'db/README.md', content: APEX_DB_README },
  { path: '.env.example', content: APEX_DB_ENV_EXAMPLE },
];

/** Relative paths owned by the kit, used by the settings manager inventory. */
export const APEX_DATABASE_KIT_PATHS: readonly string[] = KIT_TEXT_FILES.map((file) => file.path);

function absolute(root: string, relative: string) {
  return path.join(root, relative);
}

function existingRelativeFiles(files: ProjectFileMap, root: string) {
  const prefix = `${root}/`;

  return Object.entries(files).flatMap(([filePath, entry]) =>
    entry?.type === 'file' && filePath.startsWith(prefix) ? [filePath.slice(prefix.length)] : [],
  );
}

function patchPackageJson(content: string | undefined) {
  let pkg: Record<string, unknown>;

  if (content && content.trim()) {
    const parsed: unknown = JSON.parse(content);

    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error('package.json must contain a JSON object.');
    }

    pkg = { ...(parsed as Record<string, unknown>) };
  } else {
    pkg = { name: 'apex-app', private: true, type: 'module' };
  }

  const dependencies = {
    ...(typeof pkg.dependencies === 'object' && pkg.dependencies ? pkg.dependencies : {}),
  } as Record<string, unknown>;
  const devDependencies: Record<string, unknown> | undefined =
    typeof pkg.devDependencies === 'object' && pkg.devDependencies
      ? ({ ...pkg.devDependencies } as Record<string, unknown>)
      : undefined;

  const addedDependencies: string[] = [];

  for (const [name, version] of Object.entries(APEX_DATABASE_DEPENDENCIES)) {
    if (dependencies[name] !== undefined || (devDependencies && devDependencies[name] !== undefined)) {
      continue;
    }

    dependencies[name] = version;
    addedDependencies.push(name);
  }

  const scripts = { ...(typeof pkg.scripts === 'object' && pkg.scripts ? pkg.scripts : {}) } as Record<string, unknown>;
  const addedScripts: string[] = [];

  if (scripts['apex:db'] === undefined) {
    scripts['apex:db'] = 'node server/apex-db.mjs';
    addedScripts.push('apex:db');
  }

  return {
    content: `${JSON.stringify({ ...pkg, dependencies, scripts }, null, 2)}\n`,
    addedDependencies,
    addedScripts,
  };
}

function patchGitignore(content: string | undefined) {
  const existing = new Set(
    (content || '')
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean),
  );

  const added = APEX_DATABASE_GITIGNORE_ENTRIES.filter((entry) => !existing.has(entry));

  if (added.length === 0) {
    return { content: content || '', added: [] as string[] };
  }

  const prefix = content && content.trim() ? content.replace(/\s*$/, '') : '# Apex generated project';

  const contentWithComment = prefix.includes('Apex local database runtime state')
    ? prefix
    : `${prefix}\n\n# Apex local database runtime state`;

  return {
    content: `${contentWithComment}\n${added.join('\n')}\n`,
    added: [...added],
  };
}

/** Compute the exact deterministic writes for the local database kit. */
export function planLocalDatabaseKit(files: ProjectFileMap, root = WORK_DIR): LocalDatabasePlan {
  const existing = new Set(existingRelativeFiles(files, root));
  const migrations = [...existing].filter((name) => name.startsWith('db/migrations/') && name.endsWith('.sql'));
  const writes: LocalDatabaseWrite[] = [];
  const preserved: string[] = [];

  for (const file of KIT_TEXT_FILES) {
    const target = existing.has(file.path);

    if (!target) {
      if (file.path === APEX_DATABASE_MIGRATION && migrations.length > 0) {
        preserved.push(file.path);
        continue;
      }

      writes.push({ path: absolute(root, file.path), content: file.content, created: true });
      continue;
    }

    preserved.push(file.path);
  }

  const gitignorePath = absolute(root, '.gitignore');
  const gitignoreEntry = files[gitignorePath];

  const patchedGitignore = patchGitignore(
    gitignoreEntry?.type === 'file' && !gitignoreEntry.isBinary ? gitignoreEntry.content : undefined,
  );

  if (patchedGitignore.added.length > 0) {
    writes.push({
      path: gitignorePath,
      content: patchedGitignore.content,
      created: gitignoreEntry?.type !== 'file',
    });
  } else if (gitignoreEntry?.type === 'file') {
    preserved.push('.gitignore');
  }

  const packagePath = absolute(root, 'package.json');
  const packageEntry = files[packagePath];

  const patched = patchPackageJson(
    packageEntry?.type === 'file' && !packageEntry.isBinary ? packageEntry.content : undefined,
  );

  writes.push({ path: packagePath, content: patched.content, created: packageEntry?.type !== 'file' });

  return {
    writes,
    preserved,
    addedDependencies: patched.addedDependencies,
    addedScripts: patched.addedScripts,
    addedGitignoreEntries: patchedGitignore.added,
  };
}

/**
 * Apply the plan with a caller-supplied text writer. Writes are sequential so
 * the workbench's project mutation queue can serialize them with model edits.
 */
export async function applyLocalDatabaseKit(options: {
  files: ProjectFileMap;
  writeFile: (absolutePath: string, content: string) => Promise<unknown> | unknown;
  root?: string;
}): Promise<LocalDatabaseKitResult> {
  const plan = planLocalDatabaseKit(options.files, options.root);

  for (const write of plan.writes) {
    await options.writeFile(write.path, write.content);
  }

  return { ...plan, applied: true };
}
