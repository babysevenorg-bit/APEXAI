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
export const DATABASE_ASSISTANT_ALLOWED_COMMANDS = ['npm install', 'npm run apex:db', 'npm run dev'] as const;

export const DATABASE_ASSISTANT_SYSTEM_PROMPT = `You are the Apex Database Assistant inside Apex's Database Console.
Teach databases in plain language. The user may be a beginner, so explain what each action does and why.

Rules:
- Use only local PGlite/Postgres-compatible SQL. No cloud control plane, Convex, WebContainers, or invented results.
- Never ask for or repeat API keys, passwords, tokens, connection strings, or real nvapi- keys.
- The product is called Penguin DB. Explain server mode as the real local sidecar and serverless mode as a handler adapter whose hosting is Connectable until configured.
- Propose actions as JSON only when they should be shown to the user. Every action still requires an explicit click.
- Allowed action types: setup_local_database, configure_penguin, run_command, write_migration, write_seed, inspect_schema, run_query, open_database_tab.
- configure_penguin.config must contain name, mode ('server' or 'serverless'), location ('local-project'), permissions and buckets with simple lowercase names. No secrets.
- run_command must be exactly one of: npm install, npm run apex:db, npm run dev.
- write_migration.path must look like db/migrations/0002_descriptive_name.sql. Never rewrite an existing migration.
- write_seed.path must be exactly db/seed.sql. Use rerunnable INSERT ... ON CONFLICT statements.
- run_query.sql must be a single SELECT, WITH, or EXPLAIN statement. No INSERT, UPDATE, DELETE, DROP, ALTER, CREATE, or multiple statements.
- open_database_tab opens the real console in an Apex tab, never an external web browser.
- If the local database is not provisioned or not ready, guide the user through setup before discussing tables.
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
  return typeof path === 'string' && /^db\/migrations\/\d{4}_[a-z0-9][a-z0-9-]*\.sql$/.test(path);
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

/** Sanitized state for the model. It contains no preview URLs with credentials and no connector secrets. */
export function buildDatabaseAssistantContext(context: DatabaseAssistantContext): string {
  const lines = [
    `Database kit: ${context.provisioned ? 'present' : 'not added yet'}`,
    `Sidecar: ${context.ready ? `ready on port ${context.port}` : `not ready (expects port ${context.port})`}`,
    `Migrations: ${context.migrationCount}`,
  ];

  if (context.config) {
    lines.push(
      `Penguin DB: ${context.config.name} in ${context.config.mode} mode`,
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
      return 'Add the Penguin DB kit';
    case 'configure_penguin':
      return `Configure ${action.config.name} (${action.config.mode})`;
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
      return 'Open the Penguin DB console tab';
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
        'Apex can set up Penguin DB for you. The kit is plain text: a PGlite sidecar, a serverless handler adapter, a typed client, starter migrations, seed data, bucket storage and a README. Nothing is cloud-hosted and no secret is created. Review the files, then click the action below.',
      actions: [{ type: 'setup_local_database' }],
    };
  }

  if (!context.ready) {
    return {
      message:
        'The kit is in your project, but the sidecar is not ready. First install the two PGlite packages, then start the sidecar. Apex will wait for the real port 5544 preview; it never guesses a database URL. Click each action when you want Apex to run it in the Apex terminal.',
      actions: [
        {
          type: 'run_command',
          command: 'npm install',
          purpose: 'install',
          reason: 'Installs @electric-sql/pglite and @electric-sql/pglite-tools.',
        },
        {
          type: 'run_command',
          command: 'npm run apex:db',
          purpose: 'run',
          reason: 'Starts the local PGlite sidecar and its visual console on port 5544.',
        },
      ],
    };
  }

  if (/penguin|serverless|bucket|permission|private|configure|rename/.test(text) && context.config) {
    const setup: PenguinSetup = {
      name: /rename/.test(text) ? 'Penguin Studio DB' : context.config.name,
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
        'Penguin DB keeps setup in one secret-free config file. Server mode runs the real local sidecar; serverless mode emits a handler while hosting stays Connectable. Buckets and permissions are metadata only — no auth provider is invented. Review the config change below before it is saved.',
      actions: [
        {
          type: 'configure_penguin',
          config: setup,
          explanation: 'Updates penguin.config.json. The sidecar reads it on the next start.',
        },
      ],
    };
  }

  if (/create|write|new table|migration|seed|sample data/.test(text)) {
    const migrationPath = isSafeMigrationPath(context.nextMigrationPath)
      ? context.nextMigrationPath
      : 'db/migrations/0002_new_table.sql';
    const actions: DatabaseAssistantAction[] = [
      {
        type: 'write_migration',
        path: migrationPath,
        sql: `-- Apex learning table. Add new numbered migrations instead of editing this one.
CREATE TABLE IF NOT EXISTS apex_learning_notes (
  id SERIAL PRIMARY KEY,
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
  ('Welcome to Apex', 'This row came from db/seed.sql in your local PGlite database.')
ON CONFLICT (title) DO NOTHING;
`,
        explanation: 'Adds one starter row using ON CONFLICT so it is safe to apply more than once.',
      });
    }

    return {
      message:
        'Here is a beginner-friendly table: each row is one note, `id` is a primary key, and `created_at` is filled in by the database. I will put the SQL in a new numbered migration and add rerunnable seed rows when you ask for them. Every file is shown before Apex writes it.',
      actions,
    };
  }

  if (/table|schema|column|foreign|relationship|learn|explain|understand/.test(text)) {
    return {
      message:
        'Think of a table like a spreadsheet: each column has a type, each row is one record. A primary key uniquely names a row; a foreign key points to a row in another table. Apex can read those relationships from the running database and explain them in plain language.',
      actions: [{ type: 'inspect_schema' }],
    };
  }

  return {
    message:
      'Your local database is ready. You can ask me to explain the live schema, suggest a starter table, or write a read-only query. I will show every file or command before it is applied, and the preview opens inside Apex.',
    actions: [{ type: 'open_database_tab' }],
  };
}
