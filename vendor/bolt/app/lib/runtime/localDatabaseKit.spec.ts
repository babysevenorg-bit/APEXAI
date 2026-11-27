import ts from 'typescript';
import { describe, expect, it, vi } from 'vitest';
import {
  APEX_DATABASE_MIGRATION,
  APEX_DATABASE_SEED,
  APEX_DATABASE_VIEWER_PATH,
  applyLocalDatabaseKit,
  planLocalDatabaseKit,
  type ProjectFileMap,
} from './localDatabaseKit';
import { WORK_DIR } from '~/utils/constants';
import { path } from '~/utils/path';

function projectFile(relative: string, content: string): ProjectFileMap {
  return { [path.join(WORK_DIR, relative)]: { type: 'file', content, isBinary: false } };
}

describe('localDatabaseKit', () => {
  it('produces a deterministic text-only kit with the PGlite dependencies and viewer APIs', () => {
    const first = planLocalDatabaseKit({});
    const second = planLocalDatabaseKit({});

    expect(second).toEqual(first);
    expect(first.writes.map((write) => write.path.replace(`${WORK_DIR}/`, ''))).toEqual([
      'server/apex-db.mjs',
      'server/penguin-serverless.mjs',
      'src/apexDb.ts',
      'penguin.config.json',
      APEX_DATABASE_MIGRATION,
      APEX_DATABASE_SEED,
      'db/README.md',
      '.env.example',
      '.gitignore',
      'package.json',
    ]);
    expect(first.addedDependencies).toEqual(['@electric-sql/pglite', '@electric-sql/pglite-tools']);
    expect(first.addedScripts).toEqual(['apex:db']);
    expect(first.addedGitignoreEntries).toEqual(['.apex-db/']);
    expect(first.writes.find((write) => write.path.endsWith('.gitignore'))?.content).toContain('.apex-db/');
    expect(first.writes.every((write) => typeof write.content === 'string')).toBe(true);

    const server = first.writes.find((write) => write.path.endsWith('server/apex-db.mjs'))!.content;
    const serverless = first.writes.find((write) => write.path.endsWith('server/penguin-serverless.mjs'))!.content;
    const migration = first.writes.find((write) => write.path.endsWith(APEX_DATABASE_MIGRATION))!.content;
    const client = first.writes.find((write) => write.path.endsWith('src/apexDb.ts'))!.content;
    const seed = first.writes.find((write) => write.path.endsWith(APEX_DATABASE_SEED))!.content;
    const packageJson = JSON.parse(first.writes.at(-1)!.content);

    expect(server).toContain("from '@electric-sql/pglite'");
    expect(server).toContain("from '@electric-sql/pglite-tools/pg_dump'");
    expect(server).toContain(APEX_DATABASE_VIEWER_PATH);
    expect(server).toContain('/api/health');
    expect(server).toContain('/api/tables');
    expect(server).toContain('/api/schema');
    expect(server).toContain('/api/rows');
    expect(server).toContain('/api/query');
    expect(server).toContain('/api/mutate');
    expect(server).toContain('/api/dump');
    expect(server).toContain('/api/penguin/config');
    expect(server).toContain('/api/penguin/buckets');
    expect(server).toContain('/api/penguin/objects');
    expect(server).toContain('export async function penguinHandler');
    expect(serverless).toContain("from './apex-db.mjs'");
    expect(migration).toContain('CREATE TABLE IF NOT EXISTS penguin_users');
    expect(migration).toContain('CREATE TABLE IF NOT EXISTS penguin_buckets');
    expect(migration).toContain('CREATE TABLE IF NOT EXISTS penguin_objects');
    expect(server).toContain('requiresConfirmation');
    expect(server).toContain('information_schema.key_column_usage');
    expect(client).toContain('export async function apexDbSchema');
    expect(client).toContain('export async function apexDbQuery');
    expect(client).toContain('export async function apexDbMutate');
    expect(client).toContain('export async function apexPenguinConfig');
    expect(client).toContain('export async function apexPenguinUpload');
    expect(client).toContain('export function apexPenguinRegisterRequest');
    expect(client).toContain('export function apexPenguinRegisterApply');
    expect(seed).toContain('INSERT INTO penguin_users');

    const config = JSON.parse(first.writes.find((write) => write.path.endsWith('penguin.config.json'))!.content);

    expect(config).toMatchObject({ version: 1, name: 'Penguin DB', mode: 'server', location: 'local-project' });
    expect(config.buckets).toEqual([{ name: 'uploads', private: true }]);
    expect(packageJson.dependencies['@electric-sql/pglite']).toMatch(/^\^/);
    expect(packageJson.dependencies['@electric-sql/pglite-tools']).toMatch(/^\^/);
    expect(packageJson.scripts['apex:db']).toBe('node server/apex-db.mjs');
  });

  it('writes the Penguin setup fields into the generated config without secrets', () => {
    const plan = planLocalDatabaseKit({}, WORK_DIR, {
      name: 'Classroom Penguin',
      mode: 'serverless',
      location: 'local-project',
      permissions: { rowOwnership: true, privateBucketsByDefault: false, allowAnonymousRead: true },
      buckets: [{ name: 'lesson-files', private: false }],
    });

    const config = JSON.parse(plan.writes.find((write) => write.path.endsWith('penguin.config.json'))!.content);

    expect(config).toEqual({
      version: 1,
      name: 'Classroom Penguin',
      mode: 'serverless',
      location: 'local-project',
      permissions: { rowOwnership: true, privateBucketsByDefault: false, allowAnonymousRead: true },
      buckets: [{ name: 'lesson-files', private: false }],
    });
    expect(JSON.stringify(config)).not.toMatch(/nvapi-/);
  });

  it('never overwrites existing migrations, seed files or kit files', () => {
    const customSeed = 'INSERT INTO custom_table VALUES (1);\n';

    const files = {
      ...projectFile(APEX_DATABASE_MIGRATION, '-- existing migration\n'),
      ...projectFile(APEX_DATABASE_SEED, customSeed),
      ...projectFile('server/apex-db.mjs', 'console.log("custom sidecar");\n'),
      ...projectFile('db/migrations/0002_custom.sql', 'CREATE TABLE custom_table (id INT);\n'),
    };

    const plan = planLocalDatabaseKit(files);
    const writtenPaths = plan.writes.map((write) => write.path);

    expect(plan.preserved).toContain(APEX_DATABASE_MIGRATION);
    expect(plan.preserved).toContain(APEX_DATABASE_SEED);
    expect(plan.preserved).toContain('server/apex-db.mjs');
    expect(writtenPaths).not.toContain(path.join(WORK_DIR, APEX_DATABASE_MIGRATION));
    expect(writtenPaths).not.toContain(path.join(WORK_DIR, APEX_DATABASE_SEED));
    expect(writtenPaths).not.toContain(path.join(WORK_DIR, 'server/apex-db.mjs'));
    expect(plan.writes.find((write) => write.path.endsWith(APEX_DATABASE_SEED))?.content).toBeUndefined();

    const withOnlyCustomMigration = planLocalDatabaseKit(
      projectFile('db/migrations/0002_custom.sql', 'CREATE TABLE custom_table (id INT);\n'),
    );

    expect(withOnlyCustomMigration.preserved).toContain(APEX_DATABASE_MIGRATION);
    expect(withOnlyCustomMigration.writes.some((write) => write.path.endsWith(APEX_DATABASE_MIGRATION))).toBe(false);
  });

  it('patches package.json without duplicating dependencies or scripts', () => {
    const existing = {
      name: 'apex-generated-app',
      private: true,
      scripts: { dev: 'vite', 'apex:db': 'node custom-db.mjs' },
      dependencies: { react: '^19.0.0', '@electric-sql/pglite': '^0.4.0' },
      custom: { preserved: true },
    };

    const plan = planLocalDatabaseKit(projectFile('package.json', `${JSON.stringify(existing, null, 2)}\n`));
    const patched = JSON.parse(plan.writes.at(-1)!.content);

    expect(patched.custom).toEqual({ preserved: true });
    expect(patched.scripts.dev).toBe('vite');
    expect(patched.scripts['apex:db']).toBe('node custom-db.mjs');
    expect(patched.dependencies.react).toBe('^19.0.0');
    expect(patched.dependencies['@electric-sql/pglite']).toBe('^0.4.0');
    expect(plan.addedDependencies).toEqual(['@electric-sql/pglite-tools']);
    expect(plan.addedScripts).toEqual([]);

    const nextPlan = planLocalDatabaseKit(projectFile('package.json', plan.writes.at(-1)!.content));

    expect(nextPlan.addedDependencies).toEqual([]);
    expect(nextPlan.addedScripts).toEqual([]);
    expect(plan.packageJsonRecovered).toBe(false);
  });

  it('recovers malformed package.json content instead of crashing the workbench', () => {
    const cases = [
      { content: '0x', name: 'apex-app' },
      { content: '1: {\n2:   "name": "numbered-app"\n3: }', name: 'numbered-app' },
      { content: '```json\n{"name":"fenced-app"}\n```', name: 'fenced-app' },
      { content: '{"name":"trailing-app"} generated by Apex', name: 'trailing-app' },
    ];

    for (const testCase of cases) {
      const plan = planLocalDatabaseKit(projectFile('package.json', testCase.content));
      const patched = JSON.parse(plan.writes.at(-1)!.content);

      expect(patched.name).toBe(testCase.name);
      expect(patched.scripts['apex:db']).toBe('node server/apex-db.mjs');
      expect(plan.packageJsonRecovered).toBe(true);
    }
  });

  it('adds the local database runtime folder to an existing .gitignore once', () => {
    const files = projectFile('.gitignore', 'node_modules\ndist\n');
    const plan = planLocalDatabaseKit(files);
    const gitignore = plan.writes.find((write) => write.path.endsWith('.gitignore'))!;

    expect(gitignore.content).toContain('node_modules');
    expect(gitignore.content).toContain('dist');
    expect(gitignore.content).toContain('.apex-db/');
    expect(plan.addedGitignoreEntries).toEqual(['.apex-db/']);

    const nextPlan = planLocalDatabaseKit({ ...files, [gitignore.path]: { type: 'file', content: gitignore.content } });

    expect(nextPlan.addedGitignoreEntries).toEqual([]);
    expect(nextPlan.preserved).toContain('.gitignore');
    expect(nextPlan.writes.some((write) => write.path.endsWith('.gitignore'))).toBe(false);
  });

  it('requires an exact review fingerprint before applying row mutations', () => {
    const server = planLocalDatabaseKit({}).writes.find((write) => write.path.endsWith('server/apex-db.mjs'))!.content;
    const guard = 'if (body.confirmation !== plan.confirmation || body.fingerprint !== plan.fingerprint)';
    const apply = 'await pg.query(item.statement, item.params)';

    expect(server).toContain(guard);
    expect(server.indexOf(guard)).toBeLessThan(server.indexOf(apply));
    expect(server).toContain("['INSERT', 'UPDATE', 'DELETE']");
    expect(server).toContain('createHash');
    expect(server).toContain('body.operations');
    expect(server).toContain('operationCount');
    expect(server).toContain('list.length > 50');
  });

  it('exposes navigable console pages and a real review-first registration flow', () => {
    const server = planLocalDatabaseKit({}).writes.find((write) => write.path.endsWith('server/apex-db.mjs'))!.content;

    expect(server).toContain('id="consoleNav"');
    expect(server).toContain('data-view="overview"');
    expect(server).toContain('id="overviewPanel"');
    expect(server).toContain('id="erdPanel"');
    expect(server).toContain('id="rowsPanel"');
    expect(server).toContain('id="sqlPanel"');
    expect(server).toContain('id="authPanel"');
    expect(server).toContain('id="registerForm"');
    expect(server).toContain('id="storagePanel"');
    expect(server).toContain('id="functionsPanel"');
    expect(server).toContain('id="settingsPanel"');
    expect(server).toContain('function renderView');
    expect(server).toContain("url.searchParams.set('view', view)");
    expect(server).toContain("table: 'penguin_users'");
    expect(server).toContain('Connectable');
    expect(server).toContain('Implementation is deferred');
  });

  it('generates syntactically valid server and client modules', () => {
    const writes = planLocalDatabaseKit({}).writes;

    const modules = writes.filter((write) =>
      /server\/apex-db\.mjs$|server\/penguin-serverless\.mjs$|src\/apexDb\.ts$/.test(write.path),
    );

    expect(modules).toHaveLength(3);

    for (const module of modules) {
      const transpiled = ts.transpileModule(module.content, {
        fileName: module.path,
        reportDiagnostics: true,
        compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
      });

      expect(
        transpiled.diagnostics?.map((diagnostic) => ts.flattenDiagnosticMessageText(diagnostic.messageText, '\n')),
      ).toEqual([]);
    }
  });

  it('contains no credentials or secrets in any generated text', () => {
    const contents = planLocalDatabaseKit({})
      .writes.map((write) => write.content)
      .join('\n');

    expect(contents).not.toMatch(/nvapi-[A-Za-z0-9_-]+/);
    expect(contents).not.toMatch(/-----BEGIN [A-Z ]*PRIVATE KEY-----/);
    expect(contents).not.toMatch(/api[_-]?key\s*[:=]\s*['"][^'"]+['"]/i);
  });

  it('applies every planned write through the supplied writer', async () => {
    const writeFile = vi.fn(async () => true);
    const result = await applyLocalDatabaseKit({ files: {}, writeFile });

    expect(result.applied).toBe(true);
    expect(writeFile).toHaveBeenCalledTimes(result.writes.length);
    expect(writeFile).toHaveBeenCalledWith(path.join(WORK_DIR, 'db/README.md'), expect.any(String));
  });
});
