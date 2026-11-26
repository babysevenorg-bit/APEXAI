import { CredentialVault } from "./credentials";
import {
  DATABASE_CONNECTOR_IDS,
  databaseMetadataFromInput,
  maskConnectionString,
  maskSecret,
  toPublicDatabaseStatus,
  validateDatabaseCredentialInput,
  type DatabaseConnectorId,
  type DatabaseConnectorStatus,
  type DatabaseCredentialInput
} from "./database-connectors";

interface StoredRecord {
  connectionString?: string;
  apiKey?: string;
  metadata: Record<string, string>;
  createdAt: string;
  updatedAt: string;
}

function credentialsFile(): string {
  return process.env.APEX_DATABASE_CREDENTIALS_FILE ?? ".data/database-credentials.json";
}

function recordId(connector: DatabaseConnectorId): string {
  return `database:${connector}`;
}

function environmentCredential(connector: DatabaseConnectorId): StoredRecord | null {
  const now = new Date().toISOString();
  const connectionString =
    connector === "neon"
      ? process.env.NEON_DATABASE_URL?.trim() || process.env.DATABASE_URL?.trim()
      : process.env.MONGODB_URI?.trim();
  const apiKey =
    connector === "neon"
      ? process.env.NEON_API_KEY?.trim()
      : process.env.MONGODB_API_KEY?.trim() || process.env.MONGODB_DATA_API_KEY?.trim();

  if (!connectionString && !apiKey) return null;

  return {
    ...(connectionString ? { connectionString } : {}),
    ...(apiKey ? { apiKey } : {}),
    metadata: databaseMetadataFromInput(connector, {
      ...(connectionString ? { connectionString } : {}),
      ...(apiKey ? { apiKey } : {}),
      ...(connector === "neon"
        ? { projectId: process.env.NEON_PROJECT_ID, branchId: process.env.NEON_BRANCH_ID }
        : {
            appId: process.env.MONGODB_DATA_APP_ID,
            cluster: process.env.MONGODB_DATA_CLUSTER
          })
    }),
    createdAt: now,
    updatedAt: now
  };
}

/**
 * Server-only helper around the existing AES-256-GCM credential model.
 * `resolve()` is for server execution; every other public method returns a
 * masked status view safe for a browser.
 */
export class DatabaseCredentialVault {
  private readonly vault: CredentialVault;

  constructor(vault = new CredentialVault(credentialsFile(), process.env.APP_KEY_SECRET ?? "dev-only-insecure-secret")) {
    this.vault = vault;
  }

  private stored(connector: DatabaseConnectorId): StoredRecord | null {
    const record = this.vault.get(recordId(connector)) as unknown as Partial<StoredRecord> | null;
    if (!record || typeof record.updatedAt !== "string" || !record.metadata) return null;
    return record as StoredRecord;
  }

  set(connector: DatabaseConnectorId, input: DatabaseCredentialInput): DatabaseConnectorStatus {
    validateDatabaseCredentialInput(connector, input);

    const previous = this.stored(connector);
    const now = new Date().toISOString();
    const record: StoredRecord = {
      ...(input.connectionString?.trim() ? { connectionString: input.connectionString.trim() } : {}),
      ...(input.apiKey?.trim() ? { apiKey: input.apiKey.trim() } : {}),
      metadata: databaseMetadataFromInput(connector, input),
      createdAt: previous?.createdAt ?? now,
      updatedAt: now
    };

    /*
     * CredentialVault persists the record as AES-256-GCM ciphertext. The
     * `apiKey` field remains the vault's canonical secret field; a connection
     * string travels in `baseUrl` so the same encrypted record shape is reused
     * without a second key derivation path.
     */
    this.vault.set(recordId(connector), {
      apiKey: record.apiKey ?? "",
      baseUrl: record.connectionString ?? "",
      ...record
    });

    return this.status(connector);
  }

  delete(connector: DatabaseConnectorId): void {
    this.vault.delete(recordId(connector));
  }

  resolve(
    connector: DatabaseConnectorId
  ): { record: StoredRecord; source: "user" } | { record: StoredRecord; source: "apex" } | null {
    const stored = this.stored(connector);
    if (stored) return { record: stored, source: "user" };

    const environment = environmentCredential(connector);
    return environment ? { record: environment, source: "apex" } : null;
  }

  status(connector: DatabaseConnectorId): DatabaseConnectorStatus {
    const resolved = this.resolve(connector);
    if (!resolved) return toPublicDatabaseStatus({ configured: false, source: null, metadata: {} });

    const { record, source } = resolved;

    return toPublicDatabaseStatus({
      configured: true,
      source,
      ...(record.connectionString ? { maskedConnectionString: maskConnectionString(record.connectionString) } : {}),
      ...(record.apiKey ? { maskedApiKey: maskSecret(record.apiKey) } : {}),
      metadata: record.metadata,
      updatedAt: record.updatedAt
    });
  }
}

export const databaseCredentialVault = new DatabaseCredentialVault();

export function allDatabaseConnectorStatuses(): Record<DatabaseConnectorId, DatabaseConnectorStatus> {
  return Object.fromEntries(DATABASE_CONNECTOR_IDS.map((id) => [id, databaseCredentialVault.status(id)])) as Record<
    DatabaseConnectorId,
    DatabaseConnectorStatus
  >;
}
