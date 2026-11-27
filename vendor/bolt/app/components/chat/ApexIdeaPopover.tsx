import * as Popover from '@radix-ui/react-popover';
import React from 'react';

export interface ApexIdea {
  category: string;
  prompt: string;
  detail: string;
}

export const APEX_IDEAS: ApexIdea[] = [
  {
    category: 'Production builds',
    prompt: 'Build a full-stack SaaS dashboard with authentication, a real database, and role-based access.',
    detail: 'Schema, server routes, protected pages, and tests',
  },
  {
    category: 'Production builds',
    prompt: 'Create a production-ready customer portal with file uploads, admin review, and email notifications.',
    detail: 'Storage, queues, and deploy-ready configuration',
  },
  {
    category: 'Production builds',
    prompt: 'Ship a content site with a headless CMS, search, and a documented deployment pipeline.',
    detail: 'SEO, caching, and observability included',
  },
  {
    category: 'Improve a project',
    prompt: 'Audit this project for production readiness and fix the three highest-risk issues.',
    detail: 'Security, reliability, and accessibility',
  },
  {
    category: 'Improve a project',
    prompt: 'Add unit and integration tests, then wire a CI workflow that runs them on every change.',
    detail: 'Positive-path, failure, and edge-case coverage',
  },
  {
    category: 'Improve a project',
    prompt: 'Refactor this app for performance and Core Web Vitals without changing its behavior.',
    detail: 'Bundle size, rendering, and data loading',
  },
  {
    category: 'Cloud & connectors',
    prompt: 'Back up this project’s source files to Google Drive and show me the restored copy.',
    detail: 'Uses the connected Drive account when available',
  },
  {
    category: 'Cloud & connectors',
    prompt: 'Read rows from a spreadsheet, build a dashboard from them, and save a summary to email.',
    detail: 'A practical Sheets or Excel to app workflow',
  },
  {
    category: 'Cloud & connectors',
    prompt: 'Create a calendar event for the next review and notify the team through the connected chat app.',
    detail: 'Calendar plus Slack or Teams handoff',
  },
  {
    category: 'Understand & plan',
    prompt: 'Explain this codebase and propose a production architecture with clear tradeoffs.',
    detail: 'Good before a major rewrite',
  },
  {
    category: 'Understand & plan',
    prompt: 'Find missing requirements in this app and turn them into a prioritized build plan.',
    detail: 'Turns vague ideas into concrete work',
  },
  {
    category: 'Understand & plan',
    prompt: 'Write an implementation plan for adding OAuth, a database, and background jobs.',
    detail: 'Review-first, with each step explained',
  },
];

interface ApexIdeaPopoverProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSelect: (prompt: string, event: React.UIEvent) => void;
}

export function ApexIdeaPopover({ open, onOpenChange, onSelect }: ApexIdeaPopoverProps) {
  const groups = APEX_IDEAS.reduce<Record<string, ApexIdea[]>>((accumulator, idea) => {
    accumulator[idea.category] = [...(accumulator[idea.category] ?? []), idea];
    return accumulator;
  }, {});

  return (
    <Popover.Root open={open} onOpenChange={onOpenChange}>
      <Popover.Trigger asChild>
        <button
          type="button"
          title="Ideas (Tab)"
          className="rounded-md border border-bolt-elements-borderColor bg-bolt-elements-background-depth-2 px-3 py-1.5 text-xs font-medium text-bolt-elements-textPrimary hover:bg-bolt-elements-background-depth-3 focus:outline-none focus:ring-2 focus:ring-bolt-elements-borderColorActive"
        >
          <span className="i-ph:lightbulb text-sm mr-1" />
          Ideas
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          sideOffset={10}
          align="center"
          className="z-workbench max-h-[70vh] w-[min(92vw,640px)] overflow-y-auto rounded-xl border border-bolt-elements-borderColor bg-bolt-elements-background-depth-2 p-3 shadow-xl"
        >
          <div className="mb-3 flex items-start justify-between gap-4">
            <div>
              <h2 className="text-sm font-semibold text-bolt-elements-textPrimary">Ideas for what Apex can build</h2>
              <p className="mt-0.5 text-[11px] text-bolt-elements-textSecondary">
                Pick one to start a full-stack build, improve a project, or connect a service.
              </p>
            </div>
            <span className="rounded-full bg-bolt-elements-background-depth-3 px-2 py-0.5 text-[10px] text-bolt-elements-textTertiary">
              Tab
            </span>
          </div>

          <div className="space-y-4">
            {Object.entries(groups).map(([category, ideas]) => (
              <section key={category}>
                <h3 className="mb-2 text-[10px] font-semibold uppercase tracking-wide text-bolt-elements-textTertiary">
                  {category}
                </h3>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {ideas.map((idea) => (
                    <button
                      key={idea.prompt}
                      type="button"
                      onClick={(event) => {
                        onSelect(idea.prompt, event);
                        onOpenChange(false);
                      }}
                      className="rounded-lg border border-bolt-elements-borderColor bg-bolt-elements-background-depth-3 p-3 text-left transition-colors hover:border-bolt-elements-borderColorActive hover:bg-bolt-elements-background-depth-4 focus:outline-none focus:ring-2 focus:ring-bolt-elements-borderColorActive"
                    >
                      <span className="block text-xs font-medium text-bolt-elements-textPrimary">{idea.prompt}</span>
                      <span className="mt-1 block text-[10px] text-bolt-elements-textSecondary">{idea.detail}</span>
                    </button>
                  ))}
                </div>
              </section>
            ))}
          </div>
          <Popover.Arrow className="fill-bolt-elements-background-depth-2" />
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
