/*
 * Apex server-only connector vault.
 *
 * Connection strings and API keys are encrypted with AES-256-GCM before they
 * touch disk. Routes only ever return `toPublicDatabaseStatus` views: status,
 * source, masked values, non-secret metadata and updatedAt.
 */

import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import {
  DATABASE_CONNECTOR_IDS,
  databaseMetadataFromInput,
  maskConnectionString,
  maskSecret,
  toPublicDatabaseStatus,
  validateDatabaseCredentialInput,
  type DatabaseConnectorId,
  type DatabaseConnectorStatus,
  type DatabaseCredentialInput,
} from '~/lib/common/databaseConnectors';

interface StoredRecord {
  connectionString?: string;
  apiKey?: string;
  metadata: Record<string, string>;
  createdAt: string;
  updatedAt: string;
}

interface EncryptedRecord {
  iv: string;
  tag: string;
  payload: string;
}

type VaultFile = Record<string, EncryptedRecord>;

function vaultFile(): string {
  const configured = process.env.APEX_DATABASE_CREDENTIALS_FILE?.trim();

  return resolve(configured || '.data/database-credentials.json');
}

function vaultKey(secret: string): Buffer {
  return createHash('sha256').update(secret).digest();
}

function recordId(connector: DatabaseConnectorId): string {
  return `database:${connector}`;
}

function isStoredRecord(value: unknown): value is StoredRecord {
  return Boolean(value && typeof value === 'object' && typeof (value as StoredRecord).updatedAt === 'string');
}

export class DatabaseCredentialVault {
  private readonly _filePath: string;
  private readonly _key: Buffer;

  constructor(filePath = vaultFile(), secret = process.env.APP_KEY_SECRET ?? 'dev-only-insecure-secret') {
    this._filePath = resolve(filePath);
    this._key = vaultKey(secret);
  }

  private _read(): VaultFile {
    if (!existsSync(this._filePath)) {
      return {};
    }

    try {
      const parsed = JSON.parse(readFileSync(this._filePath, 'utf8')) as VaultFile;
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
      return {};
    }
  }

  private _write(vault: VaultFile): void {
    mkdirSync(dirname(this._filePath), { recursive: true });
    writeFileSync(this._filePath, JSON.stringify(vault, null, 2), { mode: 0o600 });
  }

  private _encrypt(record: StoredRecord): EncryptedRecord {
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', this._key, iv);
    const payload = Buffer.concat([cipher.update(JSON.stringify(record), 'utf8'), cipher.final()]);

    return {
      iv: iv.toString('base64url'),
      tag: cipher.getAuthTag().toString('base64url'),
      payload: payload.toString('base64url'),
    };
  }

  private _decrypt(record: EncryptedRecord): StoredRecord | null {
    try {
      const decipher = createDecipheriv('aes-256-gcm', this._key, Buffer.from(record.iv, 'base64url'));
      decipher.setAuthTag(Buffer.from(record.tag, 'base64url'));

      const decoded = Buffer.concat([
        decipher.update(Buffer.from(record.payload, 'base64url')),
        decipher.final(),
      ]).toString('utf8');

      const parsed = JSON.parse(decoded) as StoredRecord;

      return isStoredRecord(parsed) ? parsed : null;
    } catch {
      return null;
    }
  }

  get(connector: DatabaseConnectorId): StoredRecord | null {
    const encrypted = this._read()[recordId(connector)];
    return encrypted ? this._decrypt(encrypted) : null;
  }

  set(connector: DatabaseConnectorId, input: DatabaseCredentialInput): DatabaseConnectorStatus {
    validateDatabaseCredentialInput(connector, input);

    const vault = this._read();
    const previous = this.get(connector);
    const now = new Date().toISOString();

    const record: StoredRecord = {
      ...(typeof input.connectionString === 'string' && input.connectionString.trim()
        ? { connectionString: input.connectionString.trim() }
        : {}),
      ...(typeof input.apiKey === 'string' && input.apiKey.trim() ? { apiKey: input.apiKey.trim() } : {}),
      metadata: databaseMetadataFromInput(connector, input),
      createdAt: previous?.createdAt ?? now,
      updatedAt: now,
    };

    vault[recordId(connector)] = this._encrypt(record);
    this._write(vault);

    return this.status(connector);
  }

  delete(connector: DatabaseConnectorId): void {
    const vault = this._read();
    delete vault[recordId(connector)];
    this._write(vault);
  }

  /** Raw record for server-side execution only. Never serialize it to a response. */
  resolve(
    connector: DatabaseConnectorId,
  ): { record: StoredRecord; source: 'user' } | { record: StoredRecord; source: 'apex' } | null {
    const stored = this.get(connector);

    if (stored) {
      return { record: stored, source: 'user' };
    }

    const fromEnvironment = environmentCredential(connector);

    return fromEnvironment ? { record: fromEnvironment, source: 'apex' } : null;
  }

  status(connector: DatabaseConnectorId): DatabaseConnectorStatus {
    const resolved = this.resolve(connector);

    if (!resolved) {
      return toPublicDatabaseStatus({ configured: false, source: null, metadata: {} });
    }

    const { record, source } = resolved;

    return toPublicDatabaseStatus({
      configured: true,
      source,
      ...(record.connectionString ? { maskedConnectionString: maskConnectionString(record.connectionString) } : {}),
      ...(record.apiKey ? { maskedApiKey: maskSecret(record.apiKey) } : {}),
      metadata: record.metadata,
      updatedAt: record.updatedAt,
    });
  }
}

function environmentCredential(connector: DatabaseConnectorId): StoredRecord | null {
  const now = new Date().toISOString();

  const connectionString =
    connector === 'neon'
      ? process.env.NEON_DATABASE_URL?.trim() || process.env.DATABASE_URL?.trim()
      : process.env.MONGODB_URI?.trim();
  const apiKey =
    connector === 'neon'
      ? process.env.NEON_API_KEY?.trim()
      : process.env.MONGODB_API_KEY?.trim() || process.env.MONGODB_DATA_API_KEY?.trim();

  if (!connectionString && !apiKey) {
    return null;
  }

  return {
    ...(connectionString ? { connectionString } : {}),
    ...(apiKey ? { apiKey } : {}),
    metadata: databaseMetadataFromInput(connector, {
      ...(connectionString ? { connectionString } : {}),
      ...(apiKey ? { apiKey } : {}),
      ...(connector === 'neon'
        ? {
            projectId: process.env.NEON_PROJECT_ID,
            branchId: process.env.NEON_BRANCH_ID,
          }
        : { appId: process.env.MONGODB_DATA_APP_ID, baseUrl: process.env.MONGODB_DATA_API_URL }),
    }),
    createdAt: now,
    updatedAt: now,
  };
}

export const databaseCredentialVault = new DatabaseCredentialVault();

export function allDatabaseConnectorStatuses(): Record<DatabaseConnectorId, DatabaseConnectorStatus> {
  return Object.fromEntries(DATABASE_CONNECTOR_IDS.map((id) => [id, databaseCredentialVault.status(id)])) as Record<
    DatabaseConnectorId,
    DatabaseConnectorStatus
  >;
}
