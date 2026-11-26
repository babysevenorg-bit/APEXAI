/*
 * Apex local database settings helpers.
 *
 * These helpers are pure so the Settings tab can describe the current project's
 * database without inventing URLs, credentials, or a second SQL console. Every
 * URL shown in the UI comes from a real, ready WebContainer preview.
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

export interface LocalDatabaseMigration {
  name: string;
  path: string;
}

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

function hasApexDatabaseScript(files: ProjectFileMap, root: string): boolean {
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

    return !!scripts && typeof scripts === 'object' && 'apex:db' in scripts;
  } catch {
    return false;
  }
}

/** Build API URLs only from a real, ready database preview. */
export function localDatabaseUrls(
  preview: PreviewInfo | undefined,
): Pick<LocalDatabaseSettingsState, 'viewerUrl' | 'apiBaseUrl' | 'healthUrl' | 'dumpUrl'> {
  if (!preview || preview.port !== APEX_DATABASE_PORT || !preview.ready) {
    return {};
  }

  const viewerUrl = databaseViewerUrl(preview);

  if (!viewerUrl) {
    return {};
  }

  const base = viewerUrl.replace(/\/$/, '');
  const apiBaseUrl = `${base}/api`;

  return {
    viewerUrl,
    apiBaseUrl,
    healthUrl: `${apiBaseUrl}/health`,
    dumpUrl: `${apiBaseUrl}/dump`,
  };
}

export function describeLocalDatabase(
  files: ProjectFileMap,
  previews: readonly PreviewInfo[] | undefined,
  root = WORK_DIR,
): LocalDatabaseSettingsState {
  const entries = fileEntries(files, root);
  const entryPaths = new Set(entries.map((entry) => entry.relativePath));
  const kitFiles = APEX_DATABASE_KIT_PATHS.filter((filePath) => entryPaths.has(filePath));

  const migrations = entries
    .filter((entry) => entry.relativePath.startsWith('db/migrations/') && entry.relativePath.endsWith('.sql'))
    .map((entry) => ({ name: path.basename(entry.relativePath), path: entry.absolutePath }))
    .sort((a, b) => a.name.localeCompare(b.name));

  const readyPreview = previews?.find((preview) => preview.port === APEX_DATABASE_PORT && preview.ready);
  const urls = localDatabaseUrls(readyPreview);
  const provisioned = entryPaths.has('server/apex-db.mjs') && hasApexDatabaseScript(files, root);

  return {
    provisioned,
    ready: !!urls.viewerUrl,
    ...urls,
    kitFiles,
    migrations,
    seedPath: entryPaths.has(APEX_DATABASE_SEED) ? path.join(root, APEX_DATABASE_SEED) : undefined,
    externalAccessEnabled: false,
    port: APEX_DATABASE_PORT,
    viewerPath: APEX_DATABASE_VIEWER_PATH,
    dataDirectory: '.apex-db/pgdata',
  };
}

/** Choose the next never-rewritten migration filename. */
export function nextMigrationPath(files: ProjectFileMap, root = WORK_DIR): string {
  const used = new Set(fileEntries(files, root).map((entry) => entry.relativePath));

  let highest = 0;

  for (const filePath of used) {
    const match = /^db\/migrations\/(\d{4,})_/.exec(filePath);

    if (match) {
      highest = Math.max(highest, Number(match[1]));
    }
  }

  const base = String(highest + 1).padStart(4, '0');

  for (let suffix = 0; suffix < 1000; suffix++) {
    const candidate = `db/migrations/${base}_new_table${suffix === 0 ? '' : `_${suffix + 1}`}.sql`;

    if (!used.has(candidate)) {
      return candidate;
    }
  }

  return `db/migrations/${base}_new_table_${Date.now()}.sql`;
}

export const NEW_MIGRATION_TEMPLATE = `-- Apex migration. Write portable Postgres SQL only.
-- Do not rewrite migrations that have already been applied.
CREATE TABLE IF NOT EXISTS new_table (
  id SERIAL PRIMARY KEY,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
`;

export const NEW_SEED_TEMPLATE = `-- Apex local database seed data. Apex applies this file once.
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
  status: 'Off — local preview only',
  detail:
    'Apex does not invent a public URL, API password, or token. When external access is enabled it will require an explicit opt-in and a server-held token; only a masked preview appears in Apex.',
  backend:
    'Local dev server first. Render and VPS adapters will use the same review-first database flow; no cloud credentials are stored in this tab.',
} as const;

export const LOCAL_DATABASE_MIGRATION_PATH = APEX_DATABASE_MIGRATION;
