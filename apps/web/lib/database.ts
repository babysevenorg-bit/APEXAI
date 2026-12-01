import { Client } from "pg";
import { supabaseLocal } from "./supabase-local";

export interface ApexSchemaForeignKey {
  table: string;
  column: string;
  constraint: string;
}

export interface ApexSchemaColumn {
  name: string;
  dataType: string;
  isNullable: boolean;
  isPrimaryKey: boolean;
  columnDefault: string | null;
  foreignKeys: ApexSchemaForeignKey[];
}

export interface ApexSchemaTable {
  name: string;
  columns: ApexSchemaColumn[];
}

export interface ApexQueryResult {
  columns: string[];
  rows: Record<string, unknown>[];
  rowCount: number;
  truncated: boolean;
}

const MAX_ROWS = 200;
const STATEMENT_TIMEOUT_MS = 5_000;
const CONNECT_TIMEOUT_MS = 2_500;

const READ_ONLY_START = /^(select|with|explain|values|show)\b/i;
const WRITE_KEYWORD =
  /\b(insert|update|delete|drop|alter|create|truncate|grant|revoke|copy|vacuum|reindex|refresh|comment|lock|merge|call|do|listen|notify|set|reset)\b/i;

/** One read-only statement only. Anything else is rejected before it reaches Postgres. */
export function isReadOnlySql(sql: unknown): sql is string {
  if (typeof sql !== "string") {
    return false;
  }

  const statement = sql.trim().replace(/;+\s*$/, "");

  if (!statement || statement.length > 8_000 || statement.includes(";")) {
    return false;
  }

  return READ_ONLY_START.test(statement) && !WRITE_KEYWORD.test(statement);
}

/** Map a pg error to a message that never includes the connection string. */
export function describeDatabaseError(error: unknown): string {
  const code = (error as { code?: string } | null)?.code;

  if (code === "ECONNREFUSED" || code === "ENOTFOUND" || code === "EHOSTUNREACH") {
    return "Supabase local is not running. Start it on the host with npx supabase start.";
  }

  if (code === "28P01" || code === "3D000") {
    return "Supabase local rejected the Apex database connection. Check SUPABASE_DB_URL.";
  }

  if (code === "57014") {
    return "The query exceeded the 5 second Apex limit. Narrow it and try again.";
  }

  return "The Apex database request failed. Check the bridge log for details.";
}

async function withDatabase<T>(run: (client: Client) => Promise<T>): Promise<T> {
  const client = new Client({
    connectionString: supabaseLocal.databaseUrl,
    connectionTimeoutMillis: CONNECT_TIMEOUT_MS,
    statement_timeout: STATEMENT_TIMEOUT_MS,
    application_name: "apex-bridge"
  });

  await client.connect();

  try {
    return await run(client);
  } finally {
    await client.end().catch(() => undefined);
  }
}

function toSchemaColumn(row: Record<string, unknown>): ApexSchemaColumn {
  return {
    name: String(row.column_name),
    dataType: String(row.data_type),
    isNullable: row.is_nullable === "YES",
    isPrimaryKey: row.is_primary_key === true,
    columnDefault: row.column_default === null || row.column_default === undefined ? null : String(row.column_default),
    foreignKeys: []
  };
}

const COLUMNS_SQL = `
  select
    c.table_name,
    c.column_name,
    c.data_type,
    c.is_nullable,
    c.column_default,
    exists (
      select 1
      from information_schema.table_constraints tc
      join information_schema.key_column_usage kcu
        on tc.constraint_name = kcu.constraint_name
       and tc.table_schema = kcu.table_schema
      where tc.constraint_type = 'PRIMARY KEY'
        and tc.table_schema = c.table_schema
        and tc.table_name = c.table_name
        and kcu.column_name = c.column_name
    ) as is_primary_key
  from information_schema.columns c
  where c.table_schema = 'public'
  order by c.table_name, c.ordinal_position
`;

const FOREIGN_KEYS_SQL = `
  select
    tc.constraint_name,
    kcu.table_name,
    kcu.column_name,
    ccu.table_name as foreign_table,
    ccu.column_name as foreign_column
  from information_schema.table_constraints tc
  join information_schema.key_column_usage kcu
    on tc.constraint_name = kcu.constraint_name
   and tc.table_schema = kcu.table_schema
  join information_schema.constraint_column_usage ccu
    on ccu.constraint_name = tc.constraint_name
   and ccu.table_schema = tc.table_schema
  where tc.constraint_type = 'FOREIGN KEY'
    and tc.table_schema = 'public'
`;

/** Read the real public schema. Tables are ordered and empty tables are included. */
export async function readPublicSchema(): Promise<ApexSchemaTable[]> {
  return withDatabase(async (client) => {
    const columns = await client.query(COLUMNS_SQL);
    const foreignKeys = await client.query(FOREIGN_KEYS_SQL);
    const tables = new Map<string, ApexSchemaTable>();

    for (const row of columns.rows as Record<string, unknown>[]) {
      const tableName = String(row.table_name ?? "");
      const column = toSchemaColumn(row);

      if (!tableName) {
        continue;
      }

      const existing = tables.get(tableName) ?? { name: tableName, columns: [] };
      existing.columns.push(column);
      tables.set(tableName, existing);
    }

    for (const row of foreignKeys.rows as Record<string, unknown>[]) {
      const table = tables.get(String(row.table_name ?? ""));
      const column = table?.columns.find((candidate) => candidate.name === String(row.column_name ?? ""));

      if (!column) {
        continue;
      }

      column.foreignKeys.push({
        table: String(row.foreign_table ?? ""),
        column: String(row.foreign_column ?? ""),
        constraint: String(row.constraint_name ?? "")
      });
    }

    return [...tables.values()].sort((a, b) => a.name.localeCompare(b.name));
  });
}

function serializeValue(value: unknown): unknown {
  if (value === null || value === undefined) {
    return null;
  }

  if (value instanceof Date) {
    return value.toISOString();
  }

  if (typeof value === "bigint") {
    return value.toString();
  }

  if (Buffer.isBuffer(value)) {
    return `<${value.byteLength} bytes>`;
  }

  if (Array.isArray(value)) {
    return value.map(serializeValue);
  }

  if (typeof value === "object") {
    if (value instanceof Map) {
      return Object.fromEntries([...value.entries()].map(([key, entry]) => [String(key), serializeValue(entry)]));
    }

    return JSON.parse(JSON.stringify(value));
  }

  return value;
}

/** Run one validated read-only statement and cap the response size. */
export async function runReadOnlyQuery(sql: string): Promise<ApexQueryResult> {
  const statement = sql.trim().replace(/;+\s*$/, "");
  const unwrapped = /^(explain|show)\b/i.test(statement);
  const wrapped = unwrapped ? statement : `select * from (\n${statement}\n) as apex_query limit ${MAX_ROWS + 1}`;

  return withDatabase(async (client) => {
    const result = await client.query(wrapped);
    const rows = (result.rows as Record<string, unknown>[]).map((row) =>
      Object.fromEntries(Object.entries(row).map(([key, value]) => [key, serializeValue(value)]))
    );
    const truncated = rows.length > MAX_ROWS;

    return {
      columns: result.fields.map((field) => field.name),
      rows: truncated ? rows.slice(0, MAX_ROWS) : rows,
      rowCount: result.rowCount ?? rows.length,
      truncated
    };
  });
}

/** Cheap readiness probe used by the health route. */
export async function probeDatabase(): Promise<{ available: boolean; serverVersion?: string }> {
  try {
    return await withDatabase(async (client) => {
      const result = await client.query("select current_setting('server_version') as version");

      return { available: true, serverVersion: String(result.rows[0]?.version ?? "") };
    });
  } catch {
    return { available: false };
  }
}
