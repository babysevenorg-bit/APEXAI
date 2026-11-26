/*
 * Apex server-only database write adapter.
 *
 * No database driver is bundled into the workbench: Neon is applied through its
 * documented management SQL endpoint and MongoDB through the Data API. The
 * adapter never returns upstream bodies verbatim and redacts every known secret
 * before an error reaches a route (and therefore the browser).
 */

import { databaseCredentialVault } from './credential-vault';
import {
  assertDatabaseWriteAllowed,
  redactDatabaseError,
  type DatabaseConnectorId,
  type DatabaseCredentialSource,
  type DatabaseOperation,
  type DatabaseProvider,
} from '~/lib/common/databaseConnectors';

export interface DatabaseWriteRequest {
  provider: DatabaseProvider;
  operation: DatabaseOperation;
  payload: string;
  confirmDestructive?: boolean;
}

export interface DatabaseWriteResult {
  ok: true;
  provider: DatabaseProvider;
  operation: DatabaseOperation;
  applied: boolean;
  message: string;
}

const NEON_SQL_ENDPOINT = 'https://console.neon.tech/api/v2/projects';
const MONGO_DATA_ENDPOINT = 'https://data.mongodb-api.com';
const UPSTREAM_TIMEOUT_MS = 30_000;

function encoded(value: string): string {
  return encodeURIComponent(value.slice(0, 256));
}

function secretsFrom(record: { connectionString?: string; apiKey?: string }): string[] {
  return [record.connectionString, record.apiKey].filter((value): value is string => Boolean(value));
}

async function neonSql(record: { apiKey?: string; metadata: Record<string, string> }, sql: string) {
  if (!record.apiKey) {
    throw new Error('Add a Neon API key before applying changes.');
  }

  const projectId = record.metadata.projectId;
  const branchId = record.metadata.branchId;

  if (!projectId || !branchId) {
    throw new Error('Add the Neon project ID and branch ID before applying changes.');
  }

  const endpoint = `${NEON_SQL_ENDPOINT}/${encoded(projectId)}/branches/${encoded(branchId)}/sql`;

  return fetch(endpoint, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${record.apiKey}`,
      'Content-Type': 'application/json',
      'User-Agent': 'ApexBySpyroCompanies/1.0',
    },
    body: JSON.stringify({ query: sql }),
    signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
    cache: 'no-store',
  });
}

const MONGO_DATA_ACTIONS = new Set(['findOne', 'insertOne', 'updateOne', 'deleteOne', 'aggregate', 'findMany']);

async function mongoDataApi(
  record: { apiKey?: string; metadata: Record<string, string> },
  operation: DatabaseOperation,
  payload: string,
) {
  if (!record.apiKey || !record.metadata.appId) {
    throw new Error('Add a MongoDB Data API key and app ID before applying changes.');
  }

  let parsed: Record<string, unknown>;

  try {
    const value = JSON.parse(payload) as unknown;

    if (!value || typeof value !== 'object' || Array.isArray(value)) {
      throw new Error('MongoDB operations must be a JSON object.');
    }

    parsed = value as Record<string, unknown>;
  } catch (error) {
    throw error instanceof Error ? error : new Error('MongoDB operations must be a JSON object.');
  }

  const action =
    typeof parsed.action === 'string' ? parsed.action : operation === 'collection' ? 'findOne' : 'updateOne';

  if (!MONGO_DATA_ACTIONS.has(action)) {
    throw new Error(`MongoDB Data API action '${action}' is not allowed.`);
  }

  const endpoint = `${MONGO_DATA_ENDPOINT}/app/${encoded(record.metadata.appId)}/endpoint/data/v1/action/${encoded(action)}`;

  const body = {
    dataSource: typeof parsed.dataSource === 'string' ? parsed.dataSource : record.metadata.cluster || 'Cluster0',
    database: parsed.database ?? record.metadata.database,
    collection: parsed.collection,
    ...parsed,
  };

  if (!body.database || !body.collection) {
    throw new Error('MongoDB operations need a database and collection name.');
  }

  return fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Access-Control-Request-Headers': '*',
      'api-key': record.apiKey,
      'User-Agent': 'ApexBySpyroCompanies/1.0',
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
    cache: 'no-store',
  });
}

export async function executeDatabaseWrite(
  connector: DatabaseConnectorId,
  request: DatabaseWriteRequest,
): Promise<DatabaseWriteResult> {
  assertDatabaseWriteAllowed(request);

  if (request.provider !== connector) {
    throw new Error('The action provider does not match the selected connector.');
  }

  if ((request.provider as string) === 'supabase') {
    throw new Error('Use the existing Supabase query route for Supabase actions.');
  }

  const resolved: {
    record: { connectionString?: string; apiKey?: string; metadata: Record<string, string> };
    source: DatabaseCredentialSource;
  } | null = databaseCredentialVault.resolve(connector);

  if (!resolved) {
    throw new Error(`Connect ${connector === 'neon' ? 'Neon' : 'MongoDB'} before applying changes.`);
  }

  const secrets = secretsFrom(resolved.record);

  const response =
    request.provider === 'neon'
      ? await neonSql(resolved.record, request.payload)
      : await mongoDataApi(resolved.record, request.operation, request.payload);

  if (!response.ok) {
    const detail = await response.text().catch(() => '');
    throw new Error(redactDatabaseError(`Database provider returned ${response.status}: ${detail}`, secrets));
  }

  return {
    ok: true,
    provider: request.provider,
    operation: request.operation,
    applied: true,
    message: `Applied ${request.operation} to ${request.provider} using ${resolved.source === 'apex' ? 'shared' : 'your'} credentials.`,
  };
}
