import type { UIMessage } from 'ai';
import { describe, expect, it } from 'vitest';
import {
  getAgentActivities,
  getToolActivityLabel,
  getToolDisplayError,
  getToolDisplayState,
  shouldContinueAfterToolResults,
} from './toolActivity';

describe('tool activity status', () => {
  it('shows application errors as failures even when the SDK says output-available', () => {
    const part = {
      type: 'tool-project_run_command',
      state: 'output-available',
      output: { isError: true, error: 'ENOENT' },
    };
    expect(getToolDisplayState(part)).toBe('output-error');
    expect(getToolDisplayError(part)).toBe('ENOENT');
  });

  it('does not claim an unchanged write edited the file', () => {
    expect(
      getToolActivityLabel(
        'project_write_file',
        { path: 'package.json' },
        { written: true, created: false, changed: false },
        'output-available',
      ),
    ).toContain('Unchanged package.json');
  });

  it('distinguishes a started server from a completed command', () => {
    const part = { type: 'tool-project_run_command', state: 'output-available', output: { status: 'running' } };
    expect(getToolDisplayState(part)).toBe('process-running');
    expect(getToolDisplayState({ ...part, output: { status: 'exited', exitCode: 0 } })).toBe('output-available');
  });

  it('also recognizes failed exits in saved results without an isError field', () => {
    const part = {
      type: 'tool-project_get_process_output',
      state: 'output-available',
      output: { status: 'exited', exitCode: 1 },
    };
    expect(getToolDisplayState(part)).toBe('output-error');
    expect(getToolDisplayError(part)).toBe('Command exited with code 1.');
  });

  it('shows a blocked task as unresolved with its concrete reason', () => {
    const part = {
      type: 'tool-agent_complete',
      state: 'output-available',
      output: { completed: false, blocked: true, reason: 'Registry unavailable.' },
    };
    expect(getToolDisplayState(part)).toBe('output-error');
    expect(getToolDisplayError(part)).toBe('Registry unavailable.');
  });
});

describe('tool result continuation', () => {
  const invalid: UIMessage['parts'][number] = {
    type: 'dynamic-tool',
    toolName: 'project_read_file',
    toolCallId: 'invalid',
    state: 'output-error',
    input: {},
    errorText: 'Missing path.',
  };
  const completed: UIMessage['parts'][number] = {
    type: 'tool-project_list_paths',
    toolCallId: 'completed',
    state: 'output-available',
    input: {},
    output: { entries: [] },
  };
  const shouldContinue = (parts: UIMessage['parts']) =>
    shouldContinueAfterToolResults({ messages: [{ role: 'assistant', id: 'reply', parts }] });

  it('does not restart a request after the server stops on an invalid call', () => {
    expect(shouldContinue([completed, { type: 'step-start' }, invalid])).toBe(false);
  });

  it('continues after the browser supplies a result for a valid call in the same step', () => {
    expect(shouldContinue([invalid, completed])).toBe(true);
  });
});

describe('agent activity monitor', () => {
  const turn = (parts: UIMessage['parts']): UIMessage[] => [
    { id: 'u1', role: 'user', parts: [{ type: 'text', text: 'build it' }] },
    { id: 'a1', role: 'assistant', parts },
  ];

  it('reports thinking while streaming with no tool activity', () => {
    const activities = getAgentActivities({ messages: turn([{ type: 'step-start' }]), isStreaming: true });

    expect(activities[0]).toMatchObject({ state: 'thinking', stillRunning: true });
  });

  it('reports a pending native tool as still running', () => {
    const activities = getAgentActivities({
      messages: turn([
        {
          type: 'tool-project_read_file',
          toolCallId: 'read-1',
          state: 'input-available',
          input: { path: '/home/project/src/app.tsx' },
        },
      ]),
      isStreaming: true,
    });

    expect(activities[0]).toMatchObject({ state: 'tool-pending', stillRunning: true, label: 'Read src/app.tsx' });
  });

  it('keeps a background process visible as still running', () => {
    const activities = getAgentActivities({
      messages: turn([
        {
          type: 'tool-project_run_command',
          toolCallId: 'run-1',
          state: 'output-available',
          input: { command: 'npm run dev' },
          output: { status: 'running' },
        },
      ]),
      isStreaming: false,
    });

    expect(activities[0]).toMatchObject({ state: 'process-running', stillRunning: true });
  });

  it('marks clarification questions as needing the user', () => {
    const activities = getAgentActivities({
      messages: turn([{ type: 'tool-apex_ask_question', toolCallId: 'ask-1', state: 'input-available', input: {} }]),
      isStreaming: false,
    });

    expect(activities[0]).toMatchObject({ state: 'approval-needed', stillRunning: false });
  });

  it('does not show thinking after work finishes', () => {
    const activities = getAgentActivities({
      messages: turn([
        {
          type: 'tool-project_list_paths',
          toolCallId: 'list-1',
          state: 'output-available',
          input: {},
          output: { entries: [] },
        },
      ]),
      isStreaming: false,
    });

    expect(activities).toHaveLength(1);
    expect(activities[0]).toMatchObject({ state: 'done', stillRunning: false });
  });
});
