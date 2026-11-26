import { NextResponse } from "next/server";
import {
  allDatabaseConnectorStatuses,
  assertDatabaseWriteAllowed,
  databaseCredentialVault,
  isDatabaseConnectorId,
  isDatabaseOperation,
  isDatabaseProvider,
  redactDatabaseError,
  type DatabaseConnectorId,
  type DatabaseCredentialInput,
  type DatabaseOperation,
  type DatabaseProvider
} from "@apex/models";

export { DATABASE_LIMITS } from "@apex/models";

const NO_STORE = { "Cache-Control": "no-store" } as const;
const NEON_SQL_ENDPOINT = "https://console.neon.tech/api/v2/projects";
const MONGO_DATA_ENDPOINT = "https://data.mongodb-api.com";
const UPSTREAM_TIMEOUT_MS = 30000;

const rateLimit = new Map<string, { count: number; resetAt: number }>();

/** Small same-process ceiling for connector writes; no credential is part of the key. */
export function allowDatabaseRequest(request: Request): boolean {
  const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  const key = forwarded || "local";
  const now = Date.now();
  const existing = rateLimit.get(key);

  if (!existing || existing.resetAt <= now) {
    rateLimit.set(key, { count: 1, resetAt: now + 60000 });
    return true;
  }

  if (rateLimit.size > 500) {
    for (const [entry, value] of rateLimit) {
      if (value.resetAt <= now) rateLimit.delete(entry);
    }
  }

  if (existing.count >= 20) return false;
  existing.count += 1;
  return true;
}

export function rateLimitedResponse() {
  return NextResponse.json({ error: "Too many database requests. Try again shortly." }, {
    status: 429,
    headers: { ...NO_STORE, "Retry-After": "60" }
  });
}

export function invalidConnectorResponse() {
  return NextResponse.json({ error: "Choose Neon or MongoDB." }, { status: 400, headers: NO_STORE });
}

export function statusPayload() {
  return { connectors: allDatabaseConnectorStatuses() };
}

export function connectorStatusPayload(connector: string) {
  if (!isDatabaseConnectorId(connector)) return null;
  return { connector, status: databaseCredentialVault.status(connector) };
}

export async function readBoundedJson(request: Request, maxBytes: number): Promise<Record<string, unknown>> {
  const length = Number(request.headers.get("content-length"));
  if (Number.isFinite(length) && length > maxBytes) throw new Error("Request body is too large.");

  const text = await request.text();
  if (text.length > maxBytes) throw new Error("Request body is too large.");

  const value: unknown = JSON.parse(text);
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Expected a JSON object.");
  return value as Record<string, unknown>;
}

function credentialInput(body: Record<string, unknown>): DatabaseCredentialInput {
  const field = (key: keyof DatabaseCredentialInput) => (typeof body[key] === "string" ? (body[key] as string) : undefined);
  return {
    ...(field("connectionString") ? { connectionString: field("connectionString") } : {}),
    ...(field("apiKey") ? { apiKey: field("apiKey") } : {}),
    ...(field("projectId") ? { projectId: field("projectId") } : {}),
    ...(field("branchId") ? { branchId: field("branchId") } : {}),
    ...(field("appId") ? { appId: field("appId") } : {}),
    ...(field("cluster") ? { cluster: field("cluster") } : {})
  };
}

export function errorResponse(error: unknown) {
  return NextResponse.json({ error: redactDatabaseError(error) }, { status: 400, headers: NO_STORE });
}

export function saveCredential(connector: DatabaseConnectorId, body: Record<string, unknown>) {
  const status = databaseCredentialVault.set(connector, credentialInput(body));
  return { connector, status };
}

export function deleteCredential(connector: DatabaseConnectorId) {
  databaseCredentialVault.delete(connector);
  return { connector, status: databaseCredentialVault.status(connector) };
}

function encoded(value: string): string {
  return encodeURIComponent(value.slice(0, 256));
}

async function applyNeon(record: { apiKey?: string; metadata: Record<string, string> }, sql: string): Promise<Response> {
  if (!record.apiKey || !record.metadata.projectId || !record.metadata.branchId) {
    throw new Error("Add a Neon API key, project ID and branch ID before applying changes.");
  }

  return fetch(
    `${NEON_SQL_ENDPOINT}/${encoded(record.metadata.projectId)}/branches/${encoded(record.metadata.branchId)}/sql`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${record.apiKey}`,
        "Content-Type": "application/json",
        "User-Agent": "ApexBySpyroCompanies/1.0"
      },
      body: JSON.stringify({ query: sql }),
      signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
      cache: "no-store"
    }
  );
}

const MONGO_ACTIONS = new Set(["findOne", "insertOne", "updateOne", "deleteOne", "aggregate", "findMany"]);

async function applyMongo(
  record: { apiKey?: string; metadata: Record<string, string> },
  payload: string,
  operation: DatabaseOperation
): Promise<Response> {
  if (!record.apiKey || !record.metadata.appId) {
    throw new Error("Add a MongoDB Data API key and app ID before applying changes.");
  }

  const parsed = JSON.parse(payload) as Record<string, unknown>;

  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("MongoDB operations must be a JSON object.");
  }

  const action = typeof parsed.action === "string" ? parsed.action : operation === "collection" ? "findOne" : "updateOne";
  if (!MONGO_ACTIONS.has(action)) throw new Error(`MongoDB Data API action '${action}' is not allowed.`);

  const body = {
    dataSource: typeof parsed.dataSource === "string" ? parsed.dataSource : record.metadata.cluster || "Cluster0",
    database: parsed.database ?? record.metadata.database,
    collection: parsed.collection,
    ...parsed
  };

  if (!body.database || !body.collection) throw new Error("MongoDB operations need a database and collection name.");

  return fetch(
    `${MONGO_DATA_ENDPOINT}/app/${encoded(record.metadata.appId)}/endpoint/data/v1/action/${encoded(action)}`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Access-Control-Request-Headers": "*",
        "api-key": record.apiKey,
        "User-Agent": "ApexBySpyroCompanies/1.0"
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
      cache: "no-store"
    }
  );
}

export async function applyDatabaseWrite(
  connector: DatabaseConnectorId,
  body: Record<string, unknown>,
  expectedOperation?: DatabaseOperation
) {
  const provider = body.provider ?? connector;

  if (!isDatabaseProvider(provider) || provider !== connector) {
    throw new Error("The action provider does not match the selected connector.");
  }

  const operation = body.operation ?? expectedOperation;

  if (!isDatabaseOperation(operation) || (expectedOperation && operation !== expectedOperation)) {
    throw new Error("Unsupported database operation.");
  }

  assertDatabaseWriteAllowed({
    provider: provider as DatabaseProvider,
    operation,
    payload: typeof body.payload === "string" ? body.payload : "",
    confirmDestructive: body.confirmDestructive === true
  });

  const resolved = databaseCredentialVault.resolve(connector);
  if (!resolved) throw new Error(`Connect ${connector === "neon" ? "Neon" : "MongoDB"} before applying changes.`);

  const payload = body.payload as string;
  const response =
    connector === "neon" ? await applyNeon(resolved.record, payload) : await applyMongo(resolved.record, payload, operation);

  if (!response.ok) {
    const detail = await response.text().catch(() => "");
    throw new Error(redactDatabaseError(`Database provider returned ${response.status}: ${detail}`, [
      resolved.record.apiKey,
      resolved.record.connectionString
    ]));
  }

  return {
    ok: true,
    provider,
    operation,
    applied: true,
    message: `Applied ${operation} to ${provider} using ${resolved.source === "apex" ? "shared" : "your"} credentials.`
  };
}
