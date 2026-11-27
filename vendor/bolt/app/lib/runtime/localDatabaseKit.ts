import {
  DEFAULT_PENGUIN_CONFIG,
  PENGUIN_CONFIG_PATH,
  PENGUIN_SERVERLESS_PATH,
  formatPenguinConfig,
  type PenguinSetup,
} from './penguinDatabase';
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
export const PENGUIN_DATABASE_CONFIG_PATH = PENGUIN_CONFIG_PATH;
export const PENGUIN_DATABASE_SERVERLESS_PATH = PENGUIN_SERVERLESS_PATH;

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

  /** True when an invalid package.json had to be repaired before patching it. */
  packageJsonRecovered?: boolean;
}

export interface LocalDatabaseKitResult extends LocalDatabasePlan {
  applied: boolean;
}

const APEX_DB_SERVER = `import http from 'node:http';
import { createHash } from 'node:crypto';
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';
import { pgDump } from '@electric-sql/pglite-tools/pg_dump';

/*
 * Penguin DB sidecar: one PGlite (Postgres-compatible) database,
 * a real database console at /_apex/db, and review-first HTTP APIs for the
 * generated app. Query endpoints stay read-only; row writes require explicit
 * confirmation. No credentials are needed; data stays in .apex-db.
 */

const PORT = Number(process.env.APEX_DB_PORT || 5544);
const VIEWER_PATH = '/_apex/db';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DATA_DIR = path.resolve(ROOT, process.env.APEX_DB_DATA_DIR || '.apex-db/pgdata');
const STORAGE_DIR = path.resolve(ROOT, '.apex-db/storage');
const MAX_BODY_BYTES = 20000;
const DEFAULT_ROW_LIMIT = 100;
const MAX_ROW_LIMIT = 500;
const MAX_UPLOAD_BYTES = 2 * 1024 * 1024;
const DEFAULT_PENGUIN_CONFIG = ${JSON.stringify(DEFAULT_PENGUIN_CONFIG, null, 2)};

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

let penguinConfig = JSON.parse(JSON.stringify(DEFAULT_PENGUIN_CONFIG));

async function loadPenguinConfig() {
  const content = await readFile(path.join(ROOT, 'penguin.config.json'), 'utf8').catch(() => '');

  if (!content.trim()) {
    return;
  }

  try {
    const parsed = JSON.parse(content);

    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return;
    }

    const permissions = parsed.permissions && typeof parsed.permissions === 'object' ? parsed.permissions : {};
    const buckets = Array.isArray(parsed.buckets)
      ? parsed.buckets
          .filter((bucket) => bucket && typeof bucket.name === 'string' && /^[a-z][a-z0-9-]{1,47}$/.test(bucket.name))
          .map((bucket) => ({ name: bucket.name, private: bucket.private !== false }))
      : [];

    penguinConfig = {
      version: 1,
      name: typeof parsed.name === 'string' && /^[A-Za-z][A-Za-z0-9 _-]{1,47}$/.test(parsed.name.trim())
        ? parsed.name.trim()
        : DEFAULT_PENGUIN_CONFIG.name,
      mode: parsed.mode === 'serverless' ? 'serverless' : 'server',
      location: 'local-project',
      permissions: {
        rowOwnership: permissions.rowOwnership !== false,
        privateBucketsByDefault: permissions.privateBucketsByDefault !== false,
        allowAnonymousRead: permissions.allowAnonymousRead === true,
      },
      buckets: buckets.length ? buckets.slice(0, 10) : JSON.parse(JSON.stringify(DEFAULT_PENGUIN_CONFIG.buckets)),
    };
  } catch {
    // A broken config never replaces the safe default.
  }
}

function sanitizedPenguinConfig() {
  return JSON.parse(JSON.stringify(penguinConfig));
}

async function savePenguinConfig(next) {
  penguinConfig = next;
  await writeFile(path.join(ROOT, 'penguin.config.json'), JSON.stringify(sanitizedPenguinConfig(), null, 2) + '\\n', 'utf8');
}

async function syncPenguinBuckets() {
  for (const bucket of penguinConfig.buckets) {
    await pg.query(
      'INSERT INTO penguin_buckets (name, is_private) VALUES ($1, $2) ON CONFLICT (name) DO UPDATE SET is_private = EXCLUDED.is_private',
      [bucket.name, bucket.private],
    );
  }
}

function safeObjectName(value) {
  if (typeof value !== 'string' || !value.trim() || value.length > 180) {
    throw new Error('Supply a file name under 180 characters.');
  }

  const name = value.trim().replace(/^\\/+/, '');

  if (name.includes('\\\\') || name.includes('..') || !/^[A-Za-z0-9][A-Za-z0-9._/-]*$/.test(name)) {
    throw new Error('Use a simple relative file name such as notes/hello.txt.');
  }

  return name;
}

function objectPath(bucket, name) {
  if (typeof bucket !== 'string' || !/^[a-z][a-z0-9-]{1,47}$/.test(bucket)) {
    throw new Error('Use a bucket name created in Penguin DB.');
  }

  const root = path.resolve(STORAGE_DIR, bucket);
  const target = path.resolve(root, safeObjectName(name));

  if (!target.startsWith(root + path.sep)) {
    throw new Error('The object path is not inside the bucket.');
  }

  return target;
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
  await loadPenguinConfig();
  await mkdir(STORAGE_DIR, { recursive: true });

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

  await syncPenguinBuckets();
}

async function listTables() {
  const result = await pg.query(
    "SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE' ORDER BY table_name",
  );

  return result.rows.map((row) => row.table_name);
}

async function listSchema() {
  const tableNames = await listTables();
  const columns = await pg.query(
    "SELECT table_name, column_name, data_type, is_nullable, column_default FROM information_schema.columns WHERE table_schema = 'public' ORDER BY table_name, ordinal_position",
  );
  const primaryKeys = await pg.query(
    "SELECT kcu.table_name, kcu.column_name FROM information_schema.table_constraints tc JOIN information_schema.key_column_usage kcu ON tc.constraint_name = kcu.constraint_name AND tc.table_schema = kcu.table_schema WHERE tc.table_schema = 'public' AND tc.constraint_type = 'PRIMARY KEY'",
  );
  const foreignKeys = await pg.query(
    "SELECT kcu.table_name, kcu.column_name, ccu.table_name AS referenced_table, ccu.column_name AS referenced_column, tc.constraint_name FROM information_schema.table_constraints tc JOIN information_schema.key_column_usage kcu ON tc.constraint_name = kcu.constraint_name AND tc.table_schema = kcu.table_schema JOIN information_schema.constraint_column_usage ccu ON ccu.constraint_name = tc.constraint_name AND ccu.table_schema = tc.table_schema WHERE tc.table_schema = 'public' AND tc.constraint_type = 'FOREIGN KEY'",
  );

  const pk = new Set(primaryKeys.rows.map((row) => row.table_name + '.' + row.column_name));
  const fk = new Map();

  for (const row of foreignKeys.rows) {
    const key = row.table_name + '.' + row.column_name;
    const links = fk.get(key) || [];
    links.push({ table: row.referenced_table, column: row.referenced_column, constraint: row.constraint_name });
    fk.set(key, links);
  }

  const byTable = {};
  tableNames.forEach((name) => { byTable[name] = []; });

  for (const row of columns.rows) {
    if (!byTable[row.table_name]) {
      continue;
    }
    const key = row.table_name + '.' + row.column_name;
    byTable[row.table_name].push({
      name: row.column_name,
      dataType: row.data_type,
      isNullable: row.is_nullable === 'YES',
      isPrimaryKey: pk.has(key),
      columnDefault: row.column_default,
      foreignKeys: fk.get(key) || [],
    });
  }

  return tableNames.map((name) => ({ name, columns: byTable[name] }));
}

function normalizeMutation(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new Error('Supply a reviewed row change.');
  }

  const operation = String(body.operation || '').toUpperCase();

  if (!['INSERT', 'UPDATE', 'DELETE'].includes(operation)) {
    throw new Error('Only INSERT, UPDATE and DELETE row changes are supported here. Use a migration for schema changes.');
  }

  const tableName = body.table;
  safeIdentifier(tableName);
  const values = body.values && typeof body.values === 'object' && !Array.isArray(body.values) ? body.values : {};
  const where = body.where && typeof body.where === 'object' && !Array.isArray(body.where) ? body.where : {};

  if (operation !== 'DELETE' && Object.keys(values).length === 0) {
    throw new Error('Supply at least one column value.');
  }
  if (operation !== 'INSERT' && Object.keys(where).length === 0) {
    throw new Error('Supply a WHERE clause with a primary key before changing or deleting rows.');
  }

  Object.keys(values).forEach(safeIdentifier);
  Object.keys(where).forEach(safeIdentifier);

  return { operation, table: tableName, values, where };
}

function mutationPlan(mutation) {
  const { operation, values, where } = mutation;
  const table = safeIdentifier(mutation.table);
  const params = [];
  let statement = '';

  if (operation === 'INSERT') {
    const columns = Object.keys(values);
    const placeholders = columns.map((column) => {
      params.push(values[column]);
      return '$' + params.length;
    });
    statement = 'INSERT INTO ' + table + ' (' + columns.map(safeIdentifier).join(', ') + ') VALUES (' + placeholders.join(', ') + ') RETURNING *';
  } else if (operation === 'UPDATE') {
    const assignments = Object.keys(values).map((column) => {
      params.push(values[column]);
      return safeIdentifier(column) + ' = $' + params.length;
    });
    const conditions = Object.keys(where).map((column) => {
      params.push(where[column]);
      return safeIdentifier(column) + ' = $' + params.length;
    });
    statement = 'UPDATE ' + table + ' SET ' + assignments.join(', ') + ' WHERE ' + conditions.join(' AND ') + ' RETURNING *';
  } else {
    const conditions = Object.keys(where).map((column) => {
      params.push(where[column]);
      return safeIdentifier(column) + ' = $' + params.length;
    });
    statement = 'DELETE FROM ' + table + ' WHERE ' + conditions.join(' AND ') + ' RETURNING *';
  }

  return { ...mutation, statement, params };
}

function reviewedPlan(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new Error('Supply a reviewed row change.');
  }

  const list = Array.isArray(body.operations) ? body.operations : [body];

  if (list.length < 1 || list.length > 50) {
    throw new Error('Review between 1 and 50 row changes at a time.');
  }

  const plans = list.map((item) => mutationPlan(normalizeMutation(item)));
  const fingerprint = createHash('sha256')
    .update(JSON.stringify(plans.map((plan) => ({
      operation: plan.operation,
      table: plan.table,
      values: plan.values,
      where: plan.where,
    }))))
    .digest('hex')
    .slice(0, 16);
  const confirmation = plans.length === 1
    ? 'Apex reviewed this ' + plans[0].operation + ' on ' + plans[0].table + ' (' + fingerprint + ').'
    : 'Apex reviewed ' + plans.length + ' row changes (' + fingerprint + ').';

  return {
    plans,
    statement: plans.map((plan) => plan.statement).join(';\\n'),
    fingerprint,
    confirmation,
    operation: plans[0].operation,
    table: plans[0].table,
  };
}

const VIEWER_HTML = \`<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Penguin DB console</title>
<style>
  :root { color-scheme: light dark; font-family: ui-sans-serif, system-ui, sans-serif; }
  body { margin: 0; padding: 24px; background: #f7f7fb; color: #1f1f2e; }
  body.dark { background: #14141c; color: #f2f2f7; }
  h1 { font-size: 20px; margin: 0 0 4px; }
  p { color: #6b6b80; margin: 0 0 20px; }
  .panel { background: white; border: 1px solid #e4e4ec; border-radius: 12px; padding: 16px; margin-bottom: 16px; }
  body.dark .panel { background: #1e1e29; border-color: #34343f; }
  button, textarea, input { font: inherit; }
  button { border: 1px solid #d5d5e2; border-radius: 8px; background: #fff; color: inherit; padding: 6px 12px; cursor: pointer; margin: 2px 4px 2px 0; }
  body.dark button { background: #272733; border-color: #3b3b49; }
  button.active { background: #6d28d9; border-color: #6d28d9; color: white; }
  textarea { width: 100%; min-height: 90px; box-sizing: border-box; border: 1px solid #d5d5e2; border-radius: 8px; padding: 10px; background: transparent; color: inherit; }
  input { width: 100%; box-sizing: border-box; border: 1px solid transparent; border-radius: 4px; padding: 3px 5px; background: transparent; color: inherit; }
  input:focus { border-color: #6d28d9; outline: none; }
  input.dirty { background: #fff2cc; color: #5c4300; }
  body.dark input.dirty { background: #4a3b10; color: #ffe9a8; }
  table { border-collapse: collapse; width: 100%; font-size: 13px; }
  th, td { text-align: left; padding: 6px 8px; border-bottom: 1px solid #e4e4ec; }
  body.dark th, body.dark td { border-color: #34343f; }
  code { background: #eeeafa; border-radius: 4px; padding: 2px 5px; }
  .error { color: #c02626; }
  .muted { color: #6b6b80; font-size: 12px; }
  body.dark .muted { color: #b9b9c9; }
  .toolbar { margin: 10px 0; }
  .erd { position: relative; min-height: 120px; overflow-x: auto; }
  .erd-canvas { position: relative; }
  .erd-table { position: absolute; width: 210px; border: 1px solid #d5d5e2; border-radius: 8px; background: #fff; overflow: hidden; }
  body.dark .erd-table { background: #23232f; border-color: #3b3b49; }
  .erd-title { padding: 7px 10px; font-weight: 600; background: #eeeafa; }
  body.dark .erd-title { background: #33284d; }
  .erd-column { padding: 4px 10px; font-size: 12px; display: flex; justify-content: space-between; }
  .badge { font-size: 10px; border-radius: 4px; padding: 1px 4px; background: #e4e4ec; }
  body.dark .badge { background: #3b3b49; }
  .badge.pk { background: #fde68a; color: #5c4300; }
  .badge.fk { background: #bfdbfe; color: #1e3a8a; }
  .review { margin-top: 12px; padding: 12px; border: 1px dashed #6d28d9; border-radius: 8px; }
  pre { white-space: pre-wrap; font-size: 12px; }
  nav { display: flex; flex-direction: column; gap: 4px; }
  [hidden] { display: none !important; }
  .console-layout { display: grid; grid-template-columns: 220px minmax(0, 1fr); gap: 20px; align-items: start; }
  .console-sidebar { position: sticky; top: 24px; padding: 16px; border: 1px solid #e4e4ec; border-radius: 12px; background: #fff; }
  body.dark .console-sidebar { background: #1e1e29; border-color: #34343f; }
  .console-sidebar h1 { font-size: 18px; }
  .console-sidebar p { font-size: 12px; margin: 6px 0 14px; }
  .console-sidebar button { width: 100%; text-align: left; margin: 0; }
  .console-sidebar .sidebar-note { margin: 14px 0 0; font-size: 11px; }
  .console-main { min-width: 0; }
  .page { margin-top: 0; }
  .cards { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 10px; }
  .card { border: 1px solid #e4e4ec; border-radius: 8px; padding: 12px; }
  body.dark .card { border-color: #34343f; }
  .card strong { display: block; font-size: 12px; color: #6b6b80; }
  body.dark .card strong { color: #b9b9c9; }
  .card span { display: block; margin-top: 4px; font-size: 18px; font-weight: 600; }
  .form-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 10px; }
  .form-grid label { display: block; font-size: 12px; }
  .form-grid input { margin-top: 4px; }
  .highlight input { background: #ede9fe; }
  body.dark .highlight input { background: #3b2f5c; }
  .deferred { opacity: 0.75; border-style: dashed; }
</style>
</head>
<body>
<div class="console-layout">
  <aside class="console-sidebar">
    <h1>Penguin DB</h1>
    <p id="penguinSummary">Apex-managed PGlite tables, relationships, rows and storage.</p>
    <nav id="consoleNav" aria-label="Penguin DB pages">
      <button type="button" data-view="overview" class="active">Overview</button>
      <button type="button" data-view="relationships">Relationships</button>
      <button type="button" data-view="tables">Table editor</button>
      <button type="button" data-view="sql">SQL editor</button>
      <button type="button" data-view="auth">Register / users</button>
      <button type="button" data-view="storage">Penguin Storage</button>
      <button type="button" data-view="functions">Functions</button>
      <button type="button" data-view="settings">Settings &amp; backups</button>
    </nav>
    <p class="sidebar-note">Queries stay read-only. Every row change needs your explicit review.</p>
  </aside>
  <main class="console-main">
    <section class="panel page" id="overviewPanel" data-view="overview">
      <strong>Overview</strong>
      <p>This console reads the live PGlite sidecar. Use the page menu to inspect relationships, edit rows, run read-only SQL, register a demo user, manage buckets or download a backup.</p>
      <div id="overviewCards" class="cards"></div>
    </section>
    <section class="panel page" id="erdPanel" data-view="relationships" hidden>
      <strong>Tables &amp; relationships</strong>
      <div id="erd" class="erd"></div>
    </section>
    <section class="panel page" id="rowsPanel" data-view="tables" hidden>
      <strong>Rows</strong>
      <div id="tables" class="toolbar"></div>
      <div class="toolbar">
        <button id="addRow">Add row</button>
        <button id="saveRows">Save reviewed changes</button>
        <button id="discardRows">Discard edits</button>
        <button id="deleteRow">Delete selected row</button>
      </div>
      <div id="rows"></div>
    </section>
    <section class="panel page" id="sqlPanel" data-view="sql" hidden>
      <strong>Read-only query</strong>
      <textarea id="sql" spellcheck="false">SELECT * FROM apex_migrations;</textarea>
      <div class="toolbar"><button id="run">Run query</button> <button id="dump">Download SQL dump</button></div>
      <pre id="queryResult"></pre>
    </section>
    <section class="panel page" id="authPanel" data-view="auth" hidden>
      <strong>Register a demo user</strong>
      <p>Registration writes a real row to <code>penguin_users</code> through the review-first mutation API. Apex stores profile fields only — no passwords or secrets.</p>
      <form id="registerForm" class="form-grid">
        <label>Handle <input id="registerHandle" required pattern="[a-z0-9_-]{2,32}" placeholder="new-learner"></label>
        <label>Email <input id="registerEmail" required type="email" placeholder="learner@example.com"></label>
        <label>Display name <input id="registerDisplayName" required placeholder="New Learner"></label>
        <label>Owner <input id="registerOwner" value="local"></label>
        <button type="submit">Create user (review first)</button>
      </form>
      <p id="registerStatus" class="muted"></p>
      <a id="seeRegisteredUser" href="?view=tables&amp;table=penguin_users" hidden>See this row in Table editor →</a>
    </section>
    <section class="panel page" id="storagePanel" data-view="storage" hidden>
      <strong>Penguin Storage</strong>
      <p>Local buckets and files are real. Files live under <code>.apex-db/storage</code>; bucket metadata lives in <code>penguin_buckets</code>.</p>
      <div class="toolbar">
        <input id="bucketName" aria-label="New bucket name" placeholder="new-bucket" style="max-width:180px">
        <button id="createBucket">Create private bucket</button>
      </div>
      <div class="toolbar">
        <input id="objectBucket" aria-label="Bucket" placeholder="uploads" style="max-width:140px">
        <input id="objectName" aria-label="Object name" placeholder="notes/hello.txt" style="max-width:220px">
        <input id="objectText" aria-label="Object text" placeholder="File contents" style="max-width:260px">
        <button id="uploadObject">Save file</button>
      </div>
      <div id="buckets"></div>
      <div id="objects"></div>
    </section>
    <section class="panel page deferred" id="functionsPanel" data-view="functions" hidden>
      <strong>SMTP &amp; functions</strong>
      <p>Connectable: Apex recognises this console area. Implementation is deferred until an SMTP or functions provider is configured; no endpoints or mail settings are invented.</p>
    </section>
    <section class="panel page" id="settingsPanel" data-view="settings" hidden>
      <strong>Settings &amp; backups</strong>
      <p>Schema and seed files live in <code>db/migrations</code> and <code>db/seed.sql</code>. Runtime data lives in <code>.apex-db/pgdata</code>.</p>
      <div class="toolbar"><button id="dumpSettings">Download SQL dump</button></div>
    </section>
    <div id="review" class="review" hidden></div>
  </main>
</div>
<script>
(function () {
  var erd = document.getElementById('erd');
  var tables = document.getElementById('tables');
  var rows = document.getElementById('rows');
  var review = document.getElementById('review');
  var result = document.getElementById('queryResult');
  var selected = null;
  var schema = [];

  var PAGE_VIEWS = ['overview', 'relationships', 'tables', 'sql', 'auth', 'storage', 'functions', 'settings'];

  function currentView() {
    var view = new URLSearchParams(window.location.search).get('view') || window.location.hash.replace(/^#\\//, '');
    return PAGE_VIEWS.indexOf(view) >= 0 ? view : 'overview';
  }

  function renderView(view) {
    document.querySelectorAll('.page').forEach(function (page) {
      page.hidden = page.dataset.view !== view;
    });
    document.querySelectorAll('#consoleNav button[data-view]').forEach(function (button) {
      button.className = button.dataset.view === view ? 'active' : '';
      button.setAttribute('aria-current', button.dataset.view === view ? 'page' : 'false');
    });
  }

  function goToView(view, table) {
    var url = new URL(window.location.href);
    url.searchParams.set('view', view);
    if (table) { url.searchParams.set('table', table); }
    window.history.replaceState(null, '', url.pathname + url.search + url.hash);
    renderView(view);
  }

  document.querySelectorAll('#consoleNav button[data-view]').forEach(function (button) {
    button.onclick = function () { goToView(button.dataset.view); };
  });

  window.addEventListener('popstate', function () { renderView(currentView()); });

  function showError(target, error) {
    target.textContent = error;
    target.className = 'error';
  }

  async function getJson(url, init) {
    var response = await fetch(url, init);
    var body = await response.json();
    if (!response.ok || body.error) {
      throw new Error(body.error || ('Request failed: ' + response.status));
    }
    return body;
  }

  function postJson(url, value) {
    return getJson(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(value)
    });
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

  function selectedSchema() {
    return schema.find(function (table) { return table.name === selected; });
  }

  function primaryColumns(table) {
    return table.columns.filter(function (column) { return column.isPrimaryKey; }).map(function (column) { return column.name; });
  }

  function renderErd() {
    erd.textContent = '';
    if (!schema.length) {
      erd.textContent = 'No tables yet. Write a migration in db/migrations and restart the database.';
      return;
    }
    var canvas = document.createElement('div');
    canvas.className = 'erd-canvas';
    var cardWidth = 210;
    var gap = 28;
    var headerHeight = 34;
    var rowHeight = 24;
    var maxRows = 0;
    schema.forEach(function (table) { maxRows = Math.max(maxRows, table.columns.length); });
    canvas.style.height = (headerHeight + maxRows * rowHeight + 20) + 'px';
    canvas.style.width = (schema.length * (cardWidth + gap) + 20) + 'px';

    var positions = {};
    schema.forEach(function (table, index) {
      var card = document.createElement('div');
      card.className = 'erd-table';
      card.style.left = (10 + index * (cardWidth + gap)) + 'px';
      card.style.top = '10px';
      var title = document.createElement('div');
      title.className = 'erd-title';
      title.textContent = table.name;
      card.appendChild(title);
      table.columns.forEach(function (column, columnIndex) {
        positions[table.name + '.' + column.name] = {
          x: 10 + index * (cardWidth + gap),
          y: 10 + headerHeight + columnIndex * rowHeight
        };
        var line = document.createElement('div');
        line.className = 'erd-column';
        var name = document.createElement('span');
        name.textContent = column.name;
        line.appendChild(name);
        var badges = document.createElement('span');
        if (column.isPrimaryKey) {
          var pk = document.createElement('span');
          pk.className = 'badge pk';
          pk.textContent = 'PK';
          badges.appendChild(pk);
        }
        if (column.foreignKeys.length) {
          var fk = document.createElement('span');
          fk.className = 'badge fk';
          fk.textContent = 'FK';
          badges.appendChild(fk);
        }
        line.appendChild(badges);
        card.appendChild(line);
      });
      canvas.appendChild(card);
    });

    var svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('style', 'position:absolute;left:0;top:0;pointer-events:none;overflow:visible');
    schema.forEach(function (table) {
      table.columns.forEach(function (column) {
        column.foreignKeys.forEach(function (link) {
          var from = positions[table.name + '.' + column.name];
          var to = positions[link.table + '.' + link.column];
          if (!from || !to) { return; }
          var startX = from.x + cardWidth;
          var startY = from.y + 12;
          var endX = to.x;
          var endY = to.y + 12;
          var path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
          path.setAttribute('d', 'M ' + startX + ' ' + startY + ' C ' + (startX + 14) + ' ' + startY + ', ' + (endX - 14) + ' ' + endY + ', ' + endX + ' ' + endY);
          path.setAttribute('fill', 'none');
          path.setAttribute('stroke', '#8b5cf6');
          path.setAttribute('stroke-width', '1.5');
          svg.appendChild(path);
        });
      });
    });
    canvas.appendChild(svg);
    erd.appendChild(canvas);
  }

  async function loadSchema() {
    try {
      var body = await getJson('/_apex/db/api/schema');
      schema = body.tables;
      renderErd();
      renderTableButtons();
      if (selected) { void loadRows(); }
    } catch (error) {
      showError(erd, String(error));
    }
  }

  function renderTableButtons() {
    tables.textContent = '';
    schema.forEach(function (table) {
      var button = document.createElement('button');
      button.textContent = table.name;
      button.className = table.name === selected ? 'active' : '';
      button.onclick = function () { selected = table.name; void loadRows(); renderTableButtons(); };
      tables.appendChild(button);
    });
  }

  function cellValue(input) {
    var raw = input.value;
    if (raw === '') { return null; }
    if (input.dataset.kind === 'number') { return Number(raw); }
    return raw;
  }

  function renderEditableGrid(body) {
    rows.textContent = '';
    rows.className = '';
    var table = selectedSchema();
    if (!table) { rows.textContent = 'Select a table.'; return; }
    var keys = primaryColumns(table);
    if (!keys.length && body.rows.length) {
      rows.textContent = 'This table has no primary key. Add one in db/migrations before editing rows here.';
      return;
    }
    var grid = document.createElement('table');
    var head = document.createElement('tr');
    var selectTh = document.createElement('th');
    head.appendChild(selectTh);
    body.columns.forEach(function (column) {
      var th = document.createElement('th');
      th.textContent = column;
      var definition = table.columns.find(function (item) { return item.name === column; });
      if (definition && definition.isPrimaryKey) { th.textContent += ' (PK)'; }
      if (definition && definition.foreignKeys.length) { th.textContent += ' (FK)'; }
      head.appendChild(th);
    });
    grid.appendChild(head);
    body.rows.forEach(function (record, rowIndex) {
      var tr = document.createElement('tr');
      var selectTd = document.createElement('td');
      var checkbox = document.createElement('input');
      checkbox.type = 'checkbox';
      checkbox.dataset.row = String(rowIndex);
      selectTd.appendChild(checkbox);
      tr.appendChild(selectTd);
      body.columns.forEach(function (column) {
        var td = document.createElement('td');
        var input = document.createElement('input');
        var value = record[column];
        input.value = value === null ? '' : String(value);
        input.dataset.column = column;
        input.dataset.row = String(rowIndex);
        input.dataset.original = value === null ? '' : String(value);
        input.dataset.kind = value === null ? 'text' : typeof value;
        var definition = table.columns.find(function (item) { return item.name === column; });
        if (definition && definition.isPrimaryKey) { input.readOnly = true; }
        input.oninput = function () {
          input.className = input.value === input.dataset.original ? '' : 'dirty';
        };
        td.appendChild(input);
        tr.appendChild(td);
      });
      grid.appendChild(tr);
    });
    rows.appendChild(grid);

    var highlight = new URLSearchParams(window.location.search).get('highlight');
    if (highlight) {
      body.rows.forEach(function (record, rowIndex) {
        if (String(record.id) === highlight && grid.rows[rowIndex + 1]) {
          grid.rows[rowIndex + 1].className = 'highlight';
        }
      });
    }
  }

  async function loadRows() {
    try {
      if (!selected) { rows.textContent = 'Select a table.'; return; }
      var body = await getJson('/_apex/db/api/rows?table=' + encodeURIComponent(selected));
      renderEditableGrid(body);
    } catch (error) {
      showError(rows, String(error));
    }
  }

  function showReview(request, envelope, resolve, onApplied) {
    review.hidden = false;
    review.className = 'review';
    review.textContent = '';
    var title = document.createElement('strong');
    title.textContent = envelope.operationCount > 1
      ? 'Review ' + envelope.operationCount + ' changes on ' + envelope.table
      : 'Review this ' + envelope.operation + ' on ' + envelope.table;
    review.appendChild(title);
    var statement = document.createElement('pre');
    statement.textContent = envelope.statement;
    review.appendChild(statement);
    var meta = document.createElement('p');
    meta.textContent = 'Fingerprint: ' + envelope.fingerprint + '. Apex will not apply this until you confirm it below.';
    review.appendChild(meta);
    var label = document.createElement('label');
    var checkbox = document.createElement('input');
    checkbox.type = 'checkbox';
    checkbox.id = 'confirmMutation';
    checkbox.style.width = 'auto';
    checkbox.style.marginRight = '8px';
    label.appendChild(checkbox);
    label.appendChild(document.createTextNode(envelope.confirmation));
    review.appendChild(label);
    var apply = document.createElement('button');
    apply.textContent = 'Apply reviewed change';
    apply.onclick = async function () {
      try {
        if (!checkbox.checked) { throw new Error('Check the review confirmation first.'); }
        var body = await postJson('/_apex/db/api/mutate', Object.assign({}, request, {
          fingerprint: envelope.fingerprint,
          confirmation: envelope.confirmation
        }));
        review.className = '';
        review.textContent = 'Applied ' + body.operationCount + ' change(s). Fingerprint ' + body.fingerprint + '.';
        void loadRows();
        void loadSchema();
        void loadOverview();
        resolve({ applied: true, result: body });
        if (onApplied) { onApplied(body); }
      } catch (error) {
        showError(review, String(error));
      }
    };
    review.appendChild(apply);
    var cancel = document.createElement('button');
    cancel.textContent = 'Cancel review';
    cancel.onclick = function () {
      review.hidden = true;
      resolve({ applied: false });
    };
    review.appendChild(cancel);
  }

  function requestMutation(payload, onApplied) {
    return new Promise(function (resolve) {
      postJson('/_apex/db/api/mutate', payload)
        .then(function (body) {
          if (body.requiresConfirmation) {
            showReview(payload, body, resolve, onApplied);
            return;
          }
          void loadRows();
          void loadSchema();
          void loadOverview();
          resolve({ applied: true, result: body });
          if (onApplied) { onApplied(body); }
        })
        .catch(function (error) {
          showError(review, String(error));
          resolve({ applied: false });
        });
    });
  }

  function collectDirty() {
    var table = selectedSchema();
    if (!table) { return []; }
    var keys = primaryColumns(table);
    var changes = [];
    var inputs = Array.prototype.slice.call(rows.querySelectorAll('input[data-column]'));
    inputs.forEach(function (input) {
      if (!input.className || input.className.indexOf('dirty') === -1) { return; }
      var values = {};
      var where = {};
      inputs.forEach(function (other) {
        if (other.dataset.row !== input.dataset.row) { return; }
        if (keys.indexOf(other.dataset.column) !== -1) { where[other.dataset.column] = cellValue(other); }
        else if (other.className && other.className.indexOf('dirty') !== -1) { values[other.dataset.column] = cellValue(other); }
      });
      if (Object.keys(values).length && Object.keys(where).length) {
        changes.push({ operation: 'UPDATE', values: values, where: where });
      }
    });
    return changes;
  }

  document.getElementById('saveRows').onclick = async function () {
    var changes = collectDirty();
    if (!changes.length) { showError(review, 'Edit a cell first.'); return; }
    var operations = changes.map(function (change) {
      return { operation: change.operation, table: selected, values: change.values, where: change.where };
    });
    await requestMutation({ operations: operations });
  };

  document.getElementById('discardRows').onclick = function () {
    review.hidden = true;
    void loadRows();
  };

  document.getElementById('addRow').onclick = function () {
    var table = selectedSchema();
    if (!table) { showError(review, 'Select a table first.'); return; }
    var values = {};
    table.columns.forEach(function (column) {
      if (column.isPrimaryKey || column.columnDefault) { return; }
      values[column.name] = column.isNullable ? null : '';
    });
    void requestMutation({ operation: 'INSERT', table: selected, values: values, where: {} });
  };

  document.getElementById('deleteRow').onclick = function () {
    var table = selectedSchema();
    if (!table) { showError(review, 'Select a table first.'); return; }
    var keys = primaryColumns(table);
    if (!keys.length) { showError(review, 'This table has no primary key.'); return; }
    var checkbox = rows.querySelector('input[type=checkbox]:checked');
    if (!checkbox) { showError(review, 'Select a row checkbox first.'); return; }
    var where = {};
    keys.forEach(function (key) {
      var input = rows.querySelector('input[data-row="' + checkbox.dataset.row + '"][data-column="' + key + '"]');
      if (input) { where[key] = cellValue(input); }
    });
    void requestMutation({ operation: 'DELETE', table: selected, values: {}, where: where });
  };

  document.getElementById('run').onclick = async function () {
    try {
      var body = await postJson('/_apex/db/api/query', { sql: document.getElementById('sql').value });
      renderTable(result, body.columns, body.rows);
    } catch (error) {
      showError(result, String(error));
    }
  };

  document.getElementById('dump').onclick = function () {
    window.location.href = '/_apex/db/api/dump';
  };

  document.getElementById('dumpSettings').onclick = function () {
    window.location.href = '/_apex/db/api/dump';
  };

  async function loadPenguinSummary() {
    try {
      var config = await getJson('/_apex/db/api/penguin/config');
      var summary = document.getElementById('penguinSummary');
      summary.textContent = config.name + ' · ' + (config.mode === 'serverless' ? 'serverless-ready handler, local preview' : 'local server on port ' + config.port)
        + ' · ' + config.buckets.length + ' bucket(s) · ' + (config.permissions.rowOwnership ? 'owner fields enabled' : 'owner fields optional');
    } catch (error) {
      showError(document.getElementById('penguinSummary'), String(error));
    }
  }

  function addOverviewCard(label, value) {
    var card = document.createElement('div');
    card.className = 'card';
    var strong = document.createElement('strong');
    strong.textContent = label;
    var span = document.createElement('span');
    span.textContent = value;
    card.appendChild(strong);
    card.appendChild(span);
    document.getElementById('overviewCards').appendChild(card);
  }

  async function loadOverview() {
    var target = document.getElementById('overviewCards');
    target.textContent = '';

    try {
      var tables = await getJson('/_apex/db/api/tables');
      var config = await getJson('/_apex/db/api/penguin/config');
      var users = await postJson('/_apex/db/api/query', { sql: 'SELECT COUNT(*)::int AS count FROM penguin_users' });
      addOverviewCard('Tables', String(tables.tables.length));
      addOverviewCard('Mode', config.mode);
      addOverviewCard('Registered users', String(users.rows.length ? users.rows[0].count : 0));
      addOverviewCard('Buckets', String(config.buckets.length));
    } catch (error) {
      showError(target, String(error));
    }
  }

  function renderBuckets(buckets) {
    var target = document.getElementById('buckets');
    target.textContent = '';
    if (!buckets.length) {
      target.textContent = 'No buckets yet. Create one above.';
      return;
    }
    renderTable(target, ['name', 'is_private', 'created_at'], buckets);
  }

  function renderObjects(objects) {
    var target = document.getElementById('objects');
    target.textContent = '';
    if (!objects.length) {
      target.textContent = 'No files in this bucket yet.';
      return;
    }
    renderTable(target, ['object_name', 'size_bytes', 'owner', 'created_at', 'download'], objects.map(function (item) {
      return {
        object_name: item.object_name,
        size_bytes: item.size_bytes,
        owner: item.owner,
        created_at: item.created_at,
        download: item.object_name
      };
    }));
    Array.prototype.forEach.call(target.querySelectorAll('td:last-child'), function (cell, index) {
      var link = document.createElement('a');
      link.textContent = 'Download';
      link.href = '/_apex/db/api/penguin/objects/download?bucket=' + encodeURIComponent(objects[index].bucket)
        + '&name=' + encodeURIComponent(objects[index].object_name);
      cell.textContent = '';
      cell.appendChild(link);
    });
  }

  async function loadPenguinStorage() {
    try {
      var body = await getJson('/_apex/db/api/penguin/buckets');
      renderBuckets(body.buckets);
      var bucketInput = document.getElementById('objectBucket');
      if (!bucketInput.value && body.buckets.length) {
        bucketInput.value = body.buckets[0].name;
      }
      if (bucketInput.value) {
        var objects = await getJson('/_apex/db/api/penguin/objects?bucket=' + encodeURIComponent(bucketInput.value));
        renderObjects(objects.objects);
      }
    } catch (error) {
      showError(document.getElementById('buckets'), String(error));
    }
  }

  function toBase64(value) {
    var bytes = new TextEncoder().encode(value);
    var binary = '';
    bytes.forEach(function (byte) { binary += String.fromCharCode(byte); });
    return btoa(binary);
  }

  document.getElementById('createBucket').onclick = async function () {
    try {
      await postJson('/_apex/db/api/penguin/buckets', { name: document.getElementById('bucketName').value });
      document.getElementById('bucketName').value = '';
      await loadPenguinStorage();
      await loadPenguinSummary();
    } catch (error) {
      showError(document.getElementById('buckets'), String(error));
    }
  };

  document.getElementById('uploadObject').onclick = async function () {
    try {
      await postJson('/_apex/db/api/penguin/objects', {
        bucket: document.getElementById('objectBucket').value,
        name: document.getElementById('objectName').value,
        contentType: 'text/plain; charset=utf-8',
        contentBase64: toBase64(document.getElementById('objectText').value)
      });
      document.getElementById('objectName').value = '';
      document.getElementById('objectText').value = '';
      await loadPenguinStorage();
    } catch (error) {
      showError(document.getElementById('objects'), String(error));
    }
  };

  document.getElementById('objectBucket').onchange = function () { void loadPenguinStorage(); };

  function openRegisteredUser(result) {
    var status = document.getElementById('registerStatus');
    var link = document.getElementById('seeRegisteredUser');
    var row = result && result.rows && result.rows[0];
    status.className = '';
    status.textContent = 'User registered. The row is now in penguin_users.';
    link.hidden = false;

    var url = new URL(window.location.href);
    url.searchParams.set('view', 'tables');
    url.searchParams.set('table', 'penguin_users');
    if (row && row.id !== undefined) { url.searchParams.set('highlight', String(row.id)); }
    link.href = url.pathname + url.search;
  }

  document.getElementById('registerForm').addEventListener('submit', function (event) {
    event.preventDefault();
    var status = document.getElementById('registerStatus');
    status.className = '';
    status.textContent = 'Preparing the reviewed insert…';

    var values = {
      handle: document.getElementById('registerHandle').value.trim().toLowerCase(),
      email: document.getElementById('registerEmail').value.trim(),
      display_name: document.getElementById('registerDisplayName').value.trim(),
      owner: document.getElementById('registerOwner').value.trim() || 'local'
    };

    void requestMutation({ operation: 'INSERT', table: 'penguin_users', values: values }, openRegisteredUser)
      .then(function (outcome) {
        if (outcome.applied) {
          document.getElementById('registerForm').reset();
        } else {
          status.textContent = 'Registration was not applied. Review was cancelled.';
        }
      });
  });

  renderView(currentView());
  var requestedTable = new URLSearchParams(window.location.search).get('table');
  if (requestedTable) { selected = requestedTable; }

  void loadSchema();
  void loadPenguinSummary();
  void loadPenguinStorage();
  void loadOverview();
})();
</script>
</body>
</html>\`;

const penguinReady = initialize();

/** Shared request handler. The local sidecar and a serverless adapter both use it. */
export async function penguinHandler(request, response) {
  try {
    await penguinReady;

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
      sendJson(response, 200, {
        ok: true,
        engine: 'PGlite',
        product: 'Penguin DB',
        name: penguinConfig.name,
        mode: penguinConfig.mode,
        port: PORT,
        viewer: VIEWER_PATH,
      });
      return;
    }

    if (pathname === VIEWER_PATH + '/api/penguin/config') {
      sendJson(response, 200, { ...sanitizedPenguinConfig(), port: PORT, viewer: VIEWER_PATH });
      return;
    }

    if (pathname === VIEWER_PATH + '/api/penguin/buckets' && request.method === 'GET') {
      const result = await pg.query('SELECT name, is_private, created_at FROM penguin_buckets ORDER BY name');
      sendJson(response, 200, { buckets: result.rows });
      return;
    }

    if (pathname === VIEWER_PATH + '/api/penguin/buckets' && request.method === 'POST') {
      const body = JSON.parse(await readBody(request));
      const name = typeof body.name === 'string' ? body.name.trim().toLowerCase() : '';

      if (!/^[a-z][a-z0-9-]{1,47}$/.test(name)) {
        throw new Error('Use a bucket name of 2-48 lowercase letters, digits or dashes.');
      }

      await pg.query(
        'INSERT INTO penguin_buckets (name, is_private) VALUES ($1, $2) ON CONFLICT (name) DO UPDATE SET is_private = EXCLUDED.is_private',
        [name, penguinConfig.permissions.privateBucketsByDefault],
      );
      await mkdir(path.resolve(STORAGE_DIR, name), { recursive: true });

      if (!penguinConfig.buckets.some((bucket) => bucket.name === name)) {
        await savePenguinConfig({
          ...sanitizedPenguinConfig(),
          buckets: [...penguinConfig.buckets, { name, private: penguinConfig.permissions.privateBucketsByDefault }],
        });
      }

      sendJson(response, 200, { bucket: { name, private: penguinConfig.permissions.privateBucketsByDefault } });
      return;
    }

    if (pathname === VIEWER_PATH + '/api/penguin/objects' && request.method === 'GET') {
      const bucket = url.searchParams.get('bucket');
      const result = await pg.query(
        'SELECT bucket, object_name, content_type, size_bytes, owner, created_at FROM penguin_objects WHERE bucket = $1 ORDER BY object_name',
        [bucket],
      );
      sendJson(response, 200, { objects: result.rows });
      return;
    }

    if (pathname === VIEWER_PATH + '/api/penguin/objects/download' && request.method === 'GET') {
      const bucket = url.searchParams.get('bucket');
      const target = objectPath(bucket || '', url.searchParams.get('name') || '');
      const content = await readFile(target);
      const metadata = await pg.query(
        'SELECT content_type FROM penguin_objects WHERE bucket = $1 AND object_name = $2',
        [bucket, safeObjectName(url.searchParams.get('name') || '')],
      );
      const contentType = typeof metadata.rows[0]?.content_type === 'string'
        ? metadata.rows[0].content_type
        : 'application/octet-stream';
      response.writeHead(200, { 'content-type': contentType, 'cache-control': 'no-store', ...CORS_HEADERS });
      response.end(content);
      return;
    }

    if (pathname === VIEWER_PATH + '/api/penguin/objects' && request.method === 'POST') {
      const body = JSON.parse(await readBody(request));
      const bucket = typeof body.bucket === 'string' ? body.bucket.trim() : '';
      const name = safeObjectName(body.name);
      const exists = await pg.query('SELECT 1 FROM penguin_buckets WHERE name = $1', [bucket]);

      if (!exists.rows.length) {
        throw new Error('Create the bucket before uploading a file.');
      }

      if (typeof body.contentBase64 !== 'string' || !body.contentBase64.trim() || !/^[A-Za-z0-9+/=]+$/.test(body.contentBase64)) {
        throw new Error('Supply base64 file contents.');
      }

      const content = Buffer.from(body.contentBase64, 'base64');

      if (!content.length || content.length > MAX_UPLOAD_BYTES) {
        throw new Error('Files must be between 1 byte and 2 MB.');
      }

      const target = objectPath(bucket, name);
      await mkdir(path.dirname(target), { recursive: true });
      await writeFile(target, content);
      const contentType = typeof body.contentType === 'string' && /^[\\w.+-]+\\/[\\w.+-]+$/.test(body.contentType)
        ? body.contentType
        : 'application/octet-stream';
      const owner = typeof body.owner === 'string' && /^[A-Za-z0-9_-]{1,48}$/.test(body.owner) ? body.owner : 'local';

      await pg.query(
        'INSERT INTO penguin_objects (bucket, object_name, content_type, size_bytes, owner) VALUES ($1, $2, $3, $4, $5) ON CONFLICT (bucket, object_name) DO UPDATE SET content_type = EXCLUDED.content_type, size_bytes = EXCLUDED.size_bytes, owner = EXCLUDED.owner, created_at = now()',
        [bucket, name, contentType, content.length, owner],
      );
      sendJson(response, 200, { object: { bucket, name, sizeBytes: content.length, contentType, owner } });
      return;
    }

    if (pathname === VIEWER_PATH + '/api/tables') {
      sendJson(response, 200, { tables: await listTables() });
      return;
    }

    if (pathname === VIEWER_PATH + '/api/schema') {
      sendJson(response, 200, { tables: await listSchema() });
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

    if (pathname === VIEWER_PATH + '/api/mutate' && request.method === 'POST') {
      const body = JSON.parse(await readBody(request));
      const plan = reviewedPlan(body);

      if (body.confirmation !== plan.confirmation || body.fingerprint !== plan.fingerprint) {
        sendJson(response, 200, {
          requiresConfirmation: true,
          operation: plan.operation,
          table: plan.table,
          statement: plan.statement,
          fingerprint: plan.fingerprint,
          confirmation: plan.confirmation,
          operationCount: plan.plans.length,
          parameterCount: plan.plans.reduce((total, item) => total + item.params.length, 0),
        });
        return;
      }

      const rows = [];

      for (const item of plan.plans) {
        const result = await pg.query(item.statement, item.params);
        rows.push(...result.rows);
      }

      sendJson(response, 200, {
        applied: true,
        operationCount: plan.plans.length,
        operation: plan.operation,
        table: plan.table,
        rows,
        fingerprint: plan.fingerprint,
      });
      return;
    }

    if (pathname === VIEWER_PATH + '/api/dump') {
      const dump = await pgDump({ pg, args: ['--no-owner', '--no-privileges'] });
      sendText(response, 200, await dump.text(), 'application/sql; charset=utf-8');
      return;
    }

    sendJson(response, 404, { error: 'Not found. Open ' + VIEWER_PATH + ' for the Penguin DB console.' });
  } catch (error) {
    sendJson(response, 400, { error: error instanceof Error ? error.message : String(error) });
  }
}

const invokedPath = process.argv[1] ? path.resolve(process.argv[1]) : '';
const isMainModule = invokedPath === fileURLToPath(import.meta.url);

if (isMainModule) {
  await penguinReady;
  const server = http.createServer(penguinHandler);
  server.listen(PORT, () => {
    console.log(penguinConfig.name + ' ready: http://localhost:' + PORT + VIEWER_PATH);
  });

  for (const signal of ['SIGINT', 'SIGTERM']) {
    process.on(signal, async () => {
      server.close();
      await pg.close();
      process.exit(0);
    });
  }
}
`;

const APEX_DB_SERVERLESS = `/*
 * Penguin DB serverless adapter (Apex-owned).
 * Deploy this handler to a Node-compatible serverless runtime. Cloud hosting,
 * secrets and provisioned databases are Connectable until a provider is set up;
 * local development uses the real PGlite sidecar on port 5544.
 */
import { penguinHandler } from './apex-db.mjs';

export const handler = penguinHandler;
export default handler;
export const config = { runtime: 'nodejs20.x' };
`;

const APEX_DB_CLIENT = `/*
 * Penguin DB client. The HTTP API is served by the sidecar in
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
    throw new Error(body.error || 'Penguin DB request failed (' + response.status + ').');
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

export interface ApexDbColumn {
  name: string;
  dataType: string;
  isNullable: boolean;
  isPrimaryKey: boolean;
  columnDefault: string | null;
  foreignKeys: Array<{ table: string; column: string; constraint: string }>;
}

export async function apexDbSchema(): Promise<Array<{ name: string; columns: ApexDbColumn[] }>> {
  const response = await fetch(endpoint('/api/schema'));
  const body = await readJson<{ tables: Array<{ name: string; columns: ApexDbColumn[] }> }>(response);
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

export interface ApexDbMutation {
  operation: 'INSERT' | 'UPDATE' | 'DELETE';
  table: string;
  values: Record<string, unknown>;
  where?: Record<string, unknown>;
}

export interface ApexDbMutationRequest extends Partial<ApexDbMutation> {
  operations?: ApexDbMutation[];
  fingerprint?: string;
  confirmation?: string;
}

/** First call reviews the SQL; only a call with the exact fingerprint and confirmation applies it. */
export async function apexDbMutate<T extends Record<string, unknown>>(mutation: ApexDbMutationRequest) {
  const response = await fetch(endpoint('/api/mutate'), {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(mutation),
  });
  return readJson<
    | {
        requiresConfirmation: true;
        operation: string;
        table: string;
        statement: string;
        fingerprint: string;
        confirmation: string;
        operationCount: number;
        parameterCount: number;
      }
    | { applied: true; operationCount: number; operation: string; table: string; rows: T[]; fingerprint: string }
  >(response);
}

export interface PenguinConfigResponse {
  version: 1;
  name: string;
  mode: 'server' | 'serverless';
  location: 'local-project';
  permissions: { rowOwnership: boolean; privateBucketsByDefault: boolean; allowAnonymousRead: boolean };
  buckets: Array<{ name: string; private: boolean }>;
  port: number;
  viewer: string;
}

export interface PenguinBucket {
  name: string;
  is_private: boolean;
  created_at: string;
}

export interface PenguinObject {
  id: number;
  bucket: string;
  object_name: string;
  content_type: string;
  size_bytes: number;
  owner: string;
  created_at: string;
}

export async function apexPenguinConfig() {
  const response = await fetch(endpoint('/api/penguin/config'));
  return readJson<PenguinConfigResponse>(response);
}

export async function apexPenguinBuckets() {
  const response = await fetch(endpoint('/api/penguin/buckets'));
  return readJson<{ buckets: PenguinBucket[] }>(response);
}

export async function apexPenguinObjects(bucket: string) {
  const query = new URLSearchParams({ bucket });
  const response = await fetch(endpoint('/api/penguin/objects?' + query.toString()));
  return readJson<{ objects: PenguinObject[] }>(response);
}

export async function apexPenguinUpload(options: {
  bucket: string;
  name: string;
  content: string;
  contentType?: string;
  owner?: string;
}) {
  const bytes = new TextEncoder().encode(options.content);
  let binary = '';
  bytes.forEach((byte) => { binary += String.fromCharCode(byte); });
  const response = await fetch(endpoint('/api/penguin/objects'), {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      bucket: options.bucket,
      name: options.name,
      contentType: options.contentType || 'text/plain; charset=utf-8',
      owner: options.owner || 'local',
      contentBase64: btoa(binary)
    })
  });
  return readJson<{ object: { bucket: string; name: string; sizeBytes: number; contentType: string; owner: string } }>(response);
}

export function apexPenguinDownloadUrl(bucket: string, name: string) {
  const query = new URLSearchParams({ bucket, name });
  return endpoint('/api/penguin/objects/download?' + query.toString());
}

export interface PenguinRegistration {
  handle: string;
  email: string;
  displayName: string;
  owner?: string;
}

function registrationValues(registration: PenguinRegistration) {
  return {
    handle: registration.handle.trim().toLowerCase(),
    email: registration.email.trim(),
    display_name: registration.displayName.trim(),
    owner: registration.owner?.trim() || 'local'
  };
}

/** First half of a review-first signup: returns the exact SQL for the user to approve. */
export function apexPenguinRegisterRequest(registration: PenguinRegistration) {
  return apexDbMutate({ operation: 'INSERT', table: 'penguin_users', values: registrationValues(registration) });
}

/** Applies a reviewed signup only with the envelope's exact fingerprint and confirmation. */
export function apexPenguinRegisterApply(
  registration: PenguinRegistration,
  envelope: { fingerprint: string; confirmation: string },
) {
  return apexDbMutate({
    operation: 'INSERT',
    table: 'penguin_users',
    values: registrationValues(registration),
    fingerprint: envelope.fingerprint,
    confirmation: envelope.confirmation,
  });
}
`;

const APEX_DB_MIGRATION_SQL = `-- Penguin DB starter schema.
-- Add project-specific migrations as new numbered files in db/migrations;
-- never rewrite a migration that has already shipped.
CREATE TABLE IF NOT EXISTS apex_notes (
  id SERIAL PRIMARY KEY,
  title TEXT NOT NULL UNIQUE,
  body TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS penguin_users (
  id SERIAL PRIMARY KEY,
  handle TEXT NOT NULL UNIQUE,
  email TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL,
  owner TEXT NOT NULL DEFAULT 'local',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS penguin_buckets (
  name TEXT PRIMARY KEY,
  is_private BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS penguin_objects (
  id SERIAL PRIMARY KEY,
  bucket TEXT NOT NULL REFERENCES penguin_buckets(name) ON DELETE CASCADE,
  object_name TEXT NOT NULL,
  content_type TEXT NOT NULL DEFAULT 'application/octet-stream',
  size_bytes INTEGER NOT NULL DEFAULT 0,
  owner TEXT NOT NULL DEFAULT 'local',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (bucket, object_name)
);
`;

const APEX_DB_SEED_SQL = `-- Penguin DB sample data. Safe to rerun; the sidecar applies it once.
INSERT INTO apex_notes (title, body) VALUES
  ('Welcome to Penguin DB', 'This row came from db/seed.sql in your local PGlite database.')
ON CONFLICT (title) DO NOTHING;

INSERT INTO penguin_users (handle, email, display_name, owner) VALUES
  ('penguin', 'penguin@apex.local', 'Penguin Demo', 'local')
ON CONFLICT (handle) DO NOTHING;
`;

const APEX_DB_README = `# Penguin DB

Apex provisioned Penguin DB: a deterministic local-first PGlite (Postgres-compatible) database with a real console, serverless-ready handler and local object storage. It needs no cloud account and no secrets.

## Commands

- \`${APEX_DATABASE_SCRIPT}\` — start the local server sidecar on port ${APEX_DATABASE_PORT}.
- Open the Penguin DB console from the chat toolbar, Settings → Penguin DB, or visit \`${APEX_DATABASE_VIEWER_PATH}\` on the database preview. The console is split into navigable pages (Overview, Relationships, Table editor, SQL editor, Register/users, Storage, Functions and Settings) and supports deep links such as \`${APEX_DATABASE_VIEWER_PATH}?view=tables&table=penguin_users\`.
- \`GET ${APEX_DATABASE_VIEWER_PATH}/api/health\` confirms the sidecar is ready and reports the configured Penguin name and mode.
- \`GET ${APEX_DATABASE_VIEWER_PATH}/api/schema\` returns tables, columns, keys and relationships for Penguin and the generated app.
- \`GET ${APEX_DATABASE_VIEWER_PATH}/api/penguin/config\` returns the secret-free setup config.

## Files

- \`penguin.config.json\` — secret-free setup: name, server/serverless mode, local location, permissions and buckets.
- \`server/apex-db.mjs\` — PGlite sidecar with health, console, schema, tables, rows, read-only query, review-first row mutation, bucket/file APIs and dump endpoints. It also exports \`penguinHandler\` for serverless use.
- \`server/penguin-serverless.mjs\` — Node-compatible serverless handler adapter. Hosting is Connectable until a provider is configured.
- \`src/apexDb.ts\` — typed client for the HTTP API, including \`apexDbSchema()\`, \`apexDbMutate()\`, \`apexPenguinRegisterRequest()\`, \`apexPenguinRegisterApply()\` and \`apexPenguinUpload()\`. Point it at the database preview URL with \`VITE_APEX_DB_URL\` or \`configureApexDb({ baseUrl })\` when the app runs on another port.
- \`db/migrations/*.sql\` — schema, including \`penguin_users\` for the console's demo registration flow. Add new numbered files; do not rewrite existing migrations.
- \`db/seed.sql\` — sample data, applied once.
- \`.env.example\` — non-secret local overrides.

Data lives in \`.apex-db/pgdata\` and uploaded objects live in \`.apex-db/storage\`. Apex adds \`.apex-db/\` to the generated project's \`.gitignore\` so runtime state is never treated as a portable artifact.

Queries are read-only. Row changes require an exact fingerprint and an explicit confirmation in the console; Apex never auto-applies them. Schema changes belong in migration files, not in the console.
`;

const APEX_DB_ENV_EXAMPLE = `# Penguin DB — no secrets required.
APEX_DB_PORT=5544
APEX_DB_DATA_DIR=.apex-db/pgdata
# Set this in the app's local env when it is served from a different port:
# VITE_APEX_DB_URL=https://your-database-preview.local-credentialless.webcontainer-api.io
`;

function penguinConfigContent(setup?: PenguinSetup): string {
  return formatPenguinConfig({
    ...DEFAULT_PENGUIN_CONFIG,
    ...setup,
    version: 1,
    permissions: { ...DEFAULT_PENGUIN_CONFIG.permissions, ...(setup?.permissions || {}) },
    buckets: setup?.buckets || DEFAULT_PENGUIN_CONFIG.buckets,
  });
}

const KIT_TEXT_FILES: ReadonlyArray<{ path: string; content: string }> = [
  { path: 'server/apex-db.mjs', content: APEX_DB_SERVER },
  { path: PENGUIN_SERVERLESS_PATH, content: APEX_DB_SERVERLESS },
  { path: 'src/apexDb.ts', content: APEX_DB_CLIENT },
  { path: PENGUIN_CONFIG_PATH, content: penguinConfigContent() },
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

/** Remove the Markdown fences and numbered line prefixes that generated files sometimes carry. */
function stripPackageJsonNoise(content: string): string {
  return content
    .replace(/^\s*```(?:json)?\s*/i, '')
    .replace(/\s*```\s*$/, '')
    .split(/\r?\n/)
    .map((line) => line.replace(/^\s*\d+[:.)-]\s*/, ''))
    .join('\n');
}

/** Return the first balanced JSON object, so trailing prose cannot crash the planner. */
function firstJsonObject(content: string): string | undefined {
  const start = content.indexOf('{');

  if (start < 0) {
    return undefined;
  }

  let depth = 0;
  let inString = false;
  let escaped = false;

  for (let index = start; index < content.length; index++) {
    const character = content[index];

    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (character === '\\') {
        escaped = true;
      } else if (character === '"') {
        inString = false;
      }

      continue;
    }

    if (character === '"') {
      inString = true;
    } else if (character === '{') {
      depth++;
    } else if (character === '}') {
      depth--;

      if (depth === 0) {
        return content.slice(start, index + 1);
      }
    }
  }

  return undefined;
}

function parsePackageJsonObject(content: string | undefined): { pkg: Record<string, unknown>; recovered: boolean } {
  const fallback = () => ({
    pkg: { name: 'apex-app', private: true, type: 'module' } as Record<string, unknown>,
    recovered: true,
  });

  if (!content?.trim()) {
    return { pkg: { name: 'apex-app', private: true, type: 'module' }, recovered: false };
  }

  const cleaned = stripPackageJsonNoise(content);
  const candidates = [content, cleaned, firstJsonObject(content), firstJsonObject(cleaned)];

  for (const candidate of candidates) {
    if (!candidate?.trim()) {
      continue;
    }

    try {
      const parsed: unknown = JSON.parse(candidate);

      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return { pkg: { ...(parsed as Record<string, unknown>) }, recovered: candidate !== content };
      }
    } catch {
      // Try the next recovery strategy before falling back to a valid package.
    }
  }

  return fallback();
}

function patchPackageJson(content: string | undefined) {
  const { pkg, recovered } = parsePackageJsonObject(content);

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
    recovered,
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

  const contentWithComment = prefix.includes('Penguin DB runtime state')
    ? prefix
    : `${prefix}\n\n# Penguin DB runtime state`;

  return {
    content: `${contentWithComment}\n${added.join('\n')}\n`,
    added: [...added],
  };
}

/** Compute the exact deterministic writes for the local database kit. */
export function planLocalDatabaseKit(files: ProjectFileMap, root = WORK_DIR, setup?: PenguinSetup): LocalDatabasePlan {
  const existing = new Set(existingRelativeFiles(files, root));
  const migrations = [...existing].filter((name) => name.startsWith('db/migrations/') && name.endsWith('.sql'));
  const writes: LocalDatabaseWrite[] = [];
  const preserved: string[] = [];

  for (const baseFile of KIT_TEXT_FILES) {
    const file =
      setup && baseFile.path === PENGUIN_CONFIG_PATH
        ? { path: baseFile.path, content: penguinConfigContent(setup) }
        : baseFile;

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
    packageJsonRecovered: patched.recovered,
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
  setup?: PenguinSetup;
}): Promise<LocalDatabaseKitResult> {
  const plan = planLocalDatabaseKit(options.files, options.root, options.setup);

  for (const write of plan.writes) {
    await options.writeFile(write.path, write.content);
  }

  return { ...plan, applied: true };
}
