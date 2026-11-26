import type { WebContainer } from '@webcontainer/api';
import { describe, expect, it, vi } from 'vitest';
import { ActionRunner } from './action-runner';
import type { BoltShell } from '~/utils/shell';

function createRunner(writeFile = vi.fn().mockResolvedValue(undefined)) {
  const webcontainer = {
    workdir: '/project',
    fs: {
      mkdir: vi.fn().mockResolvedValue(undefined),
      writeFile,
    },
  } as unknown as WebContainer;

  return {
    runner: new ActionRunner(Promise.resolve(webcontainer), () => ({}) as BoltShell),
    writeFile,
  };
}

describe('ActionRunner database actions', () => {
  it('writes a portable migration for review but never applies it', async () => {
    const { runner, writeFile } = createRunner();
    const onDatabaseAlert = vi.fn();
    const fetchSpy = vi.fn();

    runner.onDatabaseAlert = onDatabaseAlert;
    vi.stubGlobal('fetch', fetchSpy);

    const result = await runner.handleDatabaseAction({
      type: 'database',
      provider: 'neon',
      operation: 'migration',
      filePath: 'db/migration.sql',
      content: 'CREATE TABLE app.users (id integer primary key);',
    });

    expect(result).toEqual({ success: true, pending: true });
    expect(onDatabaseAlert).toHaveBeenCalledWith(
      expect.objectContaining({ provider: 'neon', operation: 'migration', source: 'database' }),
    );
    expect(writeFile).toHaveBeenCalledWith('db/migration.sql', 'CREATE TABLE app.users (id integer primary key);');
    expect(fetchSpy).not.toHaveBeenCalled();

    vi.unstubAllGlobals();
  });

  it('raises a review alert for queries without executing them', async () => {
    const { runner, writeFile } = createRunner();
    const onDatabaseAlert = vi.fn();
    const fetchSpy = vi.fn();

    runner.onDatabaseAlert = onDatabaseAlert;
    vi.stubGlobal('fetch', fetchSpy);

    const result = await runner.handleDatabaseAction({
      type: 'database',
      provider: 'mongodb',
      operation: 'collection',
      collection: 'users',
      content: '{"action":"findOne","database":"app","collection":"users"}',
    });

    expect(result).toEqual({ pending: true });
    expect(onDatabaseAlert).toHaveBeenCalledWith(
      expect.objectContaining({ provider: 'mongodb', operation: 'collection', source: 'database' }),
    );
    expect(writeFile).not.toHaveBeenCalled();
    expect(fetchSpy).not.toHaveBeenCalled();

    vi.unstubAllGlobals();
  });
});
