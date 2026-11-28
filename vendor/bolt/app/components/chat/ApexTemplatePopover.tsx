import * as Popover from '@radix-ui/react-popover';
import React, { useMemo, useState } from 'react';
import { STARTER_TEMPLATES } from '~/utils/constants';

/** Named entry point for the local, Apex-owned starter catalog on the welcome screen. */
export function ApexTemplatePopover() {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');

  const templates = useMemo(() => {
    const term = query.trim().toLowerCase();

    if (!term) {
      return STARTER_TEMPLATES;
    }

    return STARTER_TEMPLATES.filter((template) =>
      [template.label, template.name, template.description, ...(template.tags ?? [])]
        .join(' ')
        .toLowerCase()
        .includes(term),
    );
  }, [query]);

  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger asChild>
        <button
          type="button"
          title="Browse Apex starter templates"
          className="flex items-center gap-1.5 rounded-md border border-bolt-elements-borderColor bg-bolt-elements-background-depth-2 px-3 py-1.5 text-xs font-medium text-bolt-elements-textPrimary shadow-sm transition-theme hover:border-bolt-elements-borderColorActive hover:bg-bolt-elements-background-depth-3 focus:outline-none focus:ring-2 focus:ring-bolt-elements-borderColorActive"
        >
          <span className="i-ph:squares-four text-sm" />
          <span>Templates</span>
          <span className="i-ph:caret-down text-xs opacity-70" />
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          sideOffset={10}
          align="end"
          className="z-workbench w-[min(92vw,540px)] rounded-2xl border border-bolt-elements-borderColor bg-bolt-elements-background-depth-2 p-4 shadow-2xl"
        >
          <div className="mb-3">
            <h2 className="text-sm font-semibold text-bolt-elements-textPrimary">Apex starter templates</h2>
            <p className="mt-0.5 text-[11px] text-bolt-elements-textSecondary">
              Local stacks, ready before generation starts. Click one to open it in the workbench.
            </p>
          </div>
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search Expo, React, Next.js…"
            aria-label="Search starter templates"
            className="mb-3 w-full rounded-lg border border-bolt-elements-borderColor bg-bolt-elements-background-depth-1 px-3 py-2 text-xs text-bolt-elements-textPrimary outline-none placeholder:text-bolt-elements-textTertiary focus:border-bolt-elements-borderColorActive"
          />
          <div className="max-h-[50vh] space-y-1 overflow-y-auto pr-1">
            {templates.map((template) => (
              <a
                key={template.name}
                href={`/starter?template=${encodeURIComponent(template.name)}`}
                onClick={() => setOpen(false)}
                className="flex items-center gap-3 rounded-lg border border-transparent px-2 py-2 transition-theme hover:border-bolt-elements-borderColor hover:bg-bolt-elements-background-depth-3"
              >
                <span className={`${template.icon} text-xl text-bolt-elements-textSecondary`} aria-hidden="true" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-xs font-medium text-bolt-elements-textPrimary">
                    {template.label}
                  </span>
                  <span className="mt-0.5 block truncate text-[10px] text-bolt-elements-textSecondary">
                    {template.description}
                  </span>
                </span>
                <span className="i-ph:arrow-up-right text-sm text-bolt-elements-textTertiary" aria-hidden="true" />
              </a>
            ))}
            {templates.length === 0 && (
              <p className="px-2 py-6 text-center text-xs text-bolt-elements-textSecondary">
                No starter matches “{query}”.
              </p>
            )}
          </div>
          <Popover.Arrow className="fill-bolt-elements-background-depth-2" />
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
