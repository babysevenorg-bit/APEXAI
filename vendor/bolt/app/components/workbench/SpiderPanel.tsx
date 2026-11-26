import * as RadixDialog from '@radix-ui/react-dialog';
import { X } from 'lucide-react';
import { SpiderConsole } from './SpiderConsole';
import { useSpiderStore } from '~/lib/stores/spider';

export function SpiderPanel() {
  const open = useSpiderStore((state) => state.open);
  const closePanel = useSpiderStore((state) => state.closePanel);
  const busy = useSpiderStore((state) => state.busy);

  return (
    <RadixDialog.Root
      open={open}
      onOpenChange={(nextOpen) => {
        if (!busy || !nextOpen) {
          closePanel();
        }
      }}
    >
      <RadixDialog.Portal>
        <RadixDialog.Overlay className="fixed inset-0 z-[135] bg-black/60 backdrop-blur-sm" />
        <RadixDialog.Content
          className="fixed left-1/2 top-1/2 z-[136] max-h-[88vh] w-[min(960px,94vw)] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-2xl border border-bolt-elements-borderColor bg-bolt-elements-background-depth-1 p-5 shadow-2xl focus:outline-none"
          onEscapeKeyDown={(event) => {
            if (busy) {
              event.preventDefault();
            }
          }}
        >
          <div className="mb-4 flex items-center justify-between gap-4">
            <RadixDialog.Title className="text-lg font-semibold text-bolt-elements-textPrimary">
              Apex Spider — Security Scanner
            </RadixDialog.Title>
            <RadixDialog.Close asChild>
              <button
                type="button"
                className="rounded-md p-1 text-bolt-elements-textSecondary transition-colors hover:bg-bolt-elements-background-depth-3 hover:text-bolt-elements-textPrimary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-500"
                aria-label="Close Spider panel"
                disabled={busy}
              >
                <X className="h-5 w-5" />
              </button>
            </RadixDialog.Close>
          </div>
          <RadixDialog.Description className="sr-only">
            Run a passive security review of the active Apex project and its local preview.
          </RadixDialog.Description>
          <SpiderConsole />
        </RadixDialog.Content>
      </RadixDialog.Portal>
    </RadixDialog.Root>
  );
}
