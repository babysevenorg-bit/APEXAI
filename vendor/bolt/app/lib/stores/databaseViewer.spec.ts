import { beforeEach, describe, expect, it } from 'vitest';
import {
  closeDatabaseViewer,
  databaseViewerAtom,
  databaseViewerUrl,
  openDatabaseViewer,
  selectReadyDatabasePreview,
} from './databaseViewer';
import type { PreviewInfo } from './previews';
import { APEX_DATABASE_PORT } from '~/lib/runtime/localDatabaseKit';

const readyDatabase: PreviewInfo = {
  port: APEX_DATABASE_PORT,
  ready: true,
  baseUrl: 'https://abc123.local-credentialless.webcontainer-api.io/',
};

describe('database viewer store', () => {
  beforeEach(() => {
    closeDatabaseViewer();
  });

  it('still selects a ready legacy preview on the database API port', () => {
    expect(selectReadyDatabasePreview([{ ...readyDatabase, port: 5173 }, readyDatabase])).toBe(readyDatabase);
    expect(selectReadyDatabasePreview([{ ...readyDatabase, ready: false }])).toBeUndefined();
    expect(selectReadyDatabasePreview(undefined)).toBeUndefined();
  });

  it('resolves Supabase Studio as an absolute URL without a preview', () => {
    expect(databaseViewerUrl()).toBe('http://localhost:54323/');
    expect(databaseViewerUrl(readyDatabase)).toBe('http://localhost:54323/');
  });

  it('opens Studio from any state and closes it', () => {
    expect(openDatabaseViewer([])).toEqual({ url: 'http://localhost:54323/', port: APEX_DATABASE_PORT });
    expect(databaseViewerAtom.get()).toMatchObject({ port: APEX_DATABASE_PORT });

    closeDatabaseViewer();
    expect(databaseViewerAtom.get()).toBeNull();
  });
});
