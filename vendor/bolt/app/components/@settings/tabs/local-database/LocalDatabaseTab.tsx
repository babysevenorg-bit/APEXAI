import { useStore } from '@nanostores/react';
import { useMemo, useState } from 'react';
import { toast } from 'react-toastify';
import { DatabaseAssistantPanel } from './DatabaseAssistantPanel';
import { CloudConsolePanel, ConsoleAreasPanel, LocalConsolePanel } from './DatabaseConsolePanels';
import { Button } from '~/components/ui/Button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '~/components/ui/Card';
import { openApexDatabaseTab, openApexSettings } from '~/lib/apex-navigation';
import { DATABASE_CONNECTOR_LABELS, type DatabaseConnectorId } from '~/lib/common/databaseConnectors';
import { isAllowedDatabaseCommand } from '~/lib/runtime/databaseAssistant';
import { APEX_DATABASE_SCRIPT, applyLocalDatabaseKit, planLocalDatabaseKit } from '~/lib/runtime/localDatabaseKit';
import {
  describeLocalDatabase,
  EXTERNAL_ACCESS_COPY,
  NEW_MIGRATION_TEMPLATE,
  NEW_SEED_TEMPLATE,
  nextMigrationPath,
} from '~/lib/runtime/localDatabaseSettings';
import { callProjectMcpTool } from '~/lib/runtime/projectMcp';
import { databaseConnectorStatuses } from '~/lib/stores/databaseConnectors';
import { workbenchStore } from '~/lib/stores/workbench';
import { WORK_DIR } from '~/utils/constants';
import { path } from '~/utils/path';

const cloudConnectorIds: DatabaseConnectorId[] = ['neon', 'mongodb'];
type DatabaseSource = 'local' | DatabaseConnectorId;

function StatusDot({ active }: { active: boolean }) {
  return (
    <span
      className={`inline-block h-2 w-2 rounded-full ${active ? 'bg-green-500' : 'bg-bolt-elements-textSecondary'}`}
      aria-hidden="true"
    />
  );
}

export default function LocalDatabaseTab() {
  const files = useStore(workbenchStore.files);
  const previews = useStore(workbenchStore.previews);
  const connectorStatuses = useStore(databaseConnectorStatuses);
  const [busy, setBusy] = useState(false);
  const [source, setSource] = useState<DatabaseSource>('local');

  const state = useMemo(() => describeLocalDatabase(files, previews), [files, previews]);
  const plan = useMemo(() => planLocalDatabaseKit(files), [files]);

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

  async function handleProvision() {
    setBusy(true);

    try {
      await workbenchStore.waitForExecutionQueue();

      const result = await workbenchStore.queueProjectMutation(() =>
        applyLocalDatabaseKit({
          files: workbenchStore.files.get(),
          writeFile: (absolutePath, content) => workbenchStore.saveFileContent(absolutePath, content),
        }),
      );

      toast.success(
        `Local database kit added: ${result.writes.length} files, ${result.addedDependencies.length} dependencies. Start it with ${APEX_DATABASE_SCRIPT}.`,
      );
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not create the local database kit.');
    } finally {
      setBusy(false);
    }
  }

  async function handleRunCommand(command: string, purpose: 'install' | 'run') {
    if (!isAllowedDatabaseCommand(command)) {
      toast.error('Apex only runs an allowlisted database command.');
      return;
    }

    setBusy(true);

    try {
      const result = await callProjectMcpTool(
        'project_run_command',
        { command, purpose },
        { generation: workbenchStore.projectGeneration.get() },
      );

      const details = result.structuredContent as Record<string, unknown> | undefined;

      if (result.isError) {
        throw new Error(typeof details?.error === 'string' ? details.error : `Apex could not run ${command}.`);
      }

      toast.success(
        details?.waitingForInstall
          ? `Apex is finishing an install before it runs ${command}.`
          : `${command} is running in the Apex terminal.`,
      );
    } catch (error) {
      toast.error(error instanceof Error ? error.message : `Apex could not run ${command}.`);
    } finally {
      setBusy(false);
    }
  }

  async function handleCreateMigration() {
    const relativePath = nextMigrationPath(workbenchStore.files.get());

    setBusy(true);

    try {
      await workbenchStore.waitForExecutionQueue();

      await workbenchStore.queueProjectMutation(() =>
        workbenchStore.createFile(path.join(WORK_DIR, relativePath), NEW_MIGRATION_TEMPLATE),
      );

      toast.success(`${relativePath} created and opened in the editor.`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not create the migration.');
    } finally {
      setBusy(false);
    }
  }

  async function handleEditSeed() {
    const relative = state.seedPath ? path.relative(WORK_DIR, state.seedPath) : 'db/seed.sql';

    setBusy(true);

    try {
      await workbenchStore.waitForExecutionQueue();

      await workbenchStore.queueProjectMutation(async () => {
        if (!state.seedPath) {
          return workbenchStore.createFile(path.join(WORK_DIR, relative), NEW_SEED_TEMPLATE);
        }

        workbenchStore.setSelectedFile(state.seedPath);

        return true;
      });

      toast.success(`${relative} is ready in the editor.`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not open the seed file.');
    } finally {
      setBusy(false);
    }
  }

  function handleOpenViewer() {
    if (!state.ready) {
      toast.error('The local database is not ready yet. Start it with npm run apex:db.');
      return;
    }

    openApexDatabaseTab();
  }

  const apiExample = state.apiBaseUrl
    ? [
        `curl ${state.healthUrl}`,
        `curl ${state.apiBaseUrl}/tables`,
        `curl ${state.apiBaseUrl}/schema`,
        `curl "${state.apiBaseUrl}/rows?table=apex_notes"`,
        `curl -X POST ${state.apiBaseUrl}/query \\`,
        `  -H 'content-type: application/json' \\`,
        `  -d '{"sql":"SELECT * FROM apex_notes;"}'`,
      ].join('\n')
    : 'Start the database sidecar to see the real API URLs for this project.';

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-semibold">Apex Database Console</h2>
        <p className="mt-1 text-sm text-bolt-elements-textSecondary">
          One console for this project&apos;s local PGlite database and your connected cloud databases. Apex reads the
          real schema in real time, keeps row writes review-first, and never shows invented data or raw secrets.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-lg">Database source</CardTitle>
          <CardDescription>Switch between the local database and server-held cloud connectors.</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-2">
          <Button size="sm" variant={source === 'local' ? 'default' : 'outline'} onClick={() => setSource('local')}>
            <span className="flex items-center gap-2">
              <StatusDot active={state.ready} /> Local · PGlite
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

      <DatabaseAssistantPanel
        state={state}
        previews={previews}
        busy={busy}
        onProvision={handleProvision}
        onRunCommand={handleRunCommand}
      />

      {source === 'local' ? (
        <>
          <LocalConsolePanel previews={previews} onOpenConsole={handleOpenViewer} />
        </>
      ) : (
        <CloudConsolePanel
          connector={source}
          status={connectorStatuses[source]}
          onManage={() => openApexSettings('connectors')}
        />
      )}

      {source === 'local' && (
        <>
          <Card>
            <CardHeader>
              <CardTitle className="text-lg">Status</CardTitle>
              <CardDescription>Live state for the current project only.</CardDescription>
            </CardHeader>
            <CardContent className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-md border border-bolt-elements-borderColor p-3">
                <div className="flex items-center gap-2 text-sm font-medium">
                  <StatusDot active={state.provisioned} /> Database kit
                </div>
                <p className="mt-1 text-xs text-bolt-elements-textSecondary">
                  {state.provisioned ? `${state.kitFiles.length} kit files present` : 'Not added to this project yet'}
                </p>
              </div>
              <div className="rounded-md border border-bolt-elements-borderColor p-3">
                <div className="flex items-center gap-2 text-sm font-medium">
                  <StatusDot active={state.ready} /> Sidecar
                </div>
                <p className="mt-1 text-xs text-bolt-elements-textSecondary">
                  {state.ready ? `Ready on port ${state.port}` : `Waiting for port ${state.port}`}
                </p>
              </div>
              <div className="rounded-md border border-bolt-elements-borderColor p-3">
                <div className="text-sm font-medium">Engine</div>
                <p className="mt-1 text-xs text-bolt-elements-textSecondary">PGlite · Postgres-compatible</p>
              </div>
              <div className="rounded-md border border-bolt-elements-borderColor p-3">
                <div className="text-sm font-medium">Data directory</div>
                <p className="mt-1 text-xs text-bolt-elements-textSecondary">
                  <code>{state.dataDirectory}</code> · ignored from git
                </p>
              </div>
            </CardContent>
            <CardContent className="flex flex-wrap gap-2 pt-0">
              <Button size="sm" onClick={handleOpenViewer} disabled={!state.ready}>
                Open console in Apex tab
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() => void copyValue(state.viewerUrl, 'Viewer URL')}
                disabled={!state.ready}
              >
                Copy viewer URL
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() => void copyValue(state.apiBaseUrl, 'API base URL')}
                disabled={!state.ready}
              >
                Copy API base URL
              </Button>
              {state.dumpUrl && (
                <a
                  href={state.dumpUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex h-8 items-center rounded-md border border-bolt-elements-borderColor px-3 text-xs hover:bg-bolt-elements-background-depth-2"
                >
                  Download SQL dump
                </a>
              )}
            </CardContent>
          </Card>

          {!state.provisioned ? (
            <Card>
              <CardHeader>
                <CardTitle className="text-lg">Create this project&apos;s database</CardTitle>
                <CardDescription>
                  Apex writes a deterministic, text-only kit. Existing migrations, seed files, and kit files are
                  preserved.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3 text-sm">
                <div>
                  <div className="font-medium">Files to add</div>
                  <ul className="mt-1 space-y-1 text-xs text-bolt-elements-textSecondary">
                    {plan.writes
                      .filter((write) => write.created)
                      .map((write) => (
                        <li key={write.path}>
                          <code>{path.relative(WORK_DIR, write.path)}</code>
                        </li>
                      ))}
                  </ul>
                </div>
                <p className="text-xs text-bolt-elements-textSecondary">
                  Dependencies: {plan.addedDependencies.join(', ') || 'already present'} · Scripts:{' '}
                  {plan.addedScripts.join(', ') || 'already present'} · Ignore:{' '}
                  {plan.addedGitignoreEntries.join(', ') || 'already present'}
                </p>
                <Button size="sm" onClick={() => void handleProvision()} disabled={busy}>
                  {busy ? 'Adding local database…' : 'Add local database kit'}
                </Button>
              </CardContent>
            </Card>
          ) : (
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
                          className="block text-left text-xs text-bolt-elements-textSecondary hover:text-bolt-elements-textPrimary"
                        >
                          <code>{path.relative(WORK_DIR, migration.path)}</code>
                        </button>
                      ))
                    )}
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button size="sm" onClick={() => void handleCreateMigration()} disabled={busy}>
                    New migration
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => void handleEditSeed()} disabled={busy}>
                    Edit seed file
                  </Button>
                </div>
                <p className="text-xs text-bolt-elements-textSecondary">
                  Start the sidecar with <code>{APEX_DATABASE_SCRIPT}</code>, then poll the process until port{' '}
                  {state.port} is ready. Apex opens the console from that real preview only.
                </p>
              </CardContent>
            </Card>
          )}

          <Card>
            <CardHeader>
              <CardTitle className="text-lg">Local API</CardTitle>
              <CardDescription>
                These URLs come from the running database preview. Point the generated app&apos;s client at the API base
                URL when it is served from a different port.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="space-y-1 text-xs">
                <div>
                  View: <code>{state.viewerUrl || 'waiting for preview…'}</code>
                </div>
                <div>
                  Health: <code>{state.healthUrl || 'waiting for preview…'}</code>
                </div>
                <div>
                  API: <code>{state.apiBaseUrl || 'waiting for preview…'}</code>
                </div>
              </div>
              <pre className="overflow-x-auto rounded-md border border-bolt-elements-borderColor bg-bolt-elements-background-depth-2 p-3 text-xs">
                <code>{apiExample}</code>
              </pre>
              <p className="text-xs text-bolt-elements-textSecondary">
                <code>/api/schema</code> returns the live structure and <code>/api/query</code> accepts one read-only
                statement. Row changes use <code>/api/mutate</code> with an exact fingerprint and explicit confirmation;
                schema changes belong in numbered migrations.
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-lg">External access</CardTitle>
              <CardDescription>{EXTERNAL_ACCESS_COPY.status}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3 text-sm">
              <p className="text-bolt-elements-textSecondary">{EXTERNAL_ACCESS_COPY.detail}</p>
              <p className="text-xs text-bolt-elements-textSecondary">
                No password, API key, or public URL is stored in this tab.
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-lg">Backend for this app</CardTitle>
              <CardDescription>Local dev server first; cloud targets use the same review-first flow.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3 text-sm">
              <p className="text-bolt-elements-textSecondary">{EXTERNAL_ACCESS_COPY.backend}</p>
              <pre className="overflow-x-auto rounded-md border border-bolt-elements-borderColor bg-bolt-elements-background-depth-2 p-3 text-xs">
                <code>{`npm install\nnpm run dev\nnpm run apex:db`}</code>
              </pre>
              <div className="space-y-2">
                {cloudConnectorIds.map((connector) => {
                  const status = connectorStatuses[connector];

                  return (
                    <div
                      key={connector}
                      className="flex items-center justify-between rounded-md border border-bolt-elements-borderColor p-3"
                    >
                      <div className="flex items-center gap-2 text-sm">
                        <StatusDot active={!!status?.configured} />
                        {DATABASE_CONNECTOR_LABELS[connector]}
                      </div>
                      <span className="text-xs text-bolt-elements-textSecondary">
                        {status?.configured ? 'Configured' : 'Not connected'}
                      </span>
                    </div>
                  );
                })}
              </div>
              <Button size="sm" variant="outline" onClick={() => openApexSettings('connectors')}>
                Manage cloud database connectors
              </Button>
            </CardContent>
          </Card>
        </>
      )}

      <ConsoleAreasPanel />
    </div>
  );
}
