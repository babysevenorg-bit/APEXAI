/*
 * Apex local database settings helpers.
 *
 * These helpers are pure so the Settings tab can describe the current project's
 * Supabase local database without inventing URLs, credentials, or a second SQL
 * console. Schema and query reads go through the Apex bridge, which holds the
 * server-only Postgres connection; the browser only sees relative API paths.
 */

import {
  APEX_DATABASE_KIT_PATHS,
  APEX_DATABASE_MIGRATION,
  APEX_DATABASE_PORT,
  APEX_DATABASE_SEED,
  APEX_DATABASE_VIEWER_PATH,
  type ProjectFileMap,
} from './localDatabaseKit';
import { databaseViewerUrl, type DatabaseViewerState } from '~/lib/stores/databaseViewer';
import type { PreviewInfo } from '~/lib/stores/previews';
import { WORK_DIR } from '~/utils/constants';
import { path } from '~/utils/path';

/** Same-origin prefix the bridge exposes; Vite proxies it in dev. */
export const APEX_DATABASE_API_BASE = '/apex-api/database';

export interface LocalDatabaseMigration {
  name: string;
  path: string;
}

export interface ApexDatabaseSchemaColumn {
  name: string;
  dataType: string;
  isNullable: boolean;
  isPrimaryKey: boolean;
  columnDefault: string | null;
  foreignKeys: Array<{ table: string; column: string; constraint: string }>;
}

export interface ApexDatabaseSchemaTable {
  name: string;
  columns: ApexDatabaseSchemaColumn[];
}

/** The Supabase-style surface Apex exposes. Only the implemented areas are marked live. */
export const DATABASE_CONSOLE_AREAS = [
  {
    id: 'table-editor',
    label: 'Table editor',
    status: 'live',
    detail: 'Browse the real public schema and relationships read from Supabase Postgres.',
  },
  {
    id: 'sql-editor',
    label: 'SQL editor',
    status: 'live',
    detail: 'One read-only statement at a time against the host Supabase database.',
  },
  {
    id: 'erd',
    label: 'Relationships / ERD',
    status: 'live',
    detail: 'Tables, primary keys and foreign-key links read from the live schema.',
  },
  {
    id: 'auth',
    label: 'Auth / users',
    status: 'connectable',
    detail: 'Supabase Auth is part of the local stack; Apex does not invent user data.',
  },
  {
    id: 'storage',
    label: 'Storage buckets',
    status: 'connectable',
    detail: 'Supabase Storage is part of the local stack; bucket management stays in Studio.',
  },
  {
    id: 'functions',
    label: 'Edge functions',
    status: 'connectable',
    detail: 'Supabase Edge Functions are supported; Apex does not invent endpoints.',
  },
  {
    id: 'settings',
    label: 'Settings & backups',
    status: 'live',
    detail: 'Project migrations, seed data and the Supabase CLI commands for this stack.',
  },
] as const;

export interface LocalDatabaseSettingsState {
  provisioned: boolean;
  ready: boolean;
  viewerUrl?: string;
  apiBaseUrl?: string;
  healthUrl?: string;
  dumpUrl?: string;
  kitFiles: string[];
  migrations: LocalDatabaseMigration[];
  seedPath?: string;

  /** External access is opt-in and disabled until a backend adapter is configured. */
  externalAccessEnabled: false;
  port: number;
  viewerPath: string;
  dataDirectory: string;
}

function fileEntries(files: ProjectFileMap, root: string) {
  const prefix = `${root}/`;

  return Object.entries(files).flatMap(([absolutePath, entry]) => {
    if (entry?.type !== 'file' || !absolutePath.startsWith(prefix)) {
      return [];
    }

    return [{ absolutePath, relativePath: absolutePath.slice(prefix.length) }];
  });
}

function hasSupabaseScript(files: ProjectFileMap, root: string): boolean {
  const entry = files[path.join(root, 'package.json')];

  if (entry?.type !== 'file' || entry.isBinary || !entry.content) {
    return false;
  }

  try {
    const parsed: unknown = JSON.parse(entry.content);

    if (!parsed || typeof parsed !== 'object') {
      return false;
    }

    const scripts = (parsed as { scripts?: unknown }).scripts;

    return (
      !!scripts && typeof scripts === 'object' && Object.keys(scripts).some((name) => name.startsWith('supabase:'))
    );
  } catch {
    return false;
  }
}

/**
 * The bridge URL is relative on purpose. The bridge owns the Postgres
 * connection string, so no database URL or credential reaches the browser.
 */
export function localDatabaseUrls(
  _preview?: PreviewInfo,
): Pick<LocalDatabaseSettingsState, 'viewerUrl' | 'apiBaseUrl' | 'healthUrl' | 'dumpUrl'> {
  return {
    viewerUrl: APEX_DATABASE_VIEWER_PATH,
    apiBaseUrl: APEX_DATABASE_API_BASE,
    healthUrl: `${APEX_DATABASE_API_BASE}/health`,
  };
}

/** Fetch a JSON endpoint from the Apex bridge. Preview arguments are ignored. */
export async function fetchLocalDatabaseApi<T>(
  _previews: readonly PreviewInfo[] | undefined,
  endpoint: '/schema' | '/query',
  init?: RequestInit,
): Promise<T> {
  const readJson = async (response: Response): Promise<T> => {
    let body: T & { error?: string };

    try {
      body = (await response.json()) as T & { error?: string };
    } catch {
      throw new Error('Apex database returned an invalid response.');
    }

    if (!response.ok || body.error) {
      throw new Error(body.error || `Apex database request failed (${response.status}).`);
    }

    return body;
  };

  let response: Response;

  try {
    response = await fetch(`${APEX_DATABASE_API_BASE}${endpoint}`, init);
  } catch {
    throw new Error(
      'Could not reach the Apex bridge. Start it with pnpm dev:all, then run "npx supabase start" on the host.',
    );
  }

  return readJson(response);
}

export function describeLocalDatabase(
  files: ProjectFileMap,
  previews: readonly PreviewInfo[] | undefined,
  root = WORK_DIR,
  hostReady = false,
): LocalDatabaseSettingsState {
  const entries = fileEntries(files, root);
  const entryPaths = new Set(entries.map((entry) => entry.relativePath));
  const kitFiles = APEX_DATABASE_KIT_PATHS.filter((filePath) => entryPaths.has(filePath));

  const migrations = entries
    .filter((entry) => entry.relativePath.startsWith('supabase/migrations/') && entry.relativePath.endsWith('.sql'))
    .map((entry) => ({ name: path.basename(entry.relativePath), path: entry.absolutePath }))
    .sort((a, b) => a.name.localeCompare(b.name));

  const provisioned =
    entryPaths.has('supabase/config.toml') && (hasSupabaseScript(files, root) || entryPaths.has(APEX_DATABASE_SEED));

  const urls = provisioned ? localDatabaseUrls(previews?.find((preview) => preview.ready)) : {};

  return {
    provisioned,
    ready: provisioned && hostReady,
    ...urls,
    kitFiles,
    migrations,
    seedPath: entryPaths.has(APEX_DATABASE_SEED) ? path.join(root, APEX_DATABASE_SEED) : undefined,
    externalAccessEnabled: false,
    port: APEX_DATABASE_PORT,
    viewerPath: APEX_DATABASE_VIEWER_PATH,
    dataDirectory: 'supabase/.temp',
  };
}

/** Choose the next never-rewritten Supabase migration filename. */
export function nextMigrationPath(files: ProjectFileMap, root = WORK_DIR): string {
  const used = new Set(fileEntries(files, root).map((entry) => entry.relativePath));

  let highest = 0;

  for (const filePath of used) {
    const match = /^supabase\/migrations\/(\d{4,})_/.exec(filePath);

    if (match) {
      highest = Math.max(highest, Number(match[1]));
    }
  }

  const base = String(highest + 1).padStart(4, '0');

  for (let suffix = 0; suffix < 1000; suffix++) {
    const candidate = `supabase/migrations/${base}_new_table${suffix === 0 ? '' : `_${suffix + 1}`}.sql`;

    if (!used.has(candidate)) {
      return candidate;
    }
  }

  return `supabase/migrations/${base}_new_table_${Date.now()}.sql`;
}

export const NEW_MIGRATION_TEMPLATE = `-- Apex migration. Write portable Postgres SQL only.
-- Do not rewrite migrations that have already been applied.
CREATE TABLE IF NOT EXISTS new_table (
  id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
`;

export const NEW_SEED_TEMPLATE = `-- Apex local database seed data. Supabase applies this on "npx supabase db reset".
-- Use portable INSERT ... ON CONFLICT statements so it is safe to rerun.
`;

export function isDatabaseViewerState(value: unknown): value is DatabaseViewerState {
  if (!value || typeof value !== 'object') {
    return false;
  }

  const state = value as Partial<DatabaseViewerState>;

  return typeof state.url === 'string' && state.url.length > 0 && state.port === APEX_DATABASE_PORT;
}

export const EXTERNAL_ACCESS_COPY = {
  status: 'Off — local host only',
  detail:
    'Apex does not invent a public URL, API password, or token. Supabase local listens on the host by default; when external access is enabled it will require an explicit opt-in and a server-held token, and only a masked preview appears in Apex.',
  backend:
    'Supabase local first. Render and VPS adapters will use the same review-first database flow; no cloud credentials are stored in this tab.',
} as const;

export const LOCAL_DATABASE_MIGRATION_PATH = APEX_DATABASE_MIGRATION;

/** Resolve the viewer URL for UI consumers without requiring a preview. */
export function currentDatabaseViewerUrl(preview?: PreviewInfo): string | undefined {
  return databaseViewerUrl(preview);
}
