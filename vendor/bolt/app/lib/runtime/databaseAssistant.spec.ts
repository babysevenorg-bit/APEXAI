import { describe, expect, it } from 'vitest';
import {
  buildDatabaseAssistantContext,
  describeDatabaseAssistantAction,
  isAllowedDatabaseCommand,
  isReadOnlySql,
  isSafeMigrationPath,
  isSafeSeedPath,
  parseDatabaseAssistantPlan,
  suggestDatabaseAssistantPlan,
} from './databaseAssistant';

describe('database assistant action guard', () => {
  it('accepts only allowlisted commands', () => {
    expect(isAllowedDatabaseCommand('npm install')).toBe(true);
    expect(isAllowedDatabaseCommand('npm run supabase:start')).toBe(true);
    expect(isAllowedDatabaseCommand('npm run supabase:reset')).toBe(true);
    expect(isAllowedDatabaseCommand('npm run apex:db')).toBe(false);
    expect(isAllowedDatabaseCommand('curl https://example.com')).toBe(false);
  });

  it('accepts only the canonical Supabase seed path', () => {
    expect(isSafeSeedPath('supabase/seed.sql')).toBe(true);
    expect(isSafeSeedPath('db/seed.sql')).toBe(false);
    expect(isSafeSeedPath('supabase/seed.sql.bak')).toBe(false);
    expect(isSafeSeedPath('../supabase/seed.sql')).toBe(false);
  });

  it('accepts only numbered Supabase migration paths', () => {
    expect(isSafeMigrationPath('supabase/migrations/0002_notes.sql')).toBe(true);
    expect(isSafeMigrationPath('db/migrations/0002_notes.sql')).toBe(false);
    expect(isSafeMigrationPath('supabase/migrations/notes.sql')).toBe(false);
  });

  it('accepts one read-only statement only', () => {
    expect(isReadOnlySql('SELECT * FROM items;')).toBe(true);
    expect(isReadOnlySql('WITH recent AS (SELECT 1) SELECT * FROM recent')).toBe(true);
    expect(isReadOnlySql('DELETE FROM items')).toBe(false);
    expect(isReadOnlySql('SELECT 1; DROP TABLE items')).toBe(false);
  });

  it('parses valid JSON plans from fenced model output', () => {
    const plan = parseDatabaseAssistantPlan(`Here is what I would do:
\`\`\`json
{
  "message": "Start with the local kit.",
  "actions": [
    { "type": "setup_local_database" },
    { "type": "run_command", "command": "npm install", "purpose": "install", "reason": "Install the Supabase client." },
    { "type": "write_seed", "path": "supabase/seed.sql", "sql": "INSERT INTO notes (title) VALUES ('Apex') ON CONFLICT (title) DO NOTHING;", "explanation": "Add a starter row." },
    { "type": "open_database_tab" }
  ]
}
\`\`\``);

    expect(plan?.message).toBe('Start with the local kit.');
    expect(plan?.actions.map(describeDatabaseAssistantAction)).toEqual([
      'Add the Supabase database kit',
      'Run npm install',
      'Write supabase/seed.sql',
      'Open the Supabase console tab',
    ]);
  });

  it('parses a validated project database settings action', () => {
    const plan = parseDatabaseAssistantPlan(
      JSON.stringify({
        message: 'Switch to the serverless handler.',
        actions: [
          {
            type: 'configure_penguin',
            config: {
              name: 'Apex Lab',
              mode: 'serverless',
              location: 'local-project',
              permissions: { rowOwnership: true, privateBucketsByDefault: true, allowAnonymousRead: false },
              buckets: [{ name: 'lab-files', private: true }],
            },
            explanation: 'Updates the secret-free config.',
          },
        ],
      }),
    );

    expect(plan?.actions).toEqual([
      expect.objectContaining({ type: 'configure_penguin', config: expect.objectContaining({ mode: 'serverless' }) }),
    ]);
    expect(describeDatabaseAssistantAction(plan!.actions[0])).toBe('Configure Apex database settings (serverless)');
  });

  it('drops unsafe actions but keeps valid ones', () => {
    const fakeKey = `nvapi-${'x'.repeat(24)}`;

    const plan = parseDatabaseAssistantPlan(
      JSON.stringify({
        message: 'Proposed changes.',
        actions: [
          { type: 'run_command', command: 'rm -rf .', purpose: 'run', reason: 'Unsafe.' },
          { type: 'run_query', sql: 'DELETE FROM notes', explanation: 'Unsafe.' },
          { type: 'write_seed', path: 'supabase/seed.sqlX', sql: 'SELECT 1;', explanation: 'Unsafe path.' },
          { type: 'write_seed', path: 'supabase/seed.sql', sql: `api_key = ${fakeKey}`, explanation: 'Unsafe SQL.' },
          {
            type: 'write_migration',
            path: 'supabase/migrations/0002_bad.sql',
            sql: `api_key = ${fakeKey}`,
            explanation: 'Unsafe.',
          },
          {
            type: 'write_migration',
            path: 'supabase/migrations/0002_ok.sql',
            sql: 'CREATE TABLE ok (id BIGINT PRIMARY KEY);',
            explanation: 'Safe.',
          },
          { type: 'surprise_action' },
        ],
      }),
    );

    expect(plan?.actions).toEqual([
      {
        type: 'write_migration',
        path: 'supabase/migrations/0002_ok.sql',
        sql: 'CREATE TABLE ok (id BIGINT PRIMARY KEY);',
        explanation: 'Safe.',
      },
    ]);
  });

  it('rejects malformed plans', () => {
    expect(parseDatabaseAssistantPlan('no json here')).toBeUndefined();
    expect(parseDatabaseAssistantPlan('{ broken')).toBeUndefined();
    expect(parseDatabaseAssistantPlan(JSON.stringify({ message: 'Hi' }))).toBeUndefined();
  });
});

describe('database assistant guidance', () => {
  const context = {
    provisioned: false,
    ready: false,
    port: 54321,
    migrationCount: 0,
  };

  it('builds sanitized context from real state only', () => {
    expect(buildDatabaseAssistantContext(context)).toContain('Database kit: not added yet');
    expect(buildDatabaseAssistantContext(context)).toContain('Host stack: not reachable (API port 54321)');
    expect(buildDatabaseAssistantContext(context)).not.toContain('http://');
  });

  it('guides setup before schema work', () => {
    const plan = suggestDatabaseAssistantPlan('create a table', context);

    expect(plan.actions).toEqual([{ type: 'setup_local_database' }]);
    expect(plan.message).toContain('plain text');
  });

  it('guides install and host start when the kit exists but the stack is not reachable', () => {
    const plan = suggestDatabaseAssistantPlan('set up my db', { ...context, provisioned: true });

    expect(plan.actions.map((action) => action.type)).toEqual(['run_command', 'run_command']);
    expect(plan.actions[0]).toMatchObject({ command: 'npm install', purpose: 'install' });
    expect(plan.actions[1]).toMatchObject({ command: 'npm run supabase:start', purpose: 'run' });
  });

  it('offers schema teaching when the database is reachable', () => {
    const plan = suggestDatabaseAssistantPlan('help me learn about tables', {
      ...context,
      provisioned: true,
      ready: true,
    });

    expect(plan.message).toContain('primary key');
    expect(plan.actions).toEqual([{ type: 'inspect_schema' }]);
  });

  it('writes a teaching migration at a safe Supabase path', () => {
    const plan = suggestDatabaseAssistantPlan('create a learning table', {
      ...context,
      provisioned: true,
      ready: true,
      nextMigrationPath: 'supabase/migrations/0003_learning.sql',
    });

    expect(plan.actions).toEqual([
      expect.objectContaining({ type: 'write_migration', path: 'supabase/migrations/0003_learning.sql' }),
    ]);
    expect(JSON.stringify(plan.actions)).toContain('apex_learning_notes');
  });

  it('adds rerunnable seed data when asked', () => {
    const plan = suggestDatabaseAssistantPlan('create a table with sample data', {
      ...context,
      provisioned: true,
      ready: true,
      nextMigrationPath: 'supabase/migrations/0003_learning.sql',
    });

    expect(plan.actions).toEqual([
      expect.objectContaining({ type: 'write_migration' }),
      expect.objectContaining({ type: 'write_seed', path: 'supabase/seed.sql' }),
    ]);
    expect(JSON.stringify(plan.actions)).toContain('ON CONFLICT');
  });
});
