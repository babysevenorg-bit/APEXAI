import { useStore } from '@nanostores/react';
import { useState } from 'react';
import { toast } from 'react-toastify';
import {
  DATABASE_CONNECTOR_LABELS,
  toPublicDatabaseStatus,
  type DatabaseConnectorId,
  type DatabaseConnectorStatus,
} from '~/lib/common/databaseConnectors';
import { databaseApiFetch } from '~/lib/services/databaseApi';
import { databaseConnectorStatuses, setDatabaseConnectorStatus } from '~/lib/stores/databaseConnectors';

interface Props {
  connector: DatabaseConnectorId;
}

interface StatusResponse {
  status?: Partial<DatabaseConnectorStatus>;
  error?: string;
}

const fieldClass =
  'mt-1 w-full rounded-md border border-bolt-elements-borderColor bg-bolt-elements-background-depth-1 px-3 py-2 text-sm text-bolt-elements-textPrimary placeholder:text-bolt-elements-textSecondary focus:outline-none focus:ring-2 focus:ring-bolt-elements-borderColorActive';

/** Secret values live in component state only for the duration of one submit. */
export function DatabaseConnectorConfig({ connector }: Props) {
  const statuses = useStore(databaseConnectorStatuses);
  const status = statuses[connector];
  const [connectionString, setConnectionString] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [projectId, setProjectId] = useState('');
  const [branchId, setBranchId] = useState('');
  const [appId, setAppId] = useState('');
  const [cluster, setCluster] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const label = DATABASE_CONNECTOR_LABELS[connector];

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);

    try {
      const response = await databaseApiFetch(`/database/${connector}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...(connectionString.trim() ? { connectionString: connectionString.trim() } : {}),
          ...(apiKey.trim() ? { apiKey: apiKey.trim() } : {}),
          ...(projectId.trim() ? { projectId: projectId.trim() } : {}),
          ...(branchId.trim() ? { branchId: branchId.trim() } : {}),
          ...(appId.trim() ? { appId: appId.trim() } : {}),
          ...(cluster.trim() ? { cluster: cluster.trim() } : {}),
        }),
      });

      const data = (await response.json()) as StatusResponse;

      if (!response.ok) {
        throw new Error(data.error || `${label} could not be saved.`);
      }

      setDatabaseConnectorStatus(connector, toPublicDatabaseStatus(data.status));
      setConnectionString('');
      setApiKey('');
      toast.success(`${label} is connected. Apex stores the credential encrypted on the server.`);
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : `${label} could not be saved.`);
    } finally {
      setBusy(false);
    }
  };

  const disconnect = async () => {
    setBusy(true);
    setError(null);

    try {
      const response = await databaseApiFetch(`/database/${connector}`, { method: 'DELETE' });
      const data = (await response.json()) as StatusResponse;

      if (!response.ok) {
        throw new Error(data.error || `${label} could not be disconnected.`);
      }

      setDatabaseConnectorStatus(connector, toPublicDatabaseStatus(data.status));
      toast.info(`${label} is disconnected.`);
    } catch (disconnectError) {
      setError(disconnectError instanceof Error ? disconnectError.message : `${label} could not be disconnected.`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <h3 className="text-sm font-semibold text-bolt-elements-textPrimary">{label} connector</h3>
        <p className="mt-1 text-xs text-bolt-elements-textSecondary">
          Apex encrypts credentials with AES-256-GCM on the server. Only masked previews and non-secret metadata are
          shown here; no connection string or API key is stored in the browser.
        </p>
      </div>

      <div className="rounded-lg border border-bolt-elements-borderColor bg-bolt-elements-background-depth-2 p-4 text-sm">
        <p className="text-bolt-elements-textPrimary">
          Status: {status.configured ? 'Connected' : 'Not connected'}
          {status.source ? ` (${status.source === 'apex' ? 'shared Apex environment' : 'your credential'})` : ''}
        </p>
        {status.maskedConnectionString && (
          <p className="mt-1 break-all font-mono text-xs text-bolt-elements-textSecondary">
            Connection: {status.maskedConnectionString}
          </p>
        )}
        {status.maskedApiKey && (
          <p className="mt-1 font-mono text-xs text-bolt-elements-textSecondary">API key: {status.maskedApiKey}</p>
        )}
        {Object.entries(status.metadata).map(([key, value]) => (
          <p key={key} className="mt-1 text-xs text-bolt-elements-textSecondary">
            {key}: {value}
          </p>
        ))}
        {status.updatedAt && (
          <p className="mt-1 text-xs text-bolt-elements-textSecondary">Updated: {status.updatedAt}</p>
        )}
      </div>

      <form onSubmit={(event) => void save(event)} className="space-y-3">
        <label className="block text-sm" htmlFor={`${connector}-connection-string`}>
          Connection string
          <input
            id={`${connector}-connection-string`}
            className={fieldClass}
            type="password"
            autoComplete="new-password"
            value={connectionString}
            onChange={(event) => setConnectionString(event.target.value)}
            placeholder={
              connector === 'neon' ? 'postgresql://user:password@host/db' : 'mongodb+srv://user:password@host/db'
            }
          />
        </label>
        <label className="block text-sm" htmlFor={`${connector}-api-key`}>
          API key
          <input
            id={`${connector}-api-key`}
            className={fieldClass}
            type="password"
            autoComplete="new-password"
            value={apiKey}
            onChange={(event) => setApiKey(event.target.value)}
            placeholder={connector === 'neon' ? 'Neon management API key' : 'MongoDB Data API key'}
          />
        </label>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block text-sm" htmlFor={`${connector}-project-id`}>
            {connector === 'neon' ? 'Project ID' : 'Data API app ID'}
            <input
              id={`${connector}-project-id`}
              className={fieldClass}
              value={connector === 'neon' ? projectId : appId}
              onChange={(event) =>
                connector === 'neon' ? setProjectId(event.target.value) : setAppId(event.target.value)
              }
            />
          </label>
          <label className="block text-sm" htmlFor={`${connector}-secondary-id`}>
            {connector === 'neon' ? 'Branch ID' : 'Cluster'}
            <input
              id={`${connector}-secondary-id`}
              className={fieldClass}
              value={connector === 'neon' ? branchId : cluster}
              onChange={(event) =>
                connector === 'neon' ? setBranchId(event.target.value) : setCluster(event.target.value)
              }
            />
          </label>
        </div>
        {error && (
          <p role="alert" className="text-sm text-bolt-elements-icon-error">
            {error}
          </p>
        )}
        <div className="flex gap-2">
          <button
            type="submit"
            disabled={busy}
            className="rounded-md border border-bolt-elements-borderColorActive bg-bolt-elements-item-backgroundAccent px-3 py-2 text-sm font-medium text-bolt-elements-item-contentAccent disabled:opacity-60"
          >
            {busy ? 'Saving…' : `Save ${label} credential`}
          </button>
          <button
            type="button"
            onClick={() => void disconnect()}
            disabled={busy || !status.configured}
            className="rounded-md border border-bolt-elements-borderColor px-3 py-2 text-sm text-bolt-elements-textSecondary disabled:opacity-60"
          >
            Disconnect
          </button>
        </div>
      </form>

      <p className="text-xs text-bolt-elements-textSecondary">
        Generated apps should read DATABASE_URL / NEON_API_KEY or MONGODB_URI from their environment and ship portable
        SQL dump files for review before a migration is applied.
      </p>
    </div>
  );
}
