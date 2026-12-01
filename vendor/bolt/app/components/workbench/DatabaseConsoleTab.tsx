import { openApexSettings, openPenguinAssistant } from '~/lib/apex-navigation';
import { databaseViewerUrl } from '~/lib/stores/databaseViewer';

/**
 * Apex-owned native workbench tab for Supabase Studio.
 * The iframe loads the real host Studio URL and offers an explicit external
 * open for browsers that refuse to frame Studio.
 */
export function DatabaseConsoleTab() {
  const viewerUrl = databaseViewerUrl();

  return (
    <div className="flex h-full flex-col gap-3 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-lg font-semibold text-bolt-elements-textPrimary">Supabase Studio</h2>
          <p className="text-xs text-bolt-elements-textSecondary">
            {viewerUrl
              ? 'Studio reads the real local Postgres database. Run "npx supabase start" on the host if this tab is blank.'
              : 'Supabase Studio is not configured yet.'}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={openPenguinAssistant}
            className="rounded-md border border-bolt-elements-borderColor px-2 py-1 text-xs hover:text-bolt-elements-textPrimary"
          >
            Database assistant
          </button>
          <button
            type="button"
            onClick={() => openApexSettings('local-database')}
            className="rounded-md border border-bolt-elements-borderColor px-2 py-1 text-xs hover:text-bolt-elements-textPrimary"
          >
            Database settings
          </button>
          {viewerUrl && (
            <a
              href={viewerUrl}
              target="_blank"
              rel="noreferrer"
              className="rounded-md border border-bolt-elements-borderColor px-2 py-1 text-xs hover:text-bolt-elements-textPrimary"
            >
              Open Studio
            </a>
          )}
        </div>
      </div>

      {viewerUrl ? (
        <iframe
          title="Apex database console tab"
          className="w-full flex-1 rounded-md border border-bolt-elements-borderColor bg-white"
          src={viewerUrl}
          sandbox="allow-scripts allow-same-origin allow-forms allow-popups"
          referrerPolicy="no-referrer"
        />
      ) : (
        <div className="flex flex-1 flex-col items-center justify-center gap-3 rounded-md border border-dashed border-bolt-elements-borderColor text-center">
          <div className="i-ph:database text-3xl text-bolt-elements-textSecondary" />
          <p className="text-sm text-bolt-elements-textPrimary">Supabase Studio is not configured.</p>
          <p className="max-w-md text-xs text-bolt-elements-textSecondary">
            Open Database settings to add the Supabase kit, then run "npx supabase start" on the host.
          </p>
          <button
            type="button"
            onClick={() => openApexSettings('local-database')}
            className="rounded-md bg-accent-500 px-3 py-1.5 text-xs text-white"
          >
            Open Database settings
          </button>
        </div>
      )}
    </div>
  );
}
