import { useStore } from '@nanostores/react';
import React from 'react';
import { Dialog, DialogDescription, DialogRoot, DialogTitle } from '~/components/ui/Dialog';
import { openApexSettings } from '~/lib/apex-navigation';
import { closeDatabaseViewer, databaseViewerAtom } from '~/lib/stores/databaseViewer';

/**
 * Apex-owned popup for the real database page served by the generated app's
 * PGlite sidecar. The iframe never points at an invented console or a data URL.
 */
export const DatabaseViewerModal: React.FC = () => {
  const viewer = useStore(databaseViewerAtom);

  return (
    <DialogRoot open={!!viewer} onOpenChange={(open) => !open && closeDatabaseViewer()}>
      <Dialog className="!max-w-6xl w-[92vw] h-[85vh] !flex-col" showCloseButton={true} onClose={closeDatabaseViewer}>
        <div className="flex h-full flex-col gap-3 p-4 bg-bolt-elements-background-depth-2 rounded-md">
          <div>
            <DialogTitle className="text-bolt-elements-textPrimary text-lg font-semibold">
              Penguin DB viewer
            </DialogTitle>
            <DialogDescription>
              Live tables, rows, buckets and read-only queries from this project&apos;s Penguin DB sidecar.
            </DialogDescription>
          </div>
          {viewer && (
            <iframe
              title="Apex database viewer"
              className="w-full flex-1 rounded-md border border-bolt-elements-borderColor bg-white"
              src={viewer.url}
              sandbox="allow-scripts allow-same-origin allow-forms"
              referrerPolicy="no-referrer"
            />
          )}
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-bolt-elements-textSecondary">
            <span>Local PGlite data stays in this project. Hosted Postgres is optional.</span>
            <button
              type="button"
              onClick={() => openApexSettings('connectors')}
              className="rounded-md border border-bolt-elements-borderColor px-2 py-1 hover:text-bolt-elements-textPrimary"
            >
              Connect Neon in settings
            </button>
          </div>
        </div>
      </Dialog>
    </DialogRoot>
  );
};
