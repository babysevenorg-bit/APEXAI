import { atom } from 'nanostores';
import type { ShellWatchPurpose } from '~/lib/common/shellWatch';

export interface ArmedShellWatch {
  purpose: ShellWatchPurpose;
  armedAt: number;
}

export const armedShellWatch = atom<ArmedShellWatch | null>(null);

export function armShellWatch(purpose: ShellWatchPurpose = 'other'): void {
  armedShellWatch.set({ purpose, armedAt: Date.now() });
}

export function clearArmedShellWatch(): void {
  armedShellWatch.set(null);
}
