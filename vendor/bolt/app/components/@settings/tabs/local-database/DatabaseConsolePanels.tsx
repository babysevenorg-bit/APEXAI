import { useEffect, useState } from 'react';
import { Button } from '~/components/ui/Button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '~/components/ui/Card';
import {
  DATABASE_CONNECTOR_LABELS,
  type DatabaseConnectorId,
  type DatabaseConnectorStatus,
} from '~/lib/common/databaseConnectors';
import { APEX_DATABASE_PORT, APEX_DATABASE_VIEWER_PATH } from '~/lib/runtime/localDatabaseKit';
import {
  DATABASE_CONSOLE_AREAS,
  fetchLocalDatabaseApi,
  type ApexDatabaseSchemaTable,
} from '~/lib/runtime/localDatabaseSettings';
import type { PreviewInfo } from '~/lib/stores/previews';

interface SchemaResponse {
  tables: ApexDatabaseSchemaTable[];
}

interface QueryResponse {
  columns: string[];
  rows: Record<string, unknown>[];
}

function message(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback;
}

/** Live, read-only schema and SQL views backed by the real ready database preview. */
export function LocalConsolePanel({
  previews,
  onOpenConsole,
}: {
  previews: readonly PreviewInfo[];
  onOpenConsole: () => void;
}) {
  const [tables, setTables] = useState<ApexDatabaseSchemaTable[]>([]);
  const [schemaError, setSchemaError] = useState<string | null>(null);
  const [schemaLoading, setSchemaLoading] = useState(false);
  const [sql, setSql] = useState('SELECT * FROM apex_notes LIMIT 10;');
  const [result, setResult] = useState<QueryResponse | null>(null);
  const [queryError, setQueryError] = useState<string | null>(null);
  const [queryRunning, setQueryRunning] = useState(false);

  const ready = previews.some((preview) => preview.port === APEX_DATABASE_PORT && preview.ready);

  useEffect(() => {
    let active = true;

    if (!ready) {
      setTables([]);
      setSchemaError(null);

      return () => {
        active = false;
      };
    }

    setSchemaLoading(true);

    fetchLocalDatabaseApi<SchemaResponse>(previews, '/schema')
      .then((body) => {
        if (active) {
          setTables(body.tables);
          setSchemaError(null);
        }
      })
      .catch((error: unknown) => {
        if (active) {
          setSchemaError(message(error, 'Could not read the live database schema.'));
        }
      })
      .finally(() => {
        if (active) {
          setSchemaLoading(false);
        }
      });

    return () => {
      active = false;
    };
  }, [previews, ready]);

  async function runQuery() {
    if (!sql.trim()) {
      setQueryError('Enter a read-only SQL statement.');
      return;
    }

    setQueryRunning(true);
    setQueryError(null);

    try {
      const body = await fetchLocalDatabaseApi<QueryResponse>(previews, '/query', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ sql }),
      });

      setResult(body);
    } catch (error) {
      setQueryError(message(error, 'Could not run the query.'));
    } finally {
      setQueryRunning(false);
    }
  }

  return (
    <>
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">Live schema</CardTitle>
          <CardDescription>
            Apex reads tables, columns, keys and relationships from the running database at{' '}
            <code>{APEX_DATABASE_VIEWER_PATH}/api/schema</code>.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3 text-sm">
          {!ready ? (
            <p className="text-xs text-bolt-elements-textSecondary">
              Waiting for the real port {APEX_DATABASE_PORT} preview. Start the sidecar to see the live schema.
            </p>
          ) : schemaError ? (
            <p className="text-xs text-red-500">{schemaError}</p>
          ) : schemaLoading ? (
            <p className="text-xs text-bolt-elements-textSecondary">Reading the live schema…</p>
          ) : tables.length === 0 ? (
            <p className="text-xs text-bolt-elements-textSecondary">
              No tables yet. Add a numbered migration and restart the sidecar.
            </p>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">
              {tables.map((table) => (
                <div key={table.name} className="rounded-md border border-bolt-elements-borderColor p-3">
                  <div className="text-sm font-medium">{table.name}</div>
                  <ul className="mt-2 space-y-1">
                    {table.columns.map((column) => (
                      <li key={column.name} className="flex flex-wrap items-center gap-2 text-xs">
                        <code>{column.name}</code>
                        <span className="text-bolt-elements-textSecondary">{column.dataType}</span>
                        {column.isPrimaryKey && (
                          <span className="rounded bg-yellow-200 px-1 text-[10px] text-yellow-900 dark:bg-yellow-800 dark:text-yellow-100">
                            PK
                          </span>
                        )}
                        {column.foreignKeys.map((link) => (
                          <span
                            key={link.constraint}
                            className="rounded bg-blue-200 px-1 text-[10px] text-blue-900 dark:bg-blue-900 dark:text-blue-100"
                          >
                            → {link.table}.{link.column}
                          </span>
                        ))}
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          )}
          <div className="flex flex-wrap gap-2">
            <Button size="sm" onClick={onOpenConsole} disabled={!ready}>
              Open table editor &amp; ERD in Apex tab
            </Button>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-lg">SQL editor</CardTitle>
          <CardDescription>
            One read-only statement at a time. Row changes are reviewed in the visual console before they apply.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <textarea
            aria-label="Read-only SQL query"
            spellCheck={false}
            value={sql}
            onChange={(event) => setSql(event.target.value)}
            className="min-h-20 w-full rounded-md border border-bolt-elements-borderColor bg-bolt-elements-background-depth-2 p-3 font-mono text-xs"
          />
          <Button size="sm" onClick={() => void runQuery()} disabled={!ready || queryRunning}>
            {queryRunning ? 'Running…' : 'Run read-only query'}
          </Button>
          {queryError && <p className="text-xs text-red-500">{queryError}</p>}
          {result && (
            <div className="overflow-x-auto rounded-md border border-bolt-elements-borderColor">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr>
                    {result.columns.map((column) => (
                      <th key={column} className="border-b border-bolt-elements-borderColor p-2">
                        {column}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {result.rows.map((row, index) => (
                    <tr key={index}>
                      {result.columns.map((column) => (
                        <td key={column} className="border-b border-bolt-elements-borderColor p-2">
                          {row[column] === null ? 'NULL' : String(row[column] ?? '')}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </>
  );
}

/** Cloud connectors expose only server-sanitized status; no query results are invented. */
export function CloudConsolePanel({
  connector,
  status,
  onManage,
}: {
  connector: DatabaseConnectorId;
  status: DatabaseConnectorStatus | undefined;
  onManage: () => void;
}) {
  const configured = !!status?.configured;

  return (
    <>
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">{DATABASE_CONNECTOR_LABELS[connector]} console</CardTitle>
          <CardDescription>
            Credentials stay in Apex&apos;s encrypted server-side vault. This tab only shows sanitized status.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3 text-sm">
          <div className="rounded-md border border-bolt-elements-borderColor p-3">
            <div className="flex items-center justify-between text-sm font-medium">
              <span>{configured ? 'Connected' : 'Not connected'}</span>
              <span className="text-xs text-bolt-elements-textSecondary">{status?.source || 'no source'}</span>
            </div>
            {status?.maskedConnectionString && (
              <p className="mt-2 break-all text-xs text-bolt-elements-textSecondary">
                Connection: <code>{status.maskedConnectionString}</code>
              </p>
            )}
            {status?.maskedApiKey && (
              <p className="mt-1 break-all text-xs text-bolt-elements-textSecondary">
                API key: <code>{status.maskedApiKey}</code>
              </p>
            )}
            {Object.entries(status?.metadata || {}).map(([key, value]) => (
              <p key={key} className="mt-1 text-xs text-bolt-elements-textSecondary">
                {key}: <code>{value}</code>
              </p>
            ))}
            {status?.updatedAt && (
              <p className="mt-1 text-xs text-bolt-elements-textSecondary">Updated: {status.updatedAt}</p>
            )}
          </div>
          <Button size="sm" variant="outline" onClick={onManage}>
            {configured ? 'Manage connector' : 'Connect in Settings'}
          </Button>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-lg">Review-first cloud writes</CardTitle>
          <CardDescription>
            Apex resolves the stored credential server-side and applies database actions only after you review them.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-2 text-xs text-bolt-elements-textSecondary">
          <p>
            Ask Apex in chat to describe the schema or propose a query. The database alert shows the provider, operation
            and a masked connection preview; nothing is applied until you confirm.
          </p>
          <p>
            Cloud table browsing and result previews are not available yet. Apex will not invent tables, rows, or query
            output for {DATABASE_CONNECTOR_LABELS[connector]}.
          </p>
        </CardContent>
      </Card>
    </>
  );
}

/** The full Penguin DB console surface, with deferred areas clearly labelled. */
export function ConsoleAreasPanel() {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-lg">Console areas</CardTitle>
        <CardDescription>
          One connected surface. Live areas are usable now; the rest are connectable but deferred.
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-2 sm:grid-cols-2">
        {DATABASE_CONSOLE_AREAS.map((area) => (
          <div key={area.id} className="rounded-md border border-bolt-elements-borderColor p-3">
            <div className="flex items-center justify-between gap-2 text-sm font-medium">
              <span>{area.label}</span>
              <span
                className={`rounded px-2 py-0.5 text-[10px] ${
                  area.status === 'live'
                    ? 'bg-green-200 text-green-900 dark:bg-green-900 dark:text-green-100'
                    : 'bg-bolt-elements-background-depth-2 text-bolt-elements-textSecondary'
                }`}
              >
                {area.status === 'live' ? 'Live' : 'Connectable'}
              </span>
            </div>
            <p className="mt-1 text-xs text-bolt-elements-textSecondary">{area.detail}</p>
          </div>
        ))}
      </CardContent>
    </Card>
  );
}
