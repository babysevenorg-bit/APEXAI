/*
 * Renderer-side client for the fixed, approval-gated local agent adapters.
 * The browser sends a prompt plus an optional opt-in for Apex tools; command
 * routing, MCP endpoints, and credentials stay in Electron main.
 */

import type { LocalAgentId, LocalAgentRunEvent, LocalAgentWorkspaceResult } from '~/lib/common/apexLocalAgents';

export async function prepareLocalAgentWorkspace(
  agent: LocalAgentId,
  files: Record<string, string>,
): Promise<LocalAgentWorkspaceResult> {
  const response = await fetch('/apex-api/agents/workspace', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ agent, files }),
  });

  const payload = (await response.json()) as LocalAgentWorkspaceResult;

  if (!response.ok || !payload.ok) {
    throw new Error(payload.error ?? 'Apex could not prepare the agent workspace.');
  }

  return payload;
}

export interface StreamLocalAgentRunOptions {
  agent: LocalAgentId;
  prompt: string;
  useApexTools?: boolean;
  onEvent: (event: LocalAgentRunEvent) => void;
  signal?: AbortSignal;
}

export async function streamLocalAgentRun({
  agent,
  prompt,
  useApexTools = false,
  onEvent,
  signal,
}: StreamLocalAgentRunOptions): Promise<void> {
  const response = await fetch('/apex-api/agents/run-stream', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ agent, prompt, confirmed: true, useApexTools }),
    signal,
  });

  if (!response.ok) {
    const payload = (await response.json().catch(() => ({}))) as { error?: string };

    throw new Error(payload.error ?? 'The local agent could not start.');
  }

  if (!response.body) {
    throw new Error('The local agent bridge did not return a progress stream.');
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();

  let buffer = '';

  const handleBlock = (block: string) => {
    for (const line of block.split('\n')) {
      const trimmed = line.trim();

      if (!trimmed.startsWith('data:')) {
        continue;
      }

      const raw = trimmed.slice('data:'.length).trim();

      if (!raw) {
        continue;
      }

      try {
        onEvent(JSON.parse(raw) as LocalAgentRunEvent);
      } catch {
        // Ignore a malformed progress frame; the result frame still arrives.
      }
    }
  };

  while (true) {
    const { done, value } = await reader.read();

    if (done) {
      break;
    }

    buffer += decoder.decode(value, { stream: true });

    let boundary = buffer.indexOf('\n\n');

    while (boundary >= 0) {
      handleBlock(buffer.slice(0, boundary));
      buffer = buffer.slice(boundary + 2);
      boundary = buffer.indexOf('\n\n');
    }
  }

  if (buffer.trim()) {
    handleBlock(buffer);
  }
}

export async function cancelLocalAgentRun(agent: LocalAgentId): Promise<void> {
  await fetch('/apex-api/agents/cancel', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ agent }),
  }).catch(() => undefined);
}
