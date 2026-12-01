import { useStore } from '@nanostores/react';
import { useState } from 'react';
import { toast } from 'react-toastify';
import { CloudConsolePanel, ConsoleAreasPanel, LocalConsolePanel } from './DatabaseConsolePanels';
import { Button } from '~/components/ui/Button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '~/components/ui/Card';
import { openApexDatabaseTab, openApexSettings, openPenguinAssistant } from '~/lib/apex-navigation';
import { DATABASE_CONNECTOR_LABELS, type DatabaseConnectorId } from '~/lib/common/databaseConnectors';
import { usePenguinDatabase } from '~/lib/hooks/usePenguinDatabase';
import { EXTERNAL_ACCESS_COPY } from '~/lib/runtime/localDatabaseSettings';
import {
  PENGUIN_MODE_DETAILS,
  parsePenguinSetup,
  type PenguinMode,
  type PenguinSetup,
} from '~/lib/runtime/penguinDatabase';
import { databaseConnectorStatuses } from '~/lib/stores/databaseConnectors';
import { workbenchStore } from '~/lib/stores/workbench';
import { classNames } from '~/utils/classNames';
import { WORK_DIR } from '~/utils/constants';
import { path } from '~/utils/path';

const cloudConnectorIds: DatabaseConnectorId[] = ['neon', 'mongodb'];
type DatabaseSource = 'local' | DatabaseConnectorId;

const databasePages = [
  { id: 'overview', label: 'Overview' },
  { id: 'setup', label: 'Setup' },
  { id: 'live-console', label: 'Live console' },
  { id: 'manage-data', label: 'Manage data' },
  { id: 'connectable', label: 'Connectable' },
] as const;

type DatabasePage = (typeof databasePages)[number]['id'];

function StatusDot({ active }: { active: boolean }) {
  return (
    <span
      className={`inline-block h-2 w-2 rounded-full ${active ? 'bg-green-500' : 'bg-bolt-elements-textSecondary'}`}
      aria-hidden="true"
    />
  );
}

export default function LocalDatabaseTab() {
  const connectorStatuses = useStore(databaseConnectorStatuses);
  const [source, setSource] = useState<DatabaseSource>('local');
  const [page, setPage] = useState<DatabasePage>('overview');
  const controller = usePenguinDatabase();
  const { busy, config, files, state } = controller;

  const [setup, setSetup] = useState<PenguinSetup>({
    name: config.name,
    mode: config.mode,
    location: config.location,
    permissions: { ...config.permissions },
    buckets: config.buckets.map((bucket) => ({ ...bucket })),
  });

  function bucketInput(): string {
    return setup.buckets.map((bucket) => bucket.name).join(', ');
  }

  function updateBucketInput(value: string) {
    const names = value
      .split(',')
      .map((name) => name.trim().toLowerCase())
      .filter(Boolean);
    const buckets = names.map((name) => ({
      name,
      private:
        setup.buckets.find((bucket) => bucket.name === name)?.private ?? setup.permissions.privateBucketsByDefault,
    }));

    setSetup((current) => ({ ...current, buckets }));
  }

  async function handleSetup(startServer: boolean) {
    const normalized = parsePenguinSetup({
      ...setup,
      buckets: setup.buckets.map((bucket) => ({
        name: bucket.name,
        private: setup.permissions.privateBucketsByDefault ? true : bucket.private,
      })),
    });

    if (!normalized) {
      toast.error('Use a 2-48 character name and one or more lowercase bucket names.');
      return;
    }

    try {
      await controller.setupPenguin(normalized);

      if (startServer) {
        await controller.startLocalServer();
        toast.info('Supabase is starting in the Apex terminal. Studio is at http://localhost:54323 when ready.');
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not set up the database.');
    }
  }

  async function copyValue(value: string | undefined, label: string) {
    if (!value) {
      return;
    }

    try {
      await navigator.clipboard.writeText(value);
      toast.success(`${label} copied.`);
    } catch {
      toast.error(`Could not copy ${label.toLowerCase()}.`);
    }
  }

  function handleOpenViewer() {
    if (!state.viewerUrl) {
      toast.error('Add the Supabase kit first, then run "npx supabase start".');
      return;
    }

    openApexDatabaseTab();
  }

  const apiExample = state.apiBaseUrl
    ? [
        `curl ${state.healthUrl}`,
        `curl ${state.apiBaseUrl}/schema`,
        `curl -X POST ${state.apiBaseUrl}/query \\`,
        `  -H 'content-type: application/json' \\`,
        `  -d '{"sql":"select * from public.items limit 10;"}'`,
      ].join('\n')
    : 'Add the Supabase kit to see the real bridge endpoints for this project.';

  const localOnlyNotice = (
    <p className="text-sm text-bolt-elements-textSecondary">
      Select Supabase local on the Live console page to view local database details.
    </p>
  );

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-semibold">Database Console</h2>
        <p className="mt-1 text-sm text-bolt-elements-textSecondary">
          Apex uses Supabase local: Postgres, Auth, Storage and Studio on your host. The console reads the real schema
          and keeps queries read-only; the database assistant lives in a side chat you open when you need it.
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          <Button size="sm" onClick={openPenguinAssistant}>
            Open database assistant
          </Button>
          <Button size="sm" variant="outline" onClick={handleOpenViewer} disabled={!state.viewerUrl}>
            Open Studio in Apex tab
          </Button>
        </div>
      </div>

      <nav aria-label="Database pages" className="flex flex-wrap gap-1 border-b border-bolt-elements-borderColor">
        {databasePages.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setPage(item.id)}
            aria-current={page === item.id ? 'page' : undefined}
            className={classNames(
              'appearance-none rounded-lg border px-3 py-1.5 text-sm font-medium transition-colors',
              page === item.id
                ? 'border-bolt-elements-borderColorActive bg-bolt-elements-item-backgroundAccent text-bolt-elements-item-contentAccent'
                : 'border-bolt-elements-borderColor bg-transparent text-bolt-elements-textSecondary hover:border-bolt-elements-borderColorActive hover:text-bolt-elements-textPrimary',
            )}
          >
            {item.label}
          </button>
        ))}
      </nav>

      {page === 'overview' && (
        <div className="space-y-6">
          {source === 'local' ? (
            <Card>
              <CardHeader>
                <CardTitle className="text-lg">Status</CardTitle>
                <CardDescription>Live state for the current project only.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-3 text-sm">
                <div className="flex flex-wrap items-center gap-4">
                  <span className="flex items-center gap-2">
                    <StatusDot active={state.provisioned} /> Kit files
                  </span>
                  <span className="flex items-center gap-2">
                    <StatusDot active={state.ready} /> Server ready
                  </span>
                  <span>API port {state.port}</span>
                </div>
                {state.viewerUrl && (
                  <div className="space-y-1">
                    <p className="text-xs text-bolt-elements-textSecondary">Studio URL</p>
                    <button
                      type="button"
                      onClick={() => void copyValue(state.viewerUrl, 'Studio URL')}
                      className="break-all text-left text-xs text-accent-500 hover:underline"
                    >
                      {state.viewerUrl}
                    </button>
                  </div>
                )}
                <pre className="overflow-x-auto rounded-md border border-bolt-elements-borderColor bg-bolt-elements-background-depth-2 p-3 text-xs">
                  {apiExample}
                </pre>
                <p className="text-xs text-bolt-elements-textSecondary">
                  {EXTERNAL_ACCESS_COPY.status}. {EXTERNAL_ACCESS_COPY.detail}
                </p>
              </CardContent>
            </Card>
          ) : (
            localOnlyNotice
          )}
        </div>
      )}

      {page === 'setup' && (
        <Card>
          <CardHeader>
            <CardTitle className="text-lg">Project database settings</CardTitle>
            <CardDescription>
              These settings are reviewable project metadata. The real Supabase stack is configured by
              supabase/config.toml and started with &quot;npx supabase start&quot;; no cloud account or key is created.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="space-y-1 text-sm">
                <span className="font-medium">Database name</span>
                <input
                  aria-label="Project database name"
                  value={setup.name}
                  onChange={(event) => setSetup((current) => ({ ...current, name: event.target.value }))}
                  className="w-full rounded-md border border-bolt-elements-borderColor bg-bolt-elements-background-depth-2 p-2 text-xs"
                />
              </label>
              <label className="space-y-1 text-sm">
                <span className="font-medium">Server mode</span>
                <select
                  aria-label="Project server mode"
                  value={setup.mode}
                  onChange={(event) => setSetup((current) => ({ ...current, mode: event.target.value as PenguinMode }))}
                  className="w-full rounded-md border border-bolt-elements-borderColor bg-bolt-elements-background-depth-2 p-2 text-xs"
                >
                  <option value="server">{PENGUIN_MODE_DETAILS.server.label}</option>
                  <option value="serverless">{PENGUIN_MODE_DETAILS.serverless.label}</option>
                </select>
              </label>
            </div>
            <p className="text-xs text-bolt-elements-textSecondary">{PENGUIN_MODE_DETAILS[setup.mode].detail}</p>

            <div className="grid gap-4 sm:grid-cols-2">
              <label className="space-y-1 text-sm">
                <span className="font-medium">Location</span>
                <select
                  aria-label="Project database location"
                  value={setup.location}
                  onChange={(event) =>
                    setSetup((current) => ({
                      ...current,
                      location: event.target.value as PenguinSetup['location'],
                    }))
                  }
                  className="w-full rounded-md border border-bolt-elements-borderColor bg-bolt-elements-background-depth-2 p-2 text-xs"
                >
                  <option value="local-project">This project</option>
                </select>
              </label>
              <label className="space-y-1 text-sm">
                <span className="font-medium">Storage buckets</span>
                <input
                  aria-label="Project storage buckets"
                  value={bucketInput()}
                  onChange={(event) => updateBucketInput(event.target.value)}
                  placeholder="uploads, shared-files"
                  className="w-full rounded-md border border-bolt-elements-borderColor bg-bolt-elements-background-depth-2 p-2 text-xs"
                />
              </label>
            </div>

            <div className="grid gap-2 text-sm sm:grid-cols-3">
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={setup.permissions.rowOwnership}
                  onChange={(event) =>
                    setSetup((current) => ({
                      ...current,
                      permissions: { ...current.permissions, rowOwnership: event.target.checked },
                    }))
                  }
                />
                Owner fields on rows
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={setup.permissions.privateBucketsByDefault}
                  onChange={(event) =>
                    setSetup((current) => ({
                      ...current,
                      permissions: { ...current.permissions, privateBucketsByDefault: event.target.checked },
                    }))
                  }
                />
                Private buckets by default
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={setup.permissions.allowAnonymousRead}
                  onChange={(event) =>
                    setSetup((current) => ({
                      ...current,
                      permissions: { ...current.permissions, allowAnonymousRead: event.target.checked },
                    }))
                  }
                />
                Anonymous read (local dev)
              </label>
            </div>
            <p className="text-xs text-bolt-elements-textSecondary">
              Permissions are local-development metadata, not a hosted auth provider. Real Auth/users remains
              Connectable.
            </p>

            <div className="flex flex-wrap gap-2">
              <Button size="sm" disabled={busy} onClick={() => void handleSetup(false)}>
                Save database settings
              </Button>
              <Button size="sm" variant="outline" disabled={busy} onClick={() => void handleSetup(true)}>
                Set up &amp; start Supabase
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {page === 'live-console' && (
        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="text-lg">Database source</CardTitle>
              <CardDescription>Switch between Supabase local and server-held cloud connectors.</CardDescription>
            </CardHeader>
            <CardContent className="flex flex-wrap gap-2">
              <Button size="sm" variant={source === 'local' ? 'default' : 'outline'} onClick={() => setSource('local')}>
                <span className="flex items-center gap-2">
                  <StatusDot active={state.ready} /> Supabase local
                </span>
              </Button>
              {cloudConnectorIds.map((connector) => (
                <Button
                  key={connector}
                  size="sm"
                  variant={source === connector ? 'default' : 'outline'}
                  onClick={() => setSource(connector)}
                >
                  <span className="flex items-center gap-2">
                    <StatusDot active={!!connectorStatuses[connector]?.configured} />
                    {DATABASE_CONNECTOR_LABELS[connector]}
                  </span>
                </Button>
              ))}
            </CardContent>
          </Card>

          {source === 'local' ? (
            <LocalConsolePanel ready={state.ready} onOpenConsole={handleOpenViewer} />
          ) : (
            <CloudConsolePanel
              connector={source}
              status={connectorStatuses[source]}
              onManage={() => openApexSettings('connectors')}
            />
          )}
        </div>
      )}

      {page === 'manage-data' && (
        <div className="space-y-6">
          {source === 'local' ? (
            <Card>
              <CardHeader>
                <CardTitle className="text-lg">Manage schema and data</CardTitle>
                <CardDescription>
                  Schema changes are files you can review. Queries stay read-only and row edits require explicit review.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div>
                  <div className="text-sm font-medium">Migrations</div>
                  <div className="mt-1 space-y-1">
                    {state.migrations.length === 0 ? (
                      <p className="text-xs text-bolt-elements-textSecondary">No SQL migrations yet.</p>
                    ) : (
                      state.migrations.map((migration) => (
                        <button
                          key={migration.path}
                          type="button"
                          onClick={() => workbenchStore.setSelectedFile(migration.path)}
                          className="block break-all text-left text-xs text-accent-500 hover:underline"
                        >
                          {path.relative(WORK_DIR, migration.path)}
                        </button>
                      ))
                    )}
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    className="mt-2"
                    disabled={busy}
                    onClick={() => void controller.createMigration()}
                  >
                    New migration
                  </Button>
                </div>
                <div>
                  <div className="text-sm font-medium">Seed data</div>
                  <p className="mt-1 break-all text-xs text-bolt-elements-textSecondary">
                    {state.seedPath ? path.relative(WORK_DIR, state.seedPath) : 'supabase/seed.sql (not added yet)'}
                  </p>
                  <Button
                    size="sm"
                    variant="outline"
                    className="mt-2"
                    disabled={busy}
                    onClick={() => void controller.editSeed()}
                  >
                    Edit seed file
                  </Button>
                </div>
                <div>
                  <div className="text-sm font-medium">Kit inventory</div>
                  <p className="mt-1 text-xs text-bolt-elements-textSecondary">
                    {state.kitFiles.length} of {controller.plan.writes.length + state.kitFiles.length} Supabase kit
                    files present. {files ? 'Only plain text files are written.' : ''}
                  </p>
                </div>
              </CardContent>
            </Card>
          ) : (
            localOnlyNotice
          )}
        </div>
      )}

      {page === 'connectable' && (
        <div className="space-y-6">
          {source === 'local' ? (
            <Card>
              <CardHeader>
                <CardTitle className="text-lg">Supabase local backend</CardTitle>
                <CardDescription>
                  The kit configures the full Supabase stack on your host: Postgres, Auth, Storage, Studio and Edge
                  Functions. Hosted deployment is Connectable until you connect a project.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-2 text-xs text-bolt-elements-textSecondary">
                <p>
                  <code>supabase/config.toml</code> defines local ports and features. Add tables in{' '}
                  <code>supabase/migrations/*.sql</code> and seed rows in <code>supabase/seed.sql</code>.
                </p>
                <p>
                  The app talks to the API with <code>@supabase/supabase-js</code>. Apex does not invent a project,
                  region or secret.
                </p>
              </CardContent>
            </Card>
          ) : (
            localOnlyNotice
          )}

          <ConsoleAreasPanel />
        </div>
      )}
    </div>
  );
}
