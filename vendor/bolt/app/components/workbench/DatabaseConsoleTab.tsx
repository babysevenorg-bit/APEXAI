import { useStore } from '@nanostores/react';
import { openApexSettings } from '~/lib/apex-navigation';
import { databaseViewerUrl, selectReadyDatabasePreview } from '~/lib/stores/databaseViewer';
import { workbenchStore } from '~/lib/stores/workbench';

/**
 * Apex-owned native workbench tab for the generated database console.
 * The iframe loads only the real ready port-5544 preview; it never opens an
 * external browser or an invented URL.
 */
export function DatabaseConsoleTab() {
  const previews = useStore(workbenchStore.previews);
  const preview = selectReadyDatabasePreview(previews);
  const viewerUrl = preview ? databaseViewerUrl(preview) : undefined;

  return (
    <div className="flex h-full flex-col gap-3 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-lg font-semibold text-bolt-elements-textPrimary">Apex Database Console</h2>
          <p className="text-xs text-bolt-elements-textSecondary">
            {viewerUrl
              ? `Live PGlite preview on port ${preview?.port}. Tables, rows and queries are read from the running sidecar.`
              : 'Waiting for the real database preview. Start npm run apex:db in this project.'}
          </p>
        </div>
        <button
          type="button"
          onClick={() => openApexSettings('local-database')}
          className="rounded-md border border-bolt-elements-borderColor px-2 py-1 text-xs hover:text-bolt-elements-textPrimary"
        >
          Database settings
        </button>
      </div>

      {viewerUrl ? (
        <iframe
          title="Apex database console tab"
          className="w-full flex-1 rounded-md border border-bolt-elements-borderColor bg-white"
          src={viewerUrl}
          sandbox="allow-scripts allow-same-origin allow-forms"
          referrerPolicy="no-referrer"
        />
      ) : (
        <div className="flex flex-1 flex-col items-center justify-center gap-3 rounded-md border border-dashed border-bolt-elements-borderColor text-center">
          <div className="i-ph:database text-3xl text-bolt-elements-textSecondary" />
          <p className="text-sm text-bolt-elements-textPrimary">No database preview is ready yet.</p>
          <p className="max-w-md text-xs text-bolt-elements-textSecondary">
            Open Settings → Database Console and ask the Apex Database Assistant to set up the local database. Apex will
            show each file and command before applying it.
          </p>
          <button
            type="button"
            onClick={() => openApexSettings('local-database')}
            className="rounded-md bg-accent-500 px-3 py-1.5 text-xs text-white"
          >
            Open Database Assistant
          </button>
        </div>
      )}
    </div>
  );
}
