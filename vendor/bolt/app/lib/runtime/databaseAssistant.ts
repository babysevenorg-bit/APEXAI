import { APEX_DATABASE_SEED } from './localDatabaseKit';
import type { ApexDatabaseSchemaTable } from './localDatabaseSettings';
import { parsePenguinSetup, type PenguinDatabaseConfig, type PenguinSetup } from './penguinDatabase';

export type DatabaseAssistantAction =
  | { type: 'setup_local_database' }
  | { type: 'configure_penguin'; config: PenguinSetup; explanation: string }
  | { type: 'run_command'; command: string; purpose: 'install' | 'run'; reason: string }
  | { type: 'write_migration'; path: string; sql: string; explanation: string }
  | { type: 'write_seed'; path: string; sql: string; explanation: string }
  | { type: 'inspect_schema' }
  | { type: 'run_query'; sql: string; explanation: string }
  | { type: 'open_database_tab' };

export interface DatabaseAssistantPlan {
  message: string;
  actions: DatabaseAssistantAction[];
}

export interface DatabaseAssistantContext {
  provisioned: boolean;
  ready: boolean;
  port: number;
  migrationCount: number;
  nextMigrationPath?: string;
  schemaTables?: readonly ApexDatabaseSchemaTable[];
  config?: PenguinDatabaseConfig;
}

/** The only commands the assistant may propose. A click is still required to run one. */
export const DATABASE_ASSISTANT_ALLOWED_COMMANDS = [
  'npm install',
  'npm run supabase:start',
  'npm run supabase:reset',
  'npm run dev',
] as const;

export const DATABASE_ASSISTANT_SYSTEM_PROMPT = `You are the Apex Database Assistant inside Apex's Database Console.
Teach databases in plain language. The user may be a beginner, so explain what each action does and why.

Rules:
- The stack is Supabase local: Postgres on port 54322, the API on 54321, and Studio on 54323. Schema lives in supabase/migrations/*.sql and seed data in supabase/seed.sql.
- Use only portable Postgres SQL. No cloud control plane, Convex, WebContainers, or invented results.
- Never ask for or repeat API keys, passwords, tokens, connection strings, or real nvapi- keys.
- The user runs the stack on their host with "npx supabase start". Apex can read the real schema and run one read-only statement through the Apex bridge. Do not claim a database was started inside the browser preview.
- Propose actions as JSON only when they should be shown to the user. Every action still requires an explicit click.
- Allowed action types: setup_local_database, configure_penguin, run_command, write_migration, write_seed, inspect_schema, run_query, open_database_tab.
- configure_penguin.config must contain name, mode ('server' or 'serverless'), location ('local-project'), permissions and buckets with simple lowercase names. No secrets. This is project metadata; it does not reconfigure Supabase.
- run_command must be exactly one of: npm install, npm run supabase:start, npm run supabase:reset, npm run dev.
- write_migration.path must look like supabase/migrations/0002_descriptive_name.sql. Never rewrite an existing migration.
- write_seed.path must be exactly supabase/seed.sql. Use rerunnable INSERT ... ON CONFLICT statements.
- run_query.sql must be a single SELECT, WITH, or EXPLAIN statement. No INSERT, UPDATE, DELETE, DROP, ALTER, CREATE, or multiple statements.
- open_database_tab opens Supabase Studio in an Apex tab, never an external web browser.
- If the database kit is not provisioned or the host stack is not reachable, guide the user through setup before discussing tables.
- Respond with JSON shaped as: {"message":"plain-language explanation","actions":[...]}.
- If no action is needed, return an empty actions array.`;

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function extractJsonObject(input: string): string | undefined {
  const trimmed = input.trim();
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(trimmed);

  if (fenced) {
    return fenced[1].trim();
  }

  const start = trimmed.indexOf('{');
  const end = trimmed.lastIndexOf('}');

  if (start === -1 || end <= start) {
    return undefined;
  }

  return trimmed.slice(start, end + 1);
}

export function isAllowedDatabaseCommand(command: unknown): command is string {
  return (
    typeof command === 'string' && (DATABASE_ASSISTANT_ALLOWED_COMMANDS as readonly string[]).includes(command.trim())
  );
}

export function isReadOnlySql(sql: unknown): sql is string {
  if (typeof sql !== 'string') {
    return false;
  }

  const statement = sql.trim().replace(/;+\s*$/, '');

  if (!statement || statement.includes(';')) {
    return false;
  }

  return (
    /^(select|with|explain)\b/i.test(statement) &&
    !/\b(insert|update|delete|drop|alter|create|truncate|grant|revoke|copy)\b/i.test(statement)
  );
}

export function isSafeMigrationPath(path: unknown): path is string {
  return typeof path === 'string' && /^supabase\/migrations\/\d{4}_[a-z0-9][a-z0-9-]*\.sql$/.test(path);
}

export function isSafeSeedPath(path: unknown): path is string {
  return path === APEX_DATABASE_SEED;
}

function hasSecret(value: string): boolean {
  return /nvapi-[A-Za-z0-9_-]{20,}|(api[_-]?key|password|secret)\s*[:=]/i.test(value);
}

function parseAction(value: unknown): DatabaseAssistantAction | undefined {
  if (!isRecord(value) || typeof value.type !== 'string') {
    return undefined;
  }

  switch (value.type) {
    case 'setup_local_database':
      return { type: 'setup_local_database' };
    case 'configure_penguin': {
      const config = parsePenguinSetup(value.config);

      if (
        !config ||
        typeof value.explanation !== 'string' ||
        !value.explanation.trim() ||
        hasSecret(value.explanation)
      ) {
        return undefined;
      }

      return { type: 'configure_penguin', config, explanation: value.explanation };
    }
    case 'open_database_tab':
      return { type: 'open_database_tab' };
    case 'inspect_schema':
      return { type: 'inspect_schema' };
    case 'run_command':
      if (
        !isAllowedDatabaseCommand(value.command) ||
        (value.purpose !== 'install' && value.purpose !== 'run') ||
        typeof value.reason !== 'string'
      ) {
        return undefined;
      }

      return {
        type: 'run_command',
        command: value.command.trim(),
        purpose: value.purpose,
        reason: value.reason,
      };
    case 'write_migration':
      if (
        !isSafeMigrationPath(value.path) ||
        typeof value.sql !== 'string' ||
        !value.sql.trim() ||
        value.sql.length > 8000 ||
        typeof value.explanation !== 'string' ||
        hasSecret(value.sql)
      ) {
        return undefined;
      }

      return {
        type: 'write_migration',
        path: value.path,
        sql: value.sql,
        explanation: value.explanation,
      };
    case 'write_seed':
      if (
        !isSafeSeedPath(value.path) ||
        typeof value.sql !== 'string' ||
        !value.sql.trim() ||
        value.sql.length > 8000 ||
        typeof value.explanation !== 'string' ||
        hasSecret(value.sql)
      ) {
        return undefined;
      }

      return {
        type: 'write_seed',
        path: value.path,
        sql: value.sql,
        explanation: value.explanation,
      };
    case 'run_query':
      if (!isReadOnlySql(value.sql) || typeof value.explanation !== 'string' || hasSecret(value.sql)) {
        return undefined;
      }

      return { type: 'run_query', sql: value.sql.trim(), explanation: value.explanation };
    default:
      return undefined;
  }
}

/** Validate model output before any action reaches the UI. Unknown or unsafe actions are dropped. */
export function parseDatabaseAssistantPlan(input: string): DatabaseAssistantPlan | undefined {
  const json = extractJsonObject(input);

  if (!json) {
    return undefined;
  }

  let parsed: unknown;

  try {
    parsed = JSON.parse(json);
  } catch {
    return undefined;
  }

  if (!isRecord(parsed) || typeof parsed.message !== 'string' || !Array.isArray(parsed.actions)) {
    return undefined;
  }

  const actions = parsed.actions.map(parseAction).filter((action): action is DatabaseAssistantAction => !!action);

  return { message: parsed.message, actions };
}

/** Sanitized state for the model. It contains no connection strings and no connector secrets. */
export function buildDatabaseAssistantContext(context: DatabaseAssistantContext): string {
  const lines = [
    `Database kit: ${context.provisioned ? 'present' : 'not added yet'}`,
    `Host stack: ${context.ready ? `reachable on port ${context.port}` : `not reachable (API port ${context.port})`}`,
    `Migrations: ${context.migrationCount}`,
  ];

  if (context.config) {
    lines.push(
      `Project database settings: ${context.config.name} in ${context.config.mode} mode`,
      `Buckets: ${context.config.buckets.map((bucket) => `${bucket.name}${bucket.private ? ' (private)' : ''}`).join(', ') || 'none'}`,
      `Permissions: row ownership ${context.config.permissions.rowOwnership ? 'on' : 'off'}, private buckets ${context.config.permissions.privateBucketsByDefault ? 'on' : 'off'}, anonymous read ${context.config.permissions.allowAnonymousRead ? 'on' : 'off'}`,
    );
  }

  if (context.schemaTables?.length) {
    lines.push(
      `Tables: ${context.schemaTables
        .map((table) => `${table.name}(${table.columns.map((column) => column.name).join(', ')})`)
        .join('; ')}`,
    );
  } else {
    lines.push('Tables: none read from the live database yet');
  }

  return lines.join('\n');
}

export function describeDatabaseAssistantAction(action: DatabaseAssistantAction): string {
  switch (action.type) {
    case 'setup_local_database':
      return 'Add the Supabase database kit';
    case 'configure_penguin':
      return `Configure Apex database settings (${action.config.mode})`;
    case 'run_command':
      return `Run ${action.command}`;
    case 'write_migration':
      return `Write ${action.path}`;
    case 'write_seed':
      return `Write ${action.path}`;
    case 'inspect_schema':
      return 'Read the live schema';
    case 'run_query':
      return 'Run a read-only query';
    case 'open_database_tab':
      return 'Open the Supabase console tab';
    default:
      return 'Review Apex action';
  }
}

/** Deterministic fallback so the helper still teaches when no model is reachable. */
export function suggestDatabaseAssistantPlan(prompt: string, context: DatabaseAssistantContext): DatabaseAssistantPlan {
  const text = prompt.toLowerCase();

  if (!context.provisioned) {
    return {
      message:
        'Apex can add the Supabase local kit for you. The kit is plain text: supabase/config.toml, a starter migration, seed data, a typed @supabase/supabase-js client, .env.example and a README. Nothing is cloud-hosted and no secret is created. Review the files, then click the action below. You run the stack on your host with "npx supabase start".',
      actions: [{ type: 'setup_local_database' }],
    };
  }

  if (!context.ready) {
    return {
      message:
        'The kit is in your project, but the host Supabase stack is not reachable from Apex. Install the client dependency, then start the stack on your machine. Apex reads the real schema from Postgres once it is up; it never guesses a database URL. Click each action when you want Apex to run it in the Apex terminal.',
      actions: [
        {
          type: 'run_command',
          command: 'npm install',
          purpose: 'install',
          reason: 'Installs @supabase/supabase-js and the Supabase CLI dev dependency.',
        },
        {
          type: 'run_command',
          command: 'npm run supabase:start',
          purpose: 'run',
          reason: 'Starts the local Supabase stack: Postgres, API, Studio and Storage.',
        },
      ],
    };
  }

  if (/bucket|permission|private|configure|rename|serverless/.test(text) && context.config) {
    const setup: PenguinSetup = {
      name: /rename/.test(text) ? 'Apex Studio DB' : context.config.name,
      mode: /serverless/.test(text) ? 'serverless' : context.config.mode,
      location: 'local-project',
      permissions: { ...context.config.permissions },
      buckets: /private|permission/.test(text)
        ? context.config.buckets.map((bucket) => ({ ...bucket, private: true }))
        : context.config.buckets.map((bucket) => ({ ...bucket })),
    };

    if (/bucket/.test(text) && !/private|permission/.test(text)) {
      setup.buckets = [...setup.buckets, { name: 'shared-files', private: setup.permissions.privateBucketsByDefault }];
    }

    return {
      message:
        'Apex stores project database settings in one secret-free config file. These settings describe the project; the actual Supabase stack still comes from supabase/config.toml and "npx supabase start". Buckets and permissions are metadata only — no auth provider is invented. Review the config change below before it is saved.',
      actions: [
        {
          type: 'configure_penguin',
          config: setup,
          explanation: 'Updates the project database settings file.',
        },
      ],
    };
  }

  if (/create|write|new table|migration|seed|sample data/.test(text)) {
    const migrationPath = isSafeMigrationPath(context.nextMigrationPath)
      ? context.nextMigrationPath
      : 'supabase/migrations/0002_new_table.sql';
    const actions: DatabaseAssistantAction[] = [
      {
        type: 'write_migration',
        path: migrationPath,
        sql: `-- Apex learning table. Add new numbered migrations instead of editing this one.
CREATE TABLE IF NOT EXISTS apex_learning_notes (
  id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  title TEXT NOT NULL UNIQUE,
  body TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
`,
        explanation: 'Creates a small table you can inspect in the visual editor.',
      },
    ];

    if (/\bseed\b|\bsample\b|\binsert\b/.test(text)) {
      actions.push({
        type: 'write_seed',
        path: APEX_DATABASE_SEED,
        sql: `-- Apex seed data for the learning table. Safe to rerun.
INSERT INTO apex_learning_notes (title, body) VALUES
  ('Welcome to Apex', 'This row came from supabase/seed.sql in your local database.')
ON CONFLICT (title) DO NOTHING;
`,
        explanation: 'Adds one starter row using ON CONFLICT so it is safe to apply more than once.',
      });
    }

    return {
      message:
        'Here is a beginner-friendly table: each row is one note, `id` is a primary key, and `created_at` is filled in by the database. I will put the SQL in a new numbered migration under supabase/migrations and add rerunnable seed rows when you ask for them. Every file is shown before Apex writes it.',
      actions,
    };
  }

  if (/table|schema|column|foreign|relationship|learn|explain|understand/.test(text)) {
    return {
      message:
        'Think of a table like a spreadsheet: each column has a type, each row is one record. A primary key uniquely names a row; a foreign key points to a row in another table. Apex can read those relationships from the running Supabase database and explain them in plain language.',
      actions: [{ type: 'inspect_schema' }],
    };
  }

  return {
    message:
      'Your local Supabase database is reachable. You can ask me to explain the live schema, suggest a starter table, or write a read-only query. I will show every file or command before it is applied, and Studio opens inside Apex.',
    actions: [{ type: 'open_database_tab' }],
  };
}
