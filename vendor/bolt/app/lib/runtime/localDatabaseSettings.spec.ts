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

const readyPreview = {
  port: APEX_DATABASE_PORT,
  ready: true,
  baseUrl: 'https://example.local-credentialless.webcontainer-api.io/',
};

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

  it('builds viewer, health and dump URLs only from a ready database preview', () => {
    const state = describeLocalDatabase({}, [readyPreview]);

    expect(state.viewerUrl).toBe('https://example.local-credentialless.webcontainer-api.io/_apex/db');
    expect(state.healthUrl).toBe('https://example.local-credentialless.webcontainer-api.io/_apex/db/api/health');
    expect(state.dumpUrl).toBe('https://example.local-credentialless.webcontainer-api.io/_apex/db/api/dump');
  });

  it('ignores stale or wrong-port previews', () => {
    expect(localDatabaseUrls({ port: 5173, ready: true, baseUrl: readyPreview.baseUrl })).toEqual({});
    expect(localDatabaseUrls({ port: APEX_DATABASE_PORT, ready: false, baseUrl: readyPreview.baseUrl })).toEqual({});
  });

  it('inventories kit files, migrations and seed from the current project', () => {
    const files: ProjectFileMap = {
      ...projectFile('server/apex-db.mjs', 'console.log("db");\n'),
      ...projectFile('package.json', JSON.stringify({ scripts: { 'apex:db': 'node server/apex-db.mjs' } })),
      ...projectFile('db/migrations/0002_custom.sql', 'CREATE TABLE custom (id INT);\n'),
      ...projectFile(APEX_DATABASE_SEED, 'INSERT INTO custom VALUES (1);\n'),
    };

    const state = describeLocalDatabase(files, undefined);

    expect(state.provisioned).toBe(true);
    expect(state.kitFiles).toContain('server/apex-db.mjs');
    expect(state.migrations.map((migration) => migration.name)).toEqual(['0002_custom.sql']);
    expect(state.seedPath).toBe(path.join(WORK_DIR, APEX_DATABASE_SEED));
  });

  it('does not treat a package without the apex:db script as provisioned', () => {
    const state = describeLocalDatabase(projectFile('server/apex-db.mjs', 'console.log("db");\n'), undefined);

    expect(state.provisioned).toBe(false);
  });

  it('chooses the next numbered migration without rewriting existing files', () => {
    const files: ProjectFileMap = {
      ...projectFile('db/migrations/0001_init.sql', '-- init\n'),
      ...projectFile('db/migrations/0002_profile.sql', '-- profile\n'),
    };

    expect(nextMigrationPath(files)).toBe('db/migrations/0003_new_table.sql');
    expect(nextMigrationPath({})).toBe('db/migrations/0001_new_table.sql');
  });

  it('keeps external access explicitly off and secret-free', () => {
    expect(EXTERNAL_ACCESS_COPY.status).toContain('Off');
    expect(EXTERNAL_ACCESS_COPY.detail).toContain('server-held token');

    const json = JSON.stringify(describeLocalDatabase({}, [readyPreview]));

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
      'storage',
      'settings',
    ]);
    expect(DATABASE_CONSOLE_AREAS.filter((area) => area.status === 'connectable').map((area) => area.id)).toEqual([
      'auth',
      'functions',
    ]);
    expect(DATABASE_CONSOLE_AREAS.find((area) => area.id === 'storage')?.detail).toContain('penguin_buckets');
  });

  it('prefers the same-origin Apex proxy for the ready preview API', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      status: 200,
      ok: true,
      json: async () => ({ tables: [{ name: 'apex_notes', columns: [] }] }),
    });
    vi.stubGlobal('fetch', fetchMock);

    try {
      const body = await fetchLocalDatabaseApi<{ tables: Array<{ name: string }> }>([readyPreview], '/schema');

      expect(body.tables[0].name).toBe('apex_notes');
      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(fetchMock.mock.calls[0][0]).toContain('/apex-api/local-db?');
      expect(fetchMock.mock.calls[0][0]).toContain('path=%2Fschema');
      expect(fetchMock.mock.calls[0][0]).not.toContain('localhost:3001');

      await expect(fetchLocalDatabaseApi(undefined, '/schema')).rejects.toThrow('not ready');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('falls back to the real preview URL when no Apex proxy exists', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({ status: 404, ok: false, json: async () => ({ error: 'not found' }) })
      .mockResolvedValueOnce({
        status: 200,
        ok: true,
        json: async () => ({ tables: [{ name: 'apex_notes', columns: [] }] }),
      });
    vi.stubGlobal('fetch', fetchMock);

    try {
      const body = await fetchLocalDatabaseApi<{ tables: Array<{ name: string }> }>([readyPreview], '/schema');

      expect(body.tables[0].name).toBe('apex_notes');
      expect(fetchMock).toHaveBeenCalledTimes(2);
      expect(fetchMock.mock.calls[1][0]).toBe(
        'https://example.local-credentialless.webcontainer-api.io/_apex/db/api/schema',
      );
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
