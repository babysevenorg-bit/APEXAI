import type { UIMessage } from 'ai';
import { describe, expect, it } from 'vitest';
import { compactMessagesForStorage, filterSnapshotFilesForStorage } from './storageBudget';

describe('storageBudget', () => {
  it('trims oversized text and tool payloads without mutating live messages', () => {
    const messages = [
      {
        id: 'assistant-1',
        role: 'assistant',
        parts: [
          { type: 'text', text: 'A'.repeat(40_000) },
          {
            type: 'tool-project_write_file',
            toolCallId: 'call-1',
            state: 'result',
            input: { path: 'src/App.tsx', content: 'B'.repeat(40_000) },
            output: { ok: true },
          },
        ],
      },
    ] as unknown as UIMessage[];

    const stored = compactMessagesForStorage(messages);

    expect(stored[0].id).toBe('assistant-1');
    expect(stored[0].parts?.[0]).toMatchObject({ type: 'text' });
    expect((stored[0].parts?.[0] as { text: string }).text.length).toBeLessThan(20_000);
    expect((stored[0].parts?.[1] as { input: { path: string; content: string } }).input.path).toBe('src/App.tsx');
    expect((stored[0].parts?.[1] as { input: { content: string } }).input.content.length).toBeLessThan(20_000);
    expect((messages[0].parts?.[0] as { text: string }).text).toHaveLength(40_000);
  });

  it('leaves small messages unchanged', () => {
    const messages = [
      { id: 'user-1', role: 'user', parts: [{ type: 'text', text: 'Build a clock' }] },
    ] as unknown as UIMessage[];

    expect(compactMessagesForStorage(messages)).toEqual(messages);
  });

  it('omits regenerable build output and local database state from snapshots', () => {
    const files = {
      '/home/project/src/App.tsx': { type: 'file', content: 'export default () => null;', isBinary: false },
      '/home/project/package-lock.json': { type: 'file', content: '{}', isBinary: false },
      '/home/project/dist/assets/index.js': { type: 'file', content: 'built', isBinary: false },
      '/home/project/.apex-db/pgdata/PG_VERSION': { type: 'file', content: '16', isBinary: false },
      '/home/project/node_modules/pkg/index.js': { type: 'file', content: 'vendor', isBinary: false },
    } as any;

    const stored = filterSnapshotFilesForStorage(files);

    expect(Object.keys(stored)).toEqual(['/home/project/src/App.tsx']);
    expect(files['/home/project/dist/assets/index.js']).toBeDefined();
  });
});
