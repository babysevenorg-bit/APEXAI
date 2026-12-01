import { atom } from 'nanostores';
import type { PreviewInfo } from './previews';
import { APEX_DATABASE_PORT, APEX_DATABASE_VIEWER_PATH } from '~/lib/runtime/localDatabaseKit';

export interface DatabaseViewerState {
  url: string;
  port: number;
}

/** Native tab state for the database UI (Supabase Studio or a legacy preview viewer). */
export const databaseViewerAtom = atom<DatabaseViewerState | null>(null);

/** Legacy helper kept for callers that still hold a ready preview list. */
export function selectReadyDatabasePreview(previews: readonly PreviewInfo[] | undefined): PreviewInfo | undefined {
  return previews?.find((preview) => preview.port === APEX_DATABASE_PORT && preview.ready && !!preview.baseUrl);
}

function normalizeViewerUrl(value: string): string | undefined {
  try {
    const url = new URL(value);

    if (url.protocol !== 'http:' && url.protocol !== 'https:') {
      return undefined;
    }

    return url.toString();
  } catch {
    return undefined;
  }
}

/**
 * Resolve the database viewer URL. Supabase Studio is an absolute URL; a legacy
 * kit may still provide a path relative to a ready preview.
 */
export function databaseViewerUrl(preview?: PreviewInfo): string | undefined {
  const absolute = normalizeViewerUrl(APEX_DATABASE_VIEWER_PATH);

  if (absolute) {
    return absolute;
  }

  if (!preview?.baseUrl) {
    return undefined;
  }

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
  const url = databaseViewerUrl(preview);

  if (!url) {
    return undefined;
  }

  const state = { url, port: preview?.port ?? APEX_DATABASE_PORT };
  databaseViewerAtom.set(state);

  return state;
}

export function closeDatabaseViewer() {
  databaseViewerAtom.set(null);
}
