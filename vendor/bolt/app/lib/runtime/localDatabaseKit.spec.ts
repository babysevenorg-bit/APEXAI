import ts from 'typescript';
import { describe, expect, it, vi } from 'vitest';
import {
  APEX_DATABASE_MIGRATION,
  APEX_DATABASE_SEED,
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
  it('produces a deterministic text-only kit with the Supabase local dependencies', () => {
    const first = planLocalDatabaseKit({});
    const second = planLocalDatabaseKit({});

    expect(second).toEqual(first);
    expect(first.writes.map((write) => write.path.replace(`${WORK_DIR}/`, ''))).toEqual([
      'supabase/config.toml',
      'supabase/migrations/0001_init.sql',
      'supabase/seed.sql',
      'src/supabaseClient.ts',
      '.env.example',
      'supabase/README.md',
      '.gitignore',
      'package.json',
    ]);
    expect(first.addedDependencies).toEqual(['@supabase/supabase-js']);
    expect(first.addedScripts).toContain('supabase:start');
    expect(first.addedGitignoreEntries).toEqual(['supabase/.branches', 'supabase/.temp']);
    expect(first.writes.find((write) => write.path.endsWith('.gitignore'))?.content).toContain('supabase/.branches');
    expect(first.writes.every((write) => typeof write.content === 'string')).toBe(true);

    const config = first.writes.find((write) => write.path.endsWith('supabase/config.toml'))!.content;
    const migration = first.writes.find((write) => write.path.endsWith(APEX_DATABASE_MIGRATION))!.content;
    const seed = first.writes.find((write) => write.path.endsWith(APEX_DATABASE_SEED))!.content;
    const client = first.writes.find((write) => write.path.endsWith('src/supabaseClient.ts'))!.content;
    const packageJson = JSON.parse(first.writes.at(-1)!.content);

    expect(config).toContain('project_id');
    expect(migration).toContain('create table');
    expect(seed).toContain('insert into');
    expect(client).toContain('createClient');
    expect(packageJson.dependencies['@supabase/supabase-js']).toMatch(/^\^/);
    expect(packageJson.devDependencies?.supabase ?? packageJson.dependencies?.supabase).toMatch(/^\^/);
    expect(packageJson.scripts['supabase:start']).toBe('npx supabase start');
  });

  it('never overwrites existing migrations, seed files or kit files', () => {
    const customSeed = 'INSERT INTO custom_table VALUES (1);\n';

    const files = {
      ...projectFile(APEX_DATABASE_MIGRATION, '-- existing migration\n'),
      ...projectFile(APEX_DATABASE_SEED, customSeed),
      ...projectFile('supabase/config.toml', 'project_id = "custom"\n'),
    };

    const plan = planLocalDatabaseKit(files);
    const writtenPaths = plan.writes.map((write) => write.path);

    expect(plan.preserved).toContain(APEX_DATABASE_MIGRATION);
    expect(plan.preserved).toContain(APEX_DATABASE_SEED);
    expect(plan.preserved).toContain('supabase/config.toml');
    expect(writtenPaths).not.toContain(path.join(WORK_DIR, APEX_DATABASE_MIGRATION));
    expect(writtenPaths).not.toContain(path.join(WORK_DIR, APEX_DATABASE_SEED));
    expect(writtenPaths).not.toContain(path.join(WORK_DIR, 'supabase/config.toml'));
    expect(plan.writes.find((write) => write.path.endsWith(APEX_DATABASE_SEED))?.content).toBeUndefined();

    const withOnlyCustomMigration = planLocalDatabaseKit(
      projectFile('supabase/migrations/0002_custom.sql', 'CREATE TABLE custom_table (id INT);\n'),
    );

    expect(withOnlyCustomMigration.preserved).toContain(APEX_DATABASE_MIGRATION);
    expect(withOnlyCustomMigration.writes.some((write) => write.path.endsWith(APEX_DATABASE_MIGRATION))).toBe(false);
  });

  it('patches package.json without duplicating dependencies or scripts', () => {
    const existing = {
      name: 'apex-generated-app',
      private: true,
      scripts: { dev: 'vite', 'supabase:start': 'npx supabase start' },
      dependencies: { react: '^19.0.0', '@supabase/supabase-js': '^2.0.0' },
      custom: { preserved: true },
    };

    const plan = planLocalDatabaseKit(projectFile('package.json', `${JSON.stringify(existing, null, 2)}\n`));
    const patched = JSON.parse(plan.writes.at(-1)!.content);

    expect(patched.custom).toEqual({ preserved: true });
    expect(patched.scripts.dev).toBe('vite');
    expect(patched.scripts['supabase:start']).toBe('npx supabase start');
    expect(patched.dependencies.react).toBe('^19.0.0');
    expect(patched.dependencies['@supabase/supabase-js']).toBe('^2.0.0');
    expect(plan.addedDependencies).toEqual([]);
    expect(plan.addedScripts).not.toContain('supabase:start');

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
      expect(patched.scripts['supabase:start']).toBe('npx supabase start');
      expect(plan.packageJsonRecovered).toBe(true);
    }
  });

  it('adds the Supabase local runtime folders to an existing .gitignore once', () => {
    const files = projectFile('.gitignore', 'node_modules\ndist\n');
    const plan = planLocalDatabaseKit(files);
    const gitignore = plan.writes.find((write) => write.path.endsWith('.gitignore'))!;

    expect(gitignore.content).toContain('node_modules');
    expect(gitignore.content).toContain('dist');
    expect(gitignore.content).toContain('supabase/.branches');
    expect(plan.addedGitignoreEntries).toEqual(['supabase/.branches', 'supabase/.temp']);

    const nextPlan = planLocalDatabaseKit({ ...files, [gitignore.path]: { type: 'file', content: gitignore.content } });

    expect(nextPlan.addedGitignoreEntries).toEqual([]);
    expect(nextPlan.preserved).toContain('.gitignore');
    expect(nextPlan.writes.some((write) => write.path.endsWith('.gitignore'))).toBe(false);
  });

  it('generates syntactically valid client module', () => {
    const writes = planLocalDatabaseKit({}).writes;

    const modules = writes.filter((write) => /src\/supabaseClient\.ts$/.test(write.path));

    expect(modules).toHaveLength(1);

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
    expect(writeFile).toHaveBeenCalledWith(path.join(WORK_DIR, 'supabase/README.md'), expect.any(String));
  });
});
