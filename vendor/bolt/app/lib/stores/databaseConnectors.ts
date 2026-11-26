import { atom, map } from 'nanostores';
import {
  DATABASE_CONNECTOR_IDS,
  toPublicDatabaseStatus,
  type DatabaseConnectorId,
  type DatabaseConnectorStatus,
} from '~/lib/common/databaseConnectors';
import { fetchDatabaseStatuses } from '~/lib/services/databaseApi';

function emptyStatus(): DatabaseConnectorStatus {
  return toPublicDatabaseStatus({ configured: false, source: null, metadata: {} });
}

/** Metadata only. Connection strings and API keys never enter renderer stores. */
export const databaseConnectorStatuses = map<Record<DatabaseConnectorId, DatabaseConnectorStatus>>({
  neon: emptyStatus(),
  mongodb: emptyStatus(),
});

export const databaseConnectorErrors = atom<string | null>(null);
export const databaseConnectorsLoading = atom(false);

export function setDatabaseConnectorStatus(connector: DatabaseConnectorId, status: Partial<DatabaseConnectorStatus>) {
  databaseConnectorStatuses.setKey(connector, toPublicDatabaseStatus(status));
}

export async function refreshDatabaseConnectorStatuses(): Promise<void> {
  databaseConnectorsLoading.set(true);
  databaseConnectorErrors.set(null);

  try {
    const statuses = await fetchDatabaseStatuses();

    for (const connector of DATABASE_CONNECTOR_IDS) {
      setDatabaseConnectorStatus(connector, statuses[connector]);
    }
  } catch (error) {
    databaseConnectorErrors.set(error instanceof Error ? error.message : 'Could not load connector status.');
  } finally {
    databaseConnectorsLoading.set(false);
  }
}
