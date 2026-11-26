import * as RadixDialog from '@radix-ui/react-dialog';
import { ArrowRight, Database, FileText, KeyRound, LockKeyhole, ShieldCheck, X } from 'lucide-react';
import { SpiderGlyph } from './SpiderConsole';
import { APEX_SPIDER_TRY_PROMPT } from '~/lib/plugins/spiderEvents';

interface SpiderIntroModalProps {
  open: boolean;
  busy: boolean;
  error: string | null;
  onDismiss: () => void;
  onTryNow: () => void;
}

const capabilities = [
  {
    icon: LockKeyhole,
    title: 'Auth review',
    copy: 'Finds risky session, token, and route-protection patterns.',
  },
  {
    icon: Database,
    title: 'Data access review',
    copy: 'Flags query construction and database configuration risks.',
  },
  {
    icon: KeyRound,
    title: 'Secret detection',
    copy: 'Masks keys and credentials before they reach the report or Apex.',
  },
  {
    icon: ShieldCheck,
    title: 'Local preview checks',
    copy: 'Probes only the active local preview and reports headers safely.',
  },
];

export function SpiderIntroModal({ open, busy, error, onDismiss, onTryNow }: SpiderIntroModalProps) {
  return (
    <RadixDialog.Root
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) {
          onDismiss();
        }
      }}
    >
      <RadixDialog.Portal>
        <RadixDialog.Overlay className="fixed inset-0 z-[145] bg-black/65 backdrop-blur-sm" />
        <RadixDialog.Content className="fixed left-1/2 top-1/2 z-[146] max-h-[90vh] w-[min(720px,94vw)] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-2xl border border-purple-500/30 bg-bolt-elements-background-depth-1 p-5 shadow-2xl focus:outline-none sm:p-7">
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0">
              <RadixDialog.Title className="text-xl font-semibold text-bolt-elements-textPrimary">
                Meet Apex Spider
              </RadixDialog.Title>
              <RadixDialog.Description className="mt-1 text-sm text-bolt-elements-textSecondary">
                A new passive security companion for the active Apex project and its local preview.
              </RadixDialog.Description>
            </div>
            <button
              type="button"
              onClick={onDismiss}
              className="rounded-md p-1 text-bolt-elements-textSecondary transition-colors hover:bg-bolt-elements-background-depth-3 hover:text-bolt-elements-textPrimary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-500"
              aria-label="Dismiss Spider introduction"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          <div className="mt-4 rounded-xl border border-purple-500/20 bg-purple-500/5 p-4">
            <SpiderGlyph active={false} />
            <p className="mx-auto mt-1 max-w-lg text-center text-sm text-bolt-elements-textSecondary">
              Spider maps your app, reviews source code for security and configuration issues, checks the local preview
              with inert probes, and writes <code>SPIDER_REPORT.md</code>. You can then send that report to Apex to fix
              the findings.
            </p>
            <p className="mt-2 text-center text-xs text-bolt-elements-textTertiary">
              Scan only · no exploitation · no arbitrary websites · secrets always masked
            </p>
          </div>

          <div className="mt-5 grid gap-3 sm:grid-cols-2">
            {capabilities.map((capability) => (
              <div
                key={capability.title}
                className="flex gap-3 rounded-xl border border-bolt-elements-borderColor bg-bolt-elements-background-depth-2 p-3"
              >
                <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-purple-500/15 text-purple-300">
                  <capability.icon className="h-4 w-4" />
                </span>
                <div className="min-w-0">
                  <h3 className="text-sm font-medium text-bolt-elements-textPrimary">{capability.title}</h3>
                  <p className="mt-0.5 text-xs text-bolt-elements-textSecondary">{capability.copy}</p>
                </div>
              </div>
            ))}
          </div>

          <div className="mt-5 rounded-xl border border-bolt-elements-borderColor bg-bolt-elements-background-depth-2 p-4">
            <div className="flex items-center gap-2 text-sm font-medium text-bolt-elements-textPrimary">
              <FileText className="h-4 w-4 text-purple-300" /> Your first prompt
            </div>
            <p className="mt-1 text-xs text-bolt-elements-textSecondary">
              Try Now activates Spider, switches Apex to build mode, and places this prompt in chat for you to review
              and send.
            </p>
            <pre className="mt-3 max-h-28 overflow-y-auto whitespace-pre-wrap rounded-lg bg-bolt-elements-background-depth-3 p-3 text-xs leading-relaxed text-bolt-elements-textSecondary">
              {APEX_SPIDER_TRY_PROMPT}
            </pre>
          </div>

          {error && (
            <p role="alert" className="mt-4 text-sm text-red-400">
              {error}
            </p>
          )}

          <div className="mt-5 flex flex-wrap items-center justify-end gap-3">
            <button
              type="button"
              onClick={onDismiss}
              disabled={busy}
              className="inline-flex appearance-none items-center justify-center rounded-lg border border-bolt-elements-borderColor bg-transparent px-4 py-2 text-sm font-medium text-bolt-elements-textPrimary transition-colors hover:bg-bolt-elements-background-depth-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-500 disabled:cursor-not-allowed disabled:opacity-50"
            >
              Dismiss
            </button>
            <button
              type="button"
              onClick={onTryNow}
              disabled={busy}
              className="inline-flex appearance-none items-center justify-center gap-2 rounded-lg border border-purple-500 bg-purple-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-purple-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-500 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {busy ? 'Activating Spider…' : 'Try Now'}
              {!busy && <ArrowRight className="h-4 w-4" />}
            </button>
          </div>
        </RadixDialog.Content>
      </RadixDialog.Portal>
    </RadixDialog.Root>
  );
}
