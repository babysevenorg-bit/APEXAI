import { atom } from 'nanostores';
import {
  MAX_SHELL_WATCH_AUTO_CONTINUATIONS,
  buildShellWatchContinuationPrompt,
  type ShellWatchContinuationDetail,
} from '~/lib/common/shellWatch';

export interface ShellWatchSuggestion extends ShellWatchContinuationDetail {
  prompt: string;
  createdAt: number;
}

export const shellWatchSuggestion = atom<ShellWatchSuggestion | null>(null);
export const shellWatchAutoCount = atom(0);

const dismissedProcessIds = new Set<string>();

export function isShellWatchDismissed(processId: string): boolean {
  return dismissedProcessIds.has(processId);
}

export function requestShellWatchContinuation(detail: ShellWatchContinuationDetail): boolean {
  if (dismissedProcessIds.has(detail.processId) || shellWatchSuggestion.get()?.processId === detail.processId) {
    return false;
  }

  shellWatchSuggestion.set({
    ...detail,
    prompt: buildShellWatchContinuationPrompt(detail),
    createdAt: Date.now(),
  });

  return true;
}

export function clearShellWatchSuggestion(processId?: string): void {
  const current = shellWatchSuggestion.get();

  if (!current || (processId && current.processId !== processId)) {
    return;
  }

  shellWatchSuggestion.set(null);
}

export function dismissShellWatchContinuation(processId: string): void {
  dismissedProcessIds.add(processId);
  clearShellWatchSuggestion(processId);
}

export function resetShellWatchAutoCount(): void {
  shellWatchAutoCount.set(0);
}

export function claimShellWatchAutoContinuation(): boolean {
  const next = shellWatchAutoCount.get() + 1;

  if (next > MAX_SHELL_WATCH_AUTO_CONTINUATIONS) {
    return false;
  }

  shellWatchAutoCount.set(next);

  return true;
}
