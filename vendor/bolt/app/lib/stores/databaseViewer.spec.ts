import { beforeEach, describe, expect, it } from 'vitest';
import {
  closeDatabaseViewer,
  databaseViewerAtom,
  databaseViewerUrl,
  openDatabaseViewer,
  selectReadyDatabasePreview,
} from './databaseViewer';
import type { PreviewInfo } from './previews';

const readyDatabase: PreviewInfo = {
  port: 5544,
  ready: true,
  baseUrl: 'https://abc123.local-credentialless.webcontainer-api.io/',
};

describe('database viewer store', () => {
  beforeEach(() => {
    closeDatabaseViewer();
  });

  it('selects only a ready preview on the Apex database port', () => {
    expect(selectReadyDatabasePreview([{ ...readyDatabase, port: 5173 }, readyDatabase])).toBe(readyDatabase);
    expect(selectReadyDatabasePreview([{ ...readyDatabase, ready: false }])).toBeUndefined();
    expect(selectReadyDatabasePreview(undefined)).toBeUndefined();
  });

  it('builds a safe viewer URL from the preview base URL', () => {
    expect(databaseViewerUrl(readyDatabase)).toBe('https://abc123.local-credentialless.webcontainer-api.io/_apex/db');
    expect(databaseViewerUrl({ ...readyDatabase, baseUrl: 'not a url' })).toBeUndefined();
    expect(databaseViewerUrl({ ...readyDatabase, baseUrl: 'javascript:alert(1)' })).toBeUndefined();
  });

  it('opens the popup from a ready database preview and closes it', () => {
    expect(openDatabaseViewer([readyDatabase])).toEqual({
      url: 'https://abc123.local-credentialless.webcontainer-api.io/_apex/db',
      port: 5544,
    });
    expect(databaseViewerAtom.get()).toMatchObject({ port: 5544 });

    closeDatabaseViewer();
    expect(databaseViewerAtom.get()).toBeNull();
  });

  it('does not open the popup without a ready database preview', () => {
    expect(openDatabaseViewer([{ ...readyDatabase, ready: false }])).toBeUndefined();
    expect(openDatabaseViewer([{ ...readyDatabase, port: 5173 }])).toBeUndefined();
    expect(databaseViewerAtom.get()).toBeNull();
  });
});
