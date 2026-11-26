import { motion } from 'framer-motion';
import type { ShellWatchSuggestion } from '~/lib/stores/shellWatch';

interface ShellWatchAlertProps {
  suggestion: ShellWatchSuggestion;
  autoContinueSeconds: number | null;
  onContinue: () => void;
  onDismiss: () => void;
}

function formatDuration(durationMs: number) {
  if (durationMs < 1_000) {
    return `${durationMs}ms`;
  }

  return `${(durationMs / 1_000).toFixed(1)}s`;
}

export function ShellWatchAlert({ suggestion, autoContinueSeconds, onContinue, onDismiss }: ShellWatchAlertProps) {
  const failed = suggestion.exitCode !== 0;

  return (
    <motion.section
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: 12 }}
      className="rounded-lg border border-bolt-elements-borderColor bg-bolt-elements-background-depth-2 p-3 shadow-lg"
      aria-label="Apex Shell Watch"
    >
      <div className="flex items-start gap-3">
        <span
          className={`i-ph:terminal-window-duotone mt-0.5 h-5 w-5 shrink-0 ${failed ? 'text-red-500' : 'text-purple-500'}`}
          aria-hidden="true"
        />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-sm font-medium text-bolt-elements-textPrimary">Apex Shell Watch</h3>
            <span className="rounded-full bg-purple-500/15 px-2 py-0.5 text-[10px] font-semibold text-purple-500">
              Apex-owned command
            </span>
          </div>
          <p className="mt-1 text-xs text-bolt-elements-textSecondary">
            {failed
              ? `The command exited with code ${suggestion.exitCode}. Apex can continue from this point.`
              : 'The command finished. Apex can continue the build from this point.'}
          </p>
          <p className="mt-2 truncate rounded bg-bolt-elements-background-depth-1 px-2 py-1 font-mono text-[11px] text-bolt-elements-textSecondary">
            $ {suggestion.command}
          </p>
          <p className="mt-1 text-[11px] text-bolt-elements-textSecondary">
            {suggestion.purpose} · {formatDuration(suggestion.durationMs)}
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onContinue}
              className="rounded-md bg-accent-500 px-3 py-1.5 text-xs font-medium text-white hover:bg-accent-600"
            >
              Continue now
            </button>
            <button
              type="button"
              onClick={onDismiss}
              className="rounded-md border border-bolt-elements-borderColor px-3 py-1.5 text-xs text-bolt-elements-textSecondary hover:text-bolt-elements-textPrimary"
            >
              Dismiss
            </button>
            {autoContinueSeconds !== null && (
              <span className="text-[11px] text-bolt-elements-textSecondary">
                Auto-continues in {autoContinueSeconds}s
              </span>
            )}
          </div>
        </div>
      </div>
    </motion.section>
  );
}
