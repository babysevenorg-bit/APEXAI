import { describe, expect, it } from 'vitest';
import { getAllChats } from './chats';
import { getAll, getMessagesByIdRaw, getSnapshot } from './db';

interface FakeRecord {
  values: Map<string, unknown>;
  errors: Map<string, DOMException>;
}

function createLargeValueError() {
  return Object.assign(new Error('Failed to read large IndexedDB value'), { name: 'UnknownError' }) as DOMException;
}

function deferredRequest<T>(value: T | undefined, error?: DOMException) {
  const request = {} as IDBRequest<T>;
  const mutable = request as unknown as { error?: DOMException; result?: T };

  queueMicrotask(() => {
    if (error) {
      mutable.error = error;
      request.onerror?.({ target: request } as unknown as Event);
    } else {
      mutable.result = value as T;
      request.onsuccess?.({ target: request } as unknown as Event);
    }
  });

  return request;
}

function keyCursorRequest(keys: string[]) {
  const request = {} as IDBRequest<IDBCursor>;
  const mutable = request as unknown as { result?: IDBCursor | null };

  let index = 0;

  const emit = () => {
    if (index >= keys.length) {
      mutable.result = null;
      request.onsuccess?.({ target: request } as unknown as Event);

      return;
    }

    const key = keys[index++];

    mutable.result = {
      key,
      continue: () => queueMicrotask(emit),
    } as unknown as IDBCursor;
    request.onsuccess?.({ target: request } as unknown as Event);
  };

  queueMicrotask(emit);

  return request;
}

function createFakeDatabase(records: { chats?: FakeRecord; snapshots?: FakeRecord }) {
  const stores = new Map<string, FakeRecord>([
    ['chats', records.chats ?? { values: new Map(), errors: new Map() }],
    ['snapshots', records.snapshots ?? { values: new Map(), errors: new Map() }],
  ]);

  const objectStore = (name: string) => {
    const record = stores.get(name)!;

    return {
      get: (key: IDBValidKey) => deferredRequest(record.values.get(String(key)), record.errors.get(String(key))),
      openKeyCursor: () => keyCursorRequest([...record.values.keys(), ...record.errors.keys()]),
      index: () => ({
        get: (key: IDBValidKey) => deferredRequest(record.values.get(String(key)), record.errors.get(String(key))),
        openKeyCursor: () => keyCursorRequest([...record.values.keys(), ...record.errors.keys()]),
      }),
    };
  };

  return {
    name: 'boltHistory',
    version: 2,
    transaction: () => ({ objectStore }),
  } as unknown as IDBDatabase;
}

describe('large IndexedDB value recovery', () => {
  const goodChat: any = {
    id: '1',
    messages: [{ id: 'm1', role: 'user', parts: [{ type: 'text', text: 'hello' }] }],
    timestamp: '2026-01-01T00:00:00.000Z',
  };

  it('getAll and getAllChats skip a damaged large-value record', async () => {
    const db = createFakeDatabase({
      chats: {
        values: new Map([
          ['1', goodChat],
          ['2', { id: '2', messages: [] }],
        ]),
        errors: new Map([['2', createLargeValueError()]]),
      },
    });

    expect(await getAll(db)).toEqual([goodChat]);
    expect(await getAllChats(db)).toEqual([goodChat]);
  });

  it('single chat and snapshot reads degrade to undefined', async () => {
    const db = createFakeDatabase({
      chats: { values: new Map(), errors: new Map([['25', createLargeValueError()]]) },
      snapshots: { values: new Map(), errors: new Map([['25', createLargeValueError()]]) },
    });

    await expect(getMessagesByIdRaw(db, '25')).resolves.toBeUndefined();
    await expect(getSnapshot(db, '25')).resolves.toBeUndefined();
  });

  it('still rejects ordinary IndexedDB failures', async () => {
    const db = createFakeDatabase({
      chats: { values: new Map(), errors: new Map([['9', new DOMException('ConstraintError')]]) },
    });

    await expect(getMessagesByIdRaw(db, '9')).rejects.toBeInstanceOf(DOMException);
  });
});
