/*
 * Apex database connector contracts and safety rules shared by the Next web
 * routes. Pure and server-safe: no credential value is ever included in a
 * status view, and destructive work needs explicit confirmation.
 */

export const DATABASE_CONNECTOR_IDS = ["neon", "mongodb"] as const;
export type DatabaseConnectorId = (typeof DATABASE_CONNECTOR_IDS)[number];
export type DatabaseProvider = "supabase" | DatabaseConnectorId;
export type DatabaseOperation = "migration" | "query" | "import" | "collection";
export type DatabaseCredentialSource = "user" | "apex" | null;

export const DATABASE_CONNECTOR_LABELS: Record<DatabaseProvider, string> = {
  supabase: "Supabase",
  neon: "Neon",
  mongodb: "MongoDB",
};

export const DATABASE_LIMITS = {
  MAX_SECRET_CHARS: 4096,
  MAX_SQL_CHARS: 200000,
  MAX_JSON_CHARS: 64000,
  MAX_METADATA_CHARS: 512,
} as const;

export interface DatabaseConnectorStatus {
  configured: boolean;
  source: DatabaseCredentialSource;
  maskedConnectionString?: string;
  maskedApiKey?: string;
  metadata: Record<string, string>;
  updatedAt?: string;
}

export interface DatabaseCredentialInput {
  connectionString?: string;
  apiKey?: string;
  projectId?: string;
  branchId?: string;
  appId?: string;
  cluster?: string;
}

export function isDatabaseConnectorId(value: unknown): value is DatabaseConnectorId {
  return typeof value === "string" && (DATABASE_CONNECTOR_IDS as readonly string[]).includes(value);
}

export function isDatabaseProvider(value: unknown): value is DatabaseProvider {
  return typeof value === "string" && ["supabase", ...DATABASE_CONNECTOR_IDS].includes(value);
}

export function isDatabaseOperation(value: unknown): value is DatabaseOperation {
  return (
    typeof value === "string" && ["migration", "query", "import", "collection"].includes(value)
  );
}

export function maskSecret(value: string): string {
  if (!value) return "";
  if (value.length <= 12) return `${value.slice(0, 2)}••••`;
  return `${value.slice(0, 5)}••••${value.slice(-3)}`;
}

const SENSITIVE_QUERY_KEYS = /(?:key|token|secret|password|passwd|pwd|auth|signature)/i;
const SENSITIVE_METADATA_KEYS = /(?:key|token|secret|password|passwd|pwd|auth|signature|uri|connectionString)/i;

export function maskConnectionString(value: string): string {
  if (!value) return "";
  const bounded = value.slice(0, DATABASE_LIMITS.MAX_SECRET_CHARS);
  const schemeEnd = bounded.indexOf("://");
  if (schemeEnd === -1) return maskSecret(bounded);

  const scheme = bounded.slice(0, schemeEnd + 3);
  const remainder = bounded.slice(schemeEnd + 3);
  const at = remainder.lastIndexOf("@");
  const queryAt = remainder.indexOf("?");
  const authorityAndPath = queryAt === -1 ? remainder : remainder.slice(0, queryAt);
  const query = queryAt === -1 ? "" : remainder.slice(queryAt + 1);
  const pathAt = authorityAndPath.indexOf("/");
  const authority = pathAt === -1 ? authorityAndPath : authorityAndPath.slice(0, pathAt);
  const path = pathAt === -1 ? "" : authorityAndPath.slice(pathAt);
  let safeAuthority = authority;

  if (at !== -1) {
    safeAuthority = `${authority.slice(0, at).split(":")[0]}:••••@${authority.slice(at + 1)}`;
  }

  const safeQuery = query
    .split("&")
    .filter(Boolean)
    .map((pair) => {
      const [rawKey, ...rest] = pair.split("=");
      if (!rawKey || SENSITIVE_QUERY_KEYS.test(rawKey)) return `${rawKey ?? "secret"}=••••`;
      return rest.length ? `${rawKey}=${rest.join("=")}` : rawKey;
    })
    .join("&");

  return `${scheme}${safeAuthority}${path}${safeQuery ? `?${safeQuery}` : ""}`.slice(
    0,
    DATABASE_LIMITS.MAX_METADATA_CHARS
  );
}

function safeString(value: unknown, max: number = DATABASE_LIMITS.MAX_METADATA_CHARS): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  return trimmed && !trimmed.includes("\0") ? trimmed.slice(0, max) : undefined;
}

export function databaseMetadataFromInput(
  connector: DatabaseConnectorId,
  input: DatabaseCredentialInput
): Record<string, string> {
  const metadata: Record<string, string> = {};
  const value = safeString(input.connectionString, DATABASE_LIMITS.MAX_SECRET_CHARS);

  if (value && value.includes("://")) {
    try {
      const parsed = new URL(value);
      if (parsed.hostname) metadata.host = parsed.hostname.slice(0, DATABASE_LIMITS.MAX_METADATA_CHARS);
      const database = decodeURIComponent(parsed.pathname.replace(/^\/+/, ""));
      if (database) metadata.database = database.split("?")[0].slice(0, DATABASE_LIMITS.MAX_METADATA_CHARS);
    } catch {
      // Never echo a malformed URI into metadata.
    }
  }

  for (const key of ["projectId", "branchId", "appId", "cluster"] as const) {
    const entry = safeString(input[key], 256);
    if (entry) metadata[key] = entry;
  }

  if (metadata.database && metadata.host) {
    metadata.label = `${metadata.database} on ${metadata.host}`;
  } else if (metadata.host) {
    metadata.label = metadata.host;
  }

  return metadata;
}

export function validateDatabaseCredentialInput(
  connector: DatabaseConnectorId,
  input: DatabaseCredentialInput
): void {
  if (
    (typeof input.connectionString === "string" && input.connectionString.trim().length > DATABASE_LIMITS.MAX_SECRET_CHARS) ||
    (typeof input.apiKey === "string" && input.apiKey.trim().length > DATABASE_LIMITS.MAX_SECRET_CHARS)
  ) {
    throw new Error("That credential is too long.");
  }

  const connectionString = safeString(input.connectionString, DATABASE_LIMITS.MAX_SECRET_CHARS);
  const apiKey = safeString(input.apiKey, DATABASE_LIMITS.MAX_SECRET_CHARS);

  if (!connectionString && !apiKey) {
    throw new Error(`Enter a ${DATABASE_CONNECTOR_LABELS[connector]} connection string or API key.`);
  }

  if (connectionString) {
    const expected = connector === "neon" ? /^postgres(?:ql)?:\/\//i : /^mongodb(?:\+srv)?:\/\//i;
    if (!expected.test(connectionString)) {
      throw new Error(
        connector === "neon"
          ? "Neon connection strings start with postgres:// or postgresql://."
          : "MongoDB connection strings start with mongodb:// or mongodb+srv://."
      );
    }
  }
}

export function toPublicDatabaseStatus(
  value: Partial<DatabaseConnectorStatus> | null | undefined
): DatabaseConnectorStatus {
  const host = safeString(value?.maskedConnectionString, DATABASE_LIMITS.MAX_METADATA_CHARS);
  const maskedApiKey = safeString(value?.maskedApiKey, 256);
  const updatedAt = safeString(value?.updatedAt, 64);

  return {
    configured: value?.configured === true,
    source: value?.source === "user" || value?.source === "apex" ? value.source : null,
    ...(host ? { maskedConnectionString: host } : {}),
    ...(maskedApiKey ? { maskedApiKey } : {}),
    metadata: Object.fromEntries(
      Object.entries(value?.metadata ?? {})
        .filter(
          ([key, entry]) =>
            /^[a-zA-Z][a-zA-Z0-9_-]{0,63}$/.test(key) &&
            !SENSITIVE_METADATA_KEYS.test(key) &&
            typeof entry === "string"
        )
        .slice(0, 12)
        .map(([key, entry]) => [key, String(entry).slice(0, DATABASE_LIMITS.MAX_METADATA_CHARS)])
    ),
    ...(updatedAt ? { updatedAt } : {})
  };
}

function stripCommentsAndStrings(sql: string): string {
  return sql
    .replace(/\/\*[\s\S]*?\*\//g, " ")
    .replace(/--[^\n]*/g, " ")
    .replace(/'(?:''|[^'])*'/g, "''")
    .replace(/"(?:("")|[^"])*"/g, '""');
}

const DESTRUCTIVE_SQL = [
  /\bDROP\s+(?:TABLE|DATABASE|SCHEMA|INDEX|VIEW|MATERIALIZED\s+VIEW|FUNCTION|PROCEDURE|TRIGGER|TYPE|EXTENSION|ROLE|USER|POLICY)\b/i,
  /\bTRUNCATE\b/i,
  /\bDELETE\s+FROM\b/i,
  /\bALTER\s+TABLE\b[\s\S]*\bDROP\b/i,
  /\bREVOKE\b|\bGRANT\b/i,
  /\b(?:CREATE|ALTER|DROP)\s+(?:ROLE|USER)\b/i
];

export function destructiveSqlReason(sql: string): string | null {
  const normalized = stripCommentsAndStrings(sql.slice(0, DATABASE_LIMITS.MAX_SQL_CHARS));

  for (const pattern of DESTRUCTIVE_SQL) {
    if (pattern.test(normalized)) {
      return "This SQL can destroy data or permissions. Review it and confirm explicitly.";
    }
  }

  if (/\bUPDATE\b[\s\S]*\bSET\b/i.test(normalized) && !/\bWHERE\b/i.test(normalized)) {
    return "This SQL updates every row. Add a WHERE clause or confirm explicitly.";
  }

  return null;
}

const DESTRUCTIVE_MONGO =
  /\b(?:dropDatabase|dropCollection|dropIndexes|dropUser|createUser|deleteMany|deleteOne|findOneAndDelete|findOneAndReplace|updateMany|replaceOne|renameCollection|\$drop)\b/i;

export function destructiveMongoReason(payload: string): string | null {
  return DESTRUCTIVE_MONGO.test(payload.slice(0, DATABASE_LIMITS.MAX_JSON_CHARS))
    ? "This MongoDB operation can destroy or overwrite data. Review it and confirm explicitly."
    : null;
}

export interface DatabaseWriteRequest {
  provider: DatabaseProvider;
  operation: DatabaseOperation;
  payload: string;
  confirmDestructive?: boolean;
}

export function assertDatabaseWriteAllowed(request: DatabaseWriteRequest): void {
  if (!isDatabaseProvider(request.provider)) throw new Error("Choose a supported database provider.");
  if (!isDatabaseOperation(request.operation)) throw new Error("Unsupported database operation.");

  const limit = request.operation === "collection" ? DATABASE_LIMITS.MAX_JSON_CHARS : DATABASE_LIMITS.MAX_SQL_CHARS;

  if (!request.payload.trim() || request.payload.length > limit || request.payload.includes("\0")) {
    throw new Error("The database payload is empty or too large.");
  }

  if (request.confirmDestructive === true) return;

  if (request.provider === "mongodb" || request.operation === "collection" || request.operation === "import") {
    const reason = destructiveMongoReason(request.payload);
    if (reason) throw new Error(reason);
    return;
  }

  const reason = destructiveSqlReason(request.payload);
  if (reason) throw new Error(reason);
}

export function redactDatabaseError(error: unknown, secrets: Array<string | undefined> = []): string {
  let message = error instanceof Error ? error.message : String(error);

  for (const secret of secrets) {
    if (secret && secret.length >= 6) message = message.split(secret).join("[redacted]");
  }

  return message.replace(/\s+/g, " ").trim().slice(0, 280) || "Database request failed.";
}
