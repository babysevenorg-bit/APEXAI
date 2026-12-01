import { WORK_DIR } from '~/utils/constants';
import { path } from '~/utils/path';

/**
 * Apex's deterministic, text-only local database kit.
 *
 * This module is pure: `planLocalDatabaseKit` only inspects the file map and
 * returns the exact writes to make. `applyLocalDatabaseKit` performs those
 * writes through a caller-supplied writer so the chat client can serialize
 * them with the rest of the project's mutations.
 */

export const APEX_DATABASE_PORT = 54321;
export const APEX_DATABASE_VIEWER_PATH = 'http://localhost:54323';
export const APEX_DATABASE_SCRIPT = 'npm run supabase:start';
export const APEX_DATABASE_MIGRATION = 'supabase/migrations/0001_init.sql';
export const APEX_DATABASE_SEED = 'supabase/seed.sql';

export const APEX_DATABASE_DEPENDENCIES: Record<string, string> = {
  '@supabase/supabase-js': '^2.45.0',
};

/** Supabase CLI is a dev dependency for local development. */
export const APEX_DATABASE_DEV_DEPENDENCIES: Record<string, string> = {
  supabase: '^1.190.0',
};

/** Runtime state is never a portable project artifact. */
export const APEX_DATABASE_GITIGNORE_ENTRIES = ['supabase/.branches', 'supabase/.temp'] as const;

export interface ProjectFileEntry {
  type?: 'file' | 'folder';
  content?: string;
  isBinary?: boolean;
}

export type ProjectFileMap = Record<string, ProjectFileEntry | undefined>;

export interface LocalDatabaseWrite {
  path: string;
  content: string;
  created: boolean;
}

export interface LocalDatabasePlan {
  writes: LocalDatabaseWrite[];

  /** Existing files the kit deliberately left untouched. */
  preserved: string[];

  /** Dependency names added to package.json by this plan. */
  addedDependencies: string[];

  /** Script names added to package.json by this plan. */
  addedScripts: string[];

  /** Ignore entries added to .gitignore by this plan. */
  addedGitignoreEntries: string[];

  /** True when an invalid package.json had to be repaired before patching it. */
  packageJsonRecovered?: boolean;
}

export interface LocalDatabaseKitResult extends LocalDatabasePlan {
  applied: boolean;
}

const SUPABASE_CONFIG_TOML = `# Supabase local development configuration.
# See https://supabase.com/docs/guides/local-development for details.

project_id = "apex-app"

[api]
enabled = true
port = 54321
schemas = ["public", "graphql_public"]
extra_search_path = ["public", "extensions"]
max_rows = 1000

[db]
port = 54322
shadow_port = 54320
major_version = 15

[studio]
enabled = true
port = 54323
api_url = "http://localhost"

[inbucket]
enabled = true
port = 54324

[storage]
enabled = true
file_size_limit = "50MiB"

[auth]
enabled = true
site_url = "http://localhost:5173"
additional_redirect_urls = ["http://localhost:5173"]
`;

const SUPABASE_MIGRATION_SQL = `-- Supabase local starter schema.
-- Add your tables here. This file runs on "npx supabase db reset".

create table if not exists public.items (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  created_at timestamptz not null default now()
);

alter table public.items enable row level security;

create policy "items are readable by everyone"
  on public.items for select
  using (true);

create policy "items are insertable by everyone"
  on public.items for insert
  with check (true);
`;

const SUPABASE_SEED_SQL = `-- Supabase local sample data. Safe to rerun; "npx supabase db reset" reapplies it.

insert into public.items (title) values
  ('Hello from Supabase local'),
  ('Apex generated app')
on conflict do nothing;
`;

const SUPABASE_CLIENT_TS = `/*
 * Supabase client for the generated app. Reads configuration from environment
 * variables; never hardcode secrets. Local values come from "npx supabase status".
 */

import { createClient } from '@supabase/supabase-js';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL ?? process.env.SUPABASE_URL ?? '';
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY ?? process.env.SUPABASE_ANON_KEY ?? '';

export const supabase = createClient(supabaseUrl, supabaseAnonKey);
`;

const SUPABASE_ENV_EXAMPLE = `# Supabase local — values come from "npx supabase status"
# Copy to .env.local and fill in. Never commit real keys.

VITE_SUPABASE_URL=http://localhost:54321
VITE_SUPABASE_ANON_KEY=your-local-anon-key
SUPABASE_URL=http://localhost:54321
SUPABASE_ANON_KEY=your-local-anon-key
`;

const SUPABASE_README = `# Supabase local

This project uses Supabase local development.

## Start the database

\`\`\`sh
npm run supabase:start
npm run supabase:status
\`\`\`

Open Supabase Studio at http://localhost:54323.

## Reset / migrate

\`\`\`sh
npm run supabase:reset
\`\`\`

Migrations live in \`supabase/migrations/\` and seed data in \`supabase/seed.sql\`.

## Stop

\`\`\`sh
npm run supabase:stop
\`\`\`
`;

const KIT_TEXT_FILES: ReadonlyArray<{ path: string; content: string }> = [
  { path: 'supabase/config.toml', content: SUPABASE_CONFIG_TOML },
  { path: 'supabase/migrations/0001_init.sql', content: SUPABASE_MIGRATION_SQL },
  { path: 'supabase/seed.sql', content: SUPABASE_SEED_SQL },
  { path: 'src/supabaseClient.ts', content: SUPABASE_CLIENT_TS },
  { path: '.env.example', content: SUPABASE_ENV_EXAMPLE },
  { path: 'supabase/README.md', content: SUPABASE_README },
];

/** Relative paths owned by the kit, used by the settings manager inventory. */
export const APEX_DATABASE_KIT_PATHS: readonly string[] = KIT_TEXT_FILES.map((file) => file.path);

function absolute(root: string, relative: string) {
  return path.join(root, relative);
}

function existingRelativeFiles(files: ProjectFileMap, root: string) {
  const prefix = `${root}/`;

  return Object.entries(files).flatMap(([filePath, entry]) =>
    entry?.type === 'file' && filePath.startsWith(prefix) ? [filePath.slice(prefix.length)] : [],
  );
}

/** Remove the Markdown fences and numbered line prefixes that generated files sometimes carry. */
function stripPackageJsonNoise(content: string): string {
  return content
    .replace(/^\s*```(?:json)?\s*/i, '')
    .replace(/\s*```\s*$/, '')
    .split(/\r?\n/)
    .map((line) => line.replace(/^\s*\d+[:.)-]\s*/, ''))
    .join('\n');
}

/** Return the first balanced JSON object, so trailing prose cannot crash the planner. */
function firstJsonObject(content: string): string | undefined {
  const start = content.indexOf('{');

  if (start < 0) {
    return undefined;
  }

  let depth = 0;
  let inString = false;
  let escaped = false;

  for (let index = start; index < content.length; index++) {
    const character = content[index];

    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (character === '\\') {
        escaped = true;
      } else if (character === '"') {
        inString = false;
      }

      continue;
    }

    if (character === '"') {
      inString = true;
    } else if (character === '{') {
      depth++;
    } else if (character === '}') {
      depth--;

      if (depth === 0) {
        return content.slice(start, index + 1);
      }
    }
  }

  return undefined;
}

function parsePackageJsonObject(content: string | undefined): { pkg: Record<string, unknown>; recovered: boolean } {
  const fallback = () => ({
    pkg: { name: 'apex-app', private: true, type: 'module' } as Record<string, unknown>,
    recovered: true,
  });

  if (!content?.trim()) {
    return { pkg: { name: 'apex-app', private: true, type: 'module' }, recovered: false };
  }

  const cleaned = stripPackageJsonNoise(content);
  const candidates = [content, cleaned, firstJsonObject(content), firstJsonObject(cleaned)];

  for (const candidate of candidates) {
    if (!candidate?.trim()) {
      continue;
    }

    try {
      const parsed: unknown = JSON.parse(candidate);

      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return { pkg: { ...(parsed as Record<string, unknown>) }, recovered: candidate !== content };
      }
    } catch {
      // Try the next recovery strategy before falling back to a valid package.
    }
  }

  return fallback();
}

function patchPackageJson(content: string | undefined) {
  const { pkg, recovered } = parsePackageJsonObject(content);

  const dependencies = {
    ...(typeof pkg.dependencies === 'object' && pkg.dependencies ? pkg.dependencies : {}),
  } as Record<string, unknown>;
  const devDependencies: Record<string, unknown> | undefined =
    typeof pkg.devDependencies === 'object' && pkg.devDependencies
      ? ({ ...pkg.devDependencies } as Record<string, unknown>)
      : undefined;

  const addedDependencies: string[] = [];

  for (const [name, version] of Object.entries(APEX_DATABASE_DEPENDENCIES)) {
    if (dependencies[name] !== undefined || (devDependencies && devDependencies[name] !== undefined)) {
      continue;
    }

    dependencies[name] = version;
    addedDependencies.push(name);
  }

  const addedDevDependencies: string[] = [];

  if (!devDependencies) {
    // ensure devDependencies object exists
  }

  const devDeps = devDependencies ?? {};

  for (const [name, version] of Object.entries(APEX_DATABASE_DEV_DEPENDENCIES)) {
    if (dependencies[name] !== undefined || devDeps[name] !== undefined) {
      continue;
    }

    devDeps[name] = version;
    addedDevDependencies.push(name);
  }

  const scripts = { ...(typeof pkg.scripts === 'object' && pkg.scripts ? pkg.scripts : {}) } as Record<string, unknown>;
  const addedScripts: string[] = [];

  if (scripts['supabase:start'] === undefined) {
    scripts['supabase:start'] = 'npx supabase start';
    addedScripts.push('supabase:start');
  }

  if (scripts['supabase:stop'] === undefined) {
    scripts['supabase:stop'] = 'npx supabase stop';
    addedScripts.push('supabase:stop');
  }

  if (scripts['supabase:reset'] === undefined) {
    scripts['supabase:reset'] = 'npx supabase db reset';
    addedScripts.push('supabase:reset');
  }

  if (scripts['supabase:status'] === undefined) {
    scripts['supabase:status'] = 'npx supabase status';
    addedScripts.push('supabase:status');
  }

  return {
    content: `${JSON.stringify({ ...pkg, dependencies, devDependencies: Object.keys(devDeps).length ? devDeps : pkg.devDependencies, scripts }, null, 2)}\n`,
    addedDependencies,
    addedDevDependencies,
    addedScripts,
    recovered,
  };
}

function patchGitignore(content: string | undefined) {
  const existing = new Set(
    (content || '')
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean),
  );

  const added = APEX_DATABASE_GITIGNORE_ENTRIES.filter((entry) => !existing.has(entry));

  if (added.length === 0) {
    return { content: content || '', added: [] as string[] };
  }

  const prefix = content && content.trim() ? content.replace(/\s*$/, '') : '# Apex generated project';

  const contentWithComment = prefix.includes('Supabase local runtime state')
    ? prefix
    : `${prefix}\n\n# Supabase local runtime state`;

  return {
    content: `${contentWithComment}\n${added.join('\n')}\n`,
    added: [...added],
  };
}

/** Compute the exact deterministic writes for the local database kit. */
export function planLocalDatabaseKit(files: ProjectFileMap, root = WORK_DIR, _setup?: unknown): LocalDatabasePlan {
  const existing = new Set(existingRelativeFiles(files, root));
  const migrations = [...existing].filter((name) => name.startsWith('supabase/migrations/') && name.endsWith('.sql'));
  const writes: LocalDatabaseWrite[] = [];
  const preserved: string[] = [];

  for (const baseFile of KIT_TEXT_FILES) {
    const file = baseFile;

    const target = existing.has(file.path);

    if (!target) {
      if (file.path === APEX_DATABASE_MIGRATION && migrations.length > 0) {
        preserved.push(file.path);
        continue;
      }

      writes.push({ path: absolute(root, file.path), content: file.content, created: true });
      continue;
    }

    preserved.push(file.path);
  }

  const gitignorePath = absolute(root, '.gitignore');
  const gitignoreEntry = files[gitignorePath];

  const patchedGitignore = patchGitignore(
    gitignoreEntry?.type === 'file' && !gitignoreEntry.isBinary ? gitignoreEntry.content : undefined,
  );

  if (patchedGitignore.added.length > 0) {
    writes.push({
      path: gitignorePath,
      content: patchedGitignore.content,
      created: gitignoreEntry?.type !== 'file',
    });
  } else if (gitignoreEntry?.type === 'file') {
    preserved.push('.gitignore');
  }

  const packagePath = absolute(root, 'package.json');
  const packageEntry = files[packagePath];

  const patched = patchPackageJson(
    packageEntry?.type === 'file' && !packageEntry.isBinary ? packageEntry.content : undefined,
  );

  writes.push({ path: packagePath, content: patched.content, created: packageEntry?.type !== 'file' });

  return {
    writes,
    preserved,
    addedDependencies: patched.addedDependencies,
    addedScripts: patched.addedScripts,
    addedGitignoreEntries: patchedGitignore.added,
    packageJsonRecovered: patched.recovered,
  };
}

/**
 * Apply the plan with a caller-supplied text writer. Writes are sequential so
 * the workbench's project mutation queue can serialize them with model edits.
 */
export async function applyLocalDatabaseKit(options: {
  files: ProjectFileMap;
  writeFile: (absolutePath: string, content: string) => Promise<unknown> | unknown;
  root?: string;
  setup?: unknown;
}): Promise<LocalDatabaseKitResult> {
  const plan = planLocalDatabaseKit(options.files, options.root, options.setup);

  for (const write of plan.writes) {
    await options.writeFile(write.path, write.content);
  }

  return { ...plan, applied: true };
}
