import { atom } from 'nanostores';
import type { PreviewInfo } from './previews';
import { APEX_DATABASE_PORT, APEX_DATABASE_VIEWER_PATH } from '~/lib/runtime/localDatabaseKit';

export interface DatabaseViewerState {
  url: string;
  port: number;
}

/** Apex opens this popup only from a real, ready preview on the database port. */
export const databaseViewerAtom = atom<DatabaseViewerState | null>(null);

export function selectReadyDatabasePreview(previews: readonly PreviewInfo[] | undefined): PreviewInfo | undefined {
  return previews?.find((preview) => preview.port === APEX_DATABASE_PORT && preview.ready && !!preview.baseUrl);
}

/** Build the app-owned viewer URL without trusting arbitrary preview strings. */
export function databaseViewerUrl(preview: PreviewInfo): string | undefined {
  try {
    const url = new URL(APEX_DATABASE_VIEWER_PATH, preview.baseUrl);

    if (url.protocol !== 'http:' && url.protocol !== 'https:') {
      return undefined;
    }

    return url.toString();
  } catch {
    return undefined;
  }
}

export function openDatabaseViewer(previews: readonly PreviewInfo[] | undefined): DatabaseViewerState | undefined {
  const preview = selectReadyDatabasePreview(previews);

  if (!preview) {
    return undefined;
  }

  const url = databaseViewerUrl(preview);

  if (!url) {
    return undefined;
  }

  const state = { url, port: APEX_DATABASE_PORT };
  databaseViewerAtom.set(state);

  return state;
}

export function closeDatabaseViewer() {
  databaseViewerAtom.set(null);
}
