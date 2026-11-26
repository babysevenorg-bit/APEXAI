import { afterEach, describe, expect, it, vi } from 'vitest';
import { resetShellWatchAutoCount, shellWatchSuggestion } from '~/lib/stores/shellWatch';

async function loadShellWatch() {
  vi.resetModules();
  return import('./shellWatch');
}

const baseDetail = {
  processId: 'p-123',
  command: 'npm run test',
  purpose: 'test' as const,
  exitCode: 0,
  durationMs: 4_000,
  generation: 1,
  chatId: 'chat-1',
  reason: 'command-finished-slow' as const,
};

describe('Shell Watch helper', () => {
  afterEach(() => {
    shellWatchSuggestion.set(null);
    resetShellWatchAutoCount();
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  });

  it('exposes the no-argument Apex Shell Watch tool', async () => {
    const { APEX_SHELL_WATCH_TOOL, projectToolDefinitions } = await import('../runtime/projectMcp.shared');
    const definition = projectToolDefinitions[APEX_SHELL_WATCH_TOOL as keyof typeof projectToolDefinitions];

    expect(APEX_SHELL_WATCH_TOOL).toBe('apex_watch_shell');
    expect(definition.inputSchema.safeParse({}).success).toBe(true);
    expect(definition.inputSchema.safeParse({ command: 'npm test' }).success).toBe(false);
  });

  it('watches slow finite commands and unexpected quick run exits', async () => {
    const { shouldWatchShellProcess } = await loadShellWatch();

    expect(shouldWatchShellProcess({ purpose: 'test', exitCode: 0, durationMs: 4_000 })).toBe(true);
    expect(shouldWatchShellProcess({ purpose: 'install', exitCode: 1, durationMs: 100 })).toBe(true);
    expect(shouldWatchShellProcess({ purpose: 'run', exitCode: 1, durationMs: 500 })).toBe(true);
    expect(shouldWatchShellProcess({ purpose: 'run', exitCode: 0, durationMs: 30_000 })).toBe(false);
  });

  it('caps automatic continuations until reset by a new user message', async () => {
    const { claimShellWatchAutoContinuation, resetShellWatchAutoCount, shellWatchAutoCount } =
      await import('~/lib/stores/shellWatch');

    resetShellWatchAutoCount();
    expect(claimShellWatchAutoContinuation()).toBe(true);
    expect(claimShellWatchAutoContinuation()).toBe(true);
    expect(claimShellWatchAutoContinuation()).toBe(true);
    expect(claimShellWatchAutoContinuation()).toBe(false);
    expect(shellWatchAutoCount.get()).toBe(3);

    resetShellWatchAutoCount();
    expect(shellWatchAutoCount.get()).toBe(0);
  });

  it('deduplicates and dismisses process suggestions', async () => {
    const { dismissShellWatchContinuation, requestShellWatchContinuation, shellWatchSuggestion } =
      await import('~/lib/stores/shellWatch');

    shellWatchSuggestion.set(null);
    expect(requestShellWatchContinuation(baseDetail)).toBe(true);
    expect(requestShellWatchContinuation(baseDetail)).toBe(false);
    dismissShellWatchContinuation(baseDetail.processId);
    expect(shellWatchSuggestion.get()).toBeNull();
    expect(requestShellWatchContinuation(baseDetail)).toBe(false);
  });

  it('masks secrets in the continuation prompt', async () => {
    const { buildShellWatchContinuationPrompt, APEX_SHELL_WATCH_EVENT, dispatchShellWatchContinuation } =
      await loadShellWatch();

    const listeners: Array<(event: Event) => void> = [];
    vi.stubGlobal('window', {
      dispatchEvent: (event: Event) => {
        listeners.forEach((listener) => listener(event));
        return true;
      },
      addEventListener: (_name: string, listener: (event: Event) => void) => listeners.push(listener),
    });

    let received: { detail?: unknown } | undefined;
    listeners.push((event) => {
      received = event as CustomEvent;
    });

    const detail = {
      ...baseDetail,
      command: 'DATABASE_URL=postgres://user:supersecret@host/db npm run test',
    };

    const prompt = buildShellWatchContinuationPrompt(detail);
    expect(prompt).toContain('[REDACTED]');
    expect(prompt).not.toContain('supersecret');

    dispatchShellWatchContinuation(detail);
    expect(received?.detail).toBeDefined();
    expect(JSON.stringify(received?.detail)).not.toContain('supersecret');

    expect(APEX_SHELL_WATCH_EVENT).toBe('apex-shell-watch-continue');
  });
});
