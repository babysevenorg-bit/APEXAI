import { describe, expect, it, vi } from 'vitest';
import { StreamingMessageParser, type ActionCallbackData } from './message-parser';

function parseAction(tagAttributes: string, content: string) {
  const onActionClose = vi.fn();
  const parser = new StreamingMessageParser({ callbacks: { onActionClose } });

  parser.parse(
    'message-1',
    `<boltArtifact id="artifact-1" title="Database"><boltAction ${tagAttributes}>${content}</boltAction></boltArtifact>`,
  );

  expect(onActionClose).toHaveBeenCalledTimes(1);

  return (onActionClose.mock.calls[0][0] as ActionCallbackData).action;
}

describe('database action parsing', () => {
  it('parses a Neon migration with a portable file path', () => {
    const action = parseAction(
      'type="database" provider="neon" operation="migration" filePath="db/001_init.sql" apiKey="raw-secret"',
      'CREATE TABLE users (id integer);',
    );

    expect(action).toMatchObject({
      type: 'database',
      provider: 'neon',
      operation: 'migration',
      filePath: 'db/001_init.sql',
      content: 'CREATE TABLE users (id integer);',
    });
    expect(action).not.toHaveProperty('apiKey');
  });

  it('parses MongoDB collection operations and preserves legacy Supabase tags', () => {
    expect(
      parseAction(
        'type="database" provider="mongodb" operation="collection" collection="users"',
        '{"action":"findOne"}',
      ),
    ).toMatchObject({ type: 'database', provider: 'mongodb', operation: 'collection', collection: 'users' });

    expect(parseAction('type="supabase" operation="query"', 'select 1;')).toMatchObject({
      type: 'supabase',
      operation: 'query',
    });
  });

  it('rejects invalid providers, operations and migrations without a file path', () => {
    expect(() => parseAction('type="database" provider="mysql" operation="query"', 'select 1;')).toThrow(
      /Invalid database provider/,
    );
    expect(() => parseAction('type="database" provider="neon" operation="drop"', 'select 1;')).toThrow(
      /Invalid database operation/,
    );
    expect(() => parseAction('type="database" provider="neon" operation="migration"', 'select 1;')).toThrow(
      /migration requires a filePath/i,
    );
  });
});
