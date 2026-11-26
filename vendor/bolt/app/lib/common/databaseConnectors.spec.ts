import { describe, expect, it } from 'vitest';
import {
  assertDatabaseWriteAllowed,
  destructiveMongoReason,
  destructiveSqlReason,
  maskConnectionString,
  toPublicDatabaseStatus,
  validateDatabaseCredentialInput,
} from './databaseConnectors';

describe('database connector contracts', () => {
  const raw = 'postgresql://neon_user:super-secret@ep-cool.example.test/app?sslmode=require&apiKey=leak-me';

  it('masks credentials and sensitive query values', () => {
    const masked = maskConnectionString(raw);

    expect(masked).toContain('ep-cool.example.test');
    expect(masked).toContain('/app');
    expect(masked).not.toContain('super-secret');
    expect(masked).not.toContain('leak-me');
    expect(masked).toContain('apiKey=••••');
  });

  it('projects only public status fields and drops secret-like metadata', () => {
    const craftedStatus = {
      configured: true,
      source: 'user',
      maskedConnectionString: maskConnectionString(raw),
      maskedApiKey: 'napi-1••••890',
      metadata: { host: 'ep-cool.example.test', apiKey: 'leak-me', database: 'app' },
      updatedAt: '2026-01-01T00:00:00.000Z',
      connectionString: raw,
    } as unknown as Parameters<typeof toPublicDatabaseStatus>[0];

    const publicStatus = toPublicDatabaseStatus(craftedStatus);

    expect(publicStatus).toMatchObject({
      configured: true,
      source: 'user',
      metadata: { host: 'ep-cool.example.test', database: 'app' },
    });
    expect(publicStatus.metadata).not.toHaveProperty('apiKey');
    expect(JSON.stringify(publicStatus)).not.toContain(raw);
    expect(JSON.stringify(publicStatus)).not.toContain('leak-me');
  });

  it('rejects malformed or oversized connector credentials', () => {
    expect(() => validateDatabaseCredentialInput('neon', { connectionString: 'mongodb://host/db' })).toThrow(
      /postgres/i,
    );
    expect(() => validateDatabaseCredentialInput('mongodb', { connectionString: 'postgres://host/db' })).toThrow(
      /mongodb/i,
    );
    expect(() => validateDatabaseCredentialInput('neon', {})).toThrow(/connection string or API key/i);
    expect(() => validateDatabaseCredentialInput('neon', { apiKey: 'x'.repeat(4097) })).toThrow(/too long/i);
  });

  it('requires explicit confirmation for destructive SQL and Mongo operations', () => {
    expect(destructiveSqlReason('CREATE TABLE app.users (id int);')).toBeNull();
    expect(destructiveSqlReason('DELETE FROM app.users WHERE id = 1; -- harmless comment')).toMatch(/destroy data/i);
    expect(destructiveSqlReason("SELECT '-- DROP TABLE x'")).toBeNull();

    expect(destructiveMongoReason('{"action":"findOne","database":"app","collection":"users"}')).toBeNull();
    expect(destructiveMongoReason('{"action":"deleteMany","database":"app","collection":"users"}')).toMatch(
      /destroy or overwrite/i,
    );

    expect(() =>
      assertDatabaseWriteAllowed({
        provider: 'neon',
        operation: 'migration',
        payload: 'DROP TABLE users;',
      }),
    ).toThrow(/confirm explicitly/i);

    expect(() =>
      assertDatabaseWriteAllowed({
        provider: 'neon',
        operation: 'migration',
        payload: 'DROP TABLE users;',
        confirmDestructive: true,
      }),
    ).not.toThrow();
  });
});
