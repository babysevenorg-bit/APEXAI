import {
  DATABASE_CONNECTOR_IDS,
  toPublicDatabaseStatus,
  type DatabaseConnectorId,
  type DatabaseConnectorStatus,
} from '~/lib/common/databaseConnectors';

/**
 * Calls the database connector API without ever persisting a credential in the
 * renderer. Packaged Electron serves `/apex-api`; the workbench dev server uses
 * `/api`, so a 404 falls back once.
 */
export async function databaseApiFetch(path: string, init?: RequestInit): Promise<Response> {
  const normalized = path.startsWith('/') ? path : `/${path}`;
  const primary = await fetch(`/apex-api${normalized}`, init);

  if (primary.status !== 404) {
    return primary;
  }

  return fetch(`/api${normalized}`, init);
}

export async function fetchDatabaseStatuses(): Promise<Record<DatabaseConnectorId, DatabaseConnectorStatus>> {
  const response = await databaseApiFetch('/database', { cache: 'no-store' });

  if (!response.ok) {
    throw new Error('Database connector status is unavailable.');
  }

  const payload = (await response.json()) as { connectors?: Partial<Record<DatabaseConnectorId, unknown>> };
  const result = {} as Record<DatabaseConnectorId, DatabaseConnectorStatus>;

  for (const connector of DATABASE_CONNECTOR_IDS) {
    const status = payload.connectors?.[connector] as Partial<DatabaseConnectorStatus> | undefined;
    result[connector] = toPublicDatabaseStatus(status);
  }

  return result;
}
