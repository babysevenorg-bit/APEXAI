import { describe, expect, it, vi } from 'vitest';
import { APEX_DATABASE_PORT, APEX_DATABASE_SEED, type ProjectFileMap } from './localDatabaseKit';
import {
  DATABASE_CONSOLE_AREAS,
  describeLocalDatabase,
  EXTERNAL_ACCESS_COPY,
  fetchLocalDatabaseApi,
  localDatabaseUrls,
  nextMigrationPath,
} from './localDatabaseSettings';
import { WORK_DIR } from '~/utils/constants';
import { path } from '~/utils/path';

function projectFile(relative: string, content: string): ProjectFileMap {
  return { [path.join(WORK_DIR, relative)]: { type: 'file', content, isBinary: false } };
}

describe('localDatabaseSettings', () => {
  it('reports an unprovisioned project as local-only with no invented URLs', () => {
    const state = describeLocalDatabase({}, undefined);

    expect(state.provisioned).toBe(false);
    expect(state.ready).toBe(false);
    expect(state.viewerUrl).toBeUndefined();
    expect(state.apiBaseUrl).toBeUndefined();
    expect(state.externalAccessEnabled).toBe(false);
    expect(state.port).toBe(APEX_DATABASE_PORT);
  });

  it('exposes the Studio URL and bridge endpoints without a preview', () => {
    expect(localDatabaseUrls()).toEqual({
      viewerUrl: 'http://localhost:54323',
      apiBaseUrl: '/apex-api/database',
      healthUrl: '/apex-api/database/health',
    });
  });

  it('inventories Supabase kit files, migrations and seed from the current project', () => {
    const files: ProjectFileMap = {
      ...projectFile('supabase/config.toml', 'project_id = "apex-app"\n'),
      ...projectFile('package.json', JSON.stringify({ scripts: { 'supabase:start': 'npx supabase start' } })),
      ...projectFile('supabase/migrations/0002_custom.sql', 'CREATE TABLE custom (id INT);\n'),
      ...projectFile(APEX_DATABASE_SEED, 'INSERT INTO custom VALUES (1);\n'),
    };

    const state = describeLocalDatabase(files, undefined, WORK_DIR, true);

    expect(state.provisioned).toBe(true);
    expect(state.ready).toBe(true);
    expect(state.kitFiles).toContain('supabase/config.toml');
    expect(state.migrations.map((migration) => migration.name)).toEqual(['0002_custom.sql']);
    expect(state.seedPath).toBe(path.join(WORK_DIR, APEX_DATABASE_SEED));
    expect(state.viewerUrl).toBe('http://localhost:54323');
  });

  it('does not treat a project without supabase/config.toml as provisioned', () => {
    const state = describeLocalDatabase(projectFile('supabase/seed.sql', 'select 1;\n'), undefined);

    expect(state.provisioned).toBe(false);
    expect(state.ready).toBe(false);
  });

  it('reports the kit as not ready until the host stack answers', () => {
    const files: ProjectFileMap = {
      ...projectFile('supabase/config.toml', 'project_id = "apex-app"\n'),
      ...projectFile('package.json', JSON.stringify({ scripts: { 'supabase:start': 'npx supabase start' } })),
    };

    expect(describeLocalDatabase(files, undefined).ready).toBe(false);
    expect(describeLocalDatabase(files, undefined, WORK_DIR, true).ready).toBe(true);
  });

  it('chooses the next numbered Supabase migration without rewriting existing files', () => {
    const files: ProjectFileMap = {
      ...projectFile('supabase/migrations/0001_init.sql', '-- init\n'),
      ...projectFile('supabase/migrations/0002_profile.sql', '-- profile\n'),
    };

    expect(nextMigrationPath(files)).toBe('supabase/migrations/0003_new_table.sql');
    expect(nextMigrationPath({})).toBe('supabase/migrations/0001_new_table.sql');
  });

  it('keeps external access explicitly off and secret-free', () => {
    expect(EXTERNAL_ACCESS_COPY.status).toContain('Off');
    expect(EXTERNAL_ACCESS_COPY.detail).toContain('server-held token');

    const json = JSON.stringify(describeLocalDatabase({}, undefined));

    expect(json).not.toMatch(/nvapi-[A-Za-z0-9_-]+/);
    expect(json).not.toMatch(/password/i);
    expect(json).not.toMatch(/api[_-]?key/i);
  });

  it('describes every console area without pretending deferred areas are implemented', () => {
    const ids = DATABASE_CONSOLE_AREAS.map((area) => area.id);

    expect(ids).toEqual(['table-editor', 'sql-editor', 'erd', 'auth', 'storage', 'functions', 'settings']);
    expect(DATABASE_CONSOLE_AREAS.filter((area) => area.status === 'live').map((area) => area.id)).toEqual([
      'table-editor',
      'sql-editor',
      'erd',
      'settings',
    ]);
    expect(DATABASE_CONSOLE_AREAS.filter((area) => area.status === 'connectable').map((area) => area.id)).toEqual([
      'auth',
      'storage',
      'functions',
    ]);
    expect(DATABASE_CONSOLE_AREAS.find((area) => area.id === 'storage')?.detail).toContain('Supabase Storage');
  });

  it('calls the Apex bridge for schema reads', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      status: 200,
      ok: true,
      json: async () => ({ tables: [{ name: 'items', columns: [] }] }),
    });
    vi.stubGlobal('fetch', fetchMock);

    try {
      const body = await fetchLocalDatabaseApi<{ tables: Array<{ name: string }> }>(undefined, '/schema');

      expect(body.tables[0].name).toBe('items');
      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(fetchMock.mock.calls[0][0]).toBe('/apex-api/database/schema');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('surfaces the bridge error message instead of inventing data', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      status: 503,
      ok: false,
      json: async () => ({ error: 'Supabase local is not running. Start it on the host with npx supabase start.' }),
    });
    vi.stubGlobal('fetch', fetchMock);

    try {
      await expect(fetchLocalDatabaseApi(undefined, '/schema')).rejects.toThrow('not running');
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
