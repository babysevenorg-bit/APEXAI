/*
 * Penguin DB client. The HTTP API is served by the sidecar in
 * server/apex-db.mjs. Set VITE_APEX_DB_URL to its preview URL when the
 * generated app is served from a different port, or use configureApexDb().
 * No credentials belong in this file.
 */

const DEFAULT_BASE = '/_apex/db';

function initialBaseUrl() {
  const env = (import.meta as ImportMeta & { env?: Record<string, string | undefined> }).env;
  if (env && typeof env.VITE_APEX_DB_URL === 'string' && env.VITE_APEX_DB_URL.trim()) {
    return env.VITE_APEX_DB_URL.trim();
  }
  if (typeof window !== 'undefined') {
    const global = window as Window & { __APEX_DB_URL__?: string };
    if (global.__APEX_DB_URL__) {
      return global.__APEX_DB_URL__;
    }
  }
  return DEFAULT_BASE;
}

let baseUrl = initialBaseUrl().replace(/\/$/, '');

export function configureApexDb(options: { baseUrl?: string }) {
  if (options.baseUrl && options.baseUrl.trim()) {
    baseUrl = options.baseUrl.trim().replace(/\/$/, '');
  }
  return baseUrl;
}

function endpoint(name: string) {
  if (/^https?:\/\//i.test(baseUrl)) {
    return new URL(name, baseUrl + '/').toString();
  }
  return baseUrl + name;
}

async function readJson<T>(response: Response): Promise<T> {
  const body = (await response.json()) as T & { error?: string };
  if (!response.ok || body.error) {
    throw new Error(body.error || 'Penguin DB request failed (' + response.status + ').');
  }
  return body;
}

export async function apexDbHealth(): Promise<{ ok: boolean; engine: string; port: number }> {
  const response = await fetch(endpoint('/api/health'));
  return readJson(response);
}

export async function apexDbTables(): Promise<string[]> {
  const response = await fetch(endpoint('/api/tables'));
  const body = await readJson<{ tables: string[] }>(response);
  return body.tables;
}

export interface ApexDbColumn {
  name: string;
  dataType: string;
  isNullable: boolean;
  isPrimaryKey: boolean;
  columnDefault: string | null;
  foreignKeys: Array<{ table: string; column: string; constraint: string }>;
}

export async function apexDbSchema(): Promise<Array<{ name: string; columns: ApexDbColumn[] }>> {
  const response = await fetch(endpoint('/api/schema'));
  const body = await readJson<{ tables: Array<{ name: string; columns: ApexDbColumn[] }> }>(response);
  return body.tables;
}

export async function apexDbRows<T extends Record<string, unknown>>(table: string, limit = 50) {
  const query = new URLSearchParams({ table, limit: String(limit) });
  const response = await fetch(endpoint('/api/rows?' + query.toString()));
  return readJson<{ table: string; columns: string[]; rows: T[] }>(response);
}

export async function apexDbQuery<T extends Record<string, unknown>>(sql: string) {
  const response = await fetch(endpoint('/api/query'), {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ sql }),
  });
  return readJson<{ columns: string[]; rows: T[] }>(response);
}

export interface ApexDbMutation {
  operation: 'INSERT' | 'UPDATE' | 'DELETE';
  table: string;
  values: Record<string, unknown>;
  where?: Record<string, unknown>;
}

export interface ApexDbMutationRequest extends Partial<ApexDbMutation> {
  operations?: ApexDbMutation[];
  fingerprint?: string;
  confirmation?: string;
}

/** First call reviews the SQL; only a call with the exact fingerprint and confirmation applies it. */
export async function apexDbMutate<T extends Record<string, unknown>>(mutation: ApexDbMutationRequest) {
  const response = await fetch(endpoint('/api/mutate'), {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(mutation),
  });
  return readJson<
    | {
        requiresConfirmation: true;
        operation: string;
        table: string;
        statement: string;
        fingerprint: string;
        confirmation: string;
        operationCount: number;
        parameterCount: number;
      }
    | { applied: true; operationCount: number; operation: string; table: string; rows: T[]; fingerprint: string }
  >(response);
}

export interface PenguinConfigResponse {
  version: 1;
  name: string;
  mode: 'server' | 'serverless';
  location: 'local-project';
  permissions: { rowOwnership: boolean; privateBucketsByDefault: boolean; allowAnonymousRead: boolean };
  buckets: Array<{ name: string; private: boolean }>;
  port: number;
  viewer: string;
}

export interface PenguinBucket {
  name: string;
  is_private: boolean;
  created_at: string;
}

export interface PenguinObject {
  id: number;
  bucket: string;
  object_name: string;
  content_type: string;
  size_bytes: number;
  owner: string;
  created_at: string;
}

export async function apexPenguinConfig() {
  const response = await fetch(endpoint('/api/penguin/config'));
  return readJson<PenguinConfigResponse>(response);
}

export async function apexPenguinBuckets() {
  const response = await fetch(endpoint('/api/penguin/buckets'));
  return readJson<{ buckets: PenguinBucket[] }>(response);
}

export async function apexPenguinObjects(bucket: string) {
  const query = new URLSearchParams({ bucket });
  const response = await fetch(endpoint('/api/penguin/objects?' + query.toString()));
  return readJson<{ objects: PenguinObject[] }>(response);
}

export async function apexPenguinUpload(options: {
  bucket: string;
  name: string;
  content: string;
  contentType?: string;
  owner?: string;
}) {
  const bytes = new TextEncoder().encode(options.content);
  let binary = '';
  bytes.forEach((byte) => { binary += String.fromCharCode(byte); });
  const response = await fetch(endpoint('/api/penguin/objects'), {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      bucket: options.bucket,
      name: options.name,
      contentType: options.contentType || 'text/plain; charset=utf-8',
      owner: options.owner || 'local',
      contentBase64: btoa(binary)
    })
  });
  return readJson<{ object: { bucket: string; name: string; sizeBytes: number; contentType: string; owner: string } }>(response);
}

export function apexPenguinDownloadUrl(bucket: string, name: string) {
  const query = new URLSearchParams({ bucket, name });
  return endpoint('/api/penguin/objects/download?' + query.toString());
}

export interface PenguinRegistration {
  handle: string;
  email: string;
  displayName: string;
  owner?: string;
}

function registrationValues(registration: PenguinRegistration) {
  return {
    handle: registration.handle.trim().toLowerCase(),
    email: registration.email.trim(),
    display_name: registration.displayName.trim(),
    owner: registration.owner?.trim() || 'local'
  };
}

/** First half of a review-first signup: returns the exact SQL for the user to approve. */
export function apexPenguinRegisterRequest(registration: PenguinRegistration) {
  return apexDbMutate({ operation: 'INSERT', table: 'penguin_users', values: registrationValues(registration) });
}

/** Applies a reviewed signup only with the envelope's exact fingerprint and confirmation. */
export function apexPenguinRegisterApply(
  registration: PenguinRegistration,
  envelope: { fingerprint: string; confirmation: string },
) {
  return apexDbMutate({
    operation: 'INSERT',
    table: 'penguin_users',
    values: registrationValues(registration),
    fingerprint: envelope.fingerprint,
    confirmation: envelope.confirmation,
  });
}