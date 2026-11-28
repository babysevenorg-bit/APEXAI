/**
 * Chromium/Electron wraps large IndexedDB values in external blob files. When
 * one of those files is missing or unreadable, the request rejects with a
 * deliberately generic DOMException. Recognising it lets Apex skip the damaged
 * record instead of blaming the model or aborting an unrelated chat load.
 */
const LARGE_VALUE_NAMES = new Set(['UnknownError', 'DataError', 'NotReadableError']);

export function isLargeValueIdbError(error: unknown): boolean {
  if (!error || typeof error !== 'object') {
    return false;
  }

  const { name, message } = error as { name?: unknown; message?: unknown };

  if (typeof name === 'string' && LARGE_VALUE_NAMES.has(name)) {
    return true;
  }

  return typeof message === 'string' && /large (?:indexeddb )?value/i.test(message);
}

export function formatPersistenceError(error: unknown): string {
  if (isLargeValueIdbError(error)) {
    return 'Apex found damaged saved chat data and skipped that record. Start a new chat if this one cannot be opened.';
  }

  return error instanceof Error ? error.message : 'Unknown error';
}
