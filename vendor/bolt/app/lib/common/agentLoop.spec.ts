import { describe, expect, it } from 'vitest';
import {
  getAgentCompletionProblems,
  getAgentLoopInstructions,
  getAgentLoopProgress,
  hasIncompleteTaskIntent,
  isServerAgentTool,
  MAX_AGENT_STEPS,
  MAX_INCOMPLETE_TASK_CONTINUATIONS,
  shouldAutoContinueIncompleteTask,
  type AgentPlan,
} from './agentLoop';
import type { AnyMessage } from '~/lib/persistence/messageMigration';

describe('server agent tool execution', () => {
  it('keeps plan and completion results out of client approval and dispatch', () => {
    expect(isServerAgentTool('agent_plan')).toBe(true);
    expect(isServerAgentTool('agent_complete')).toBe(true);

    for (const name of ['project_run_command', 'project_patch_file', 'web_search', 'plugin_example', undefined]) {
      expect(isServerAgentTool(name)).toBe(false);
    }
  });
});

const plan: AgentPlan = {
  goal: 'Change the button',
  steps: ['Inspect', 'Patch', 'Run and check'],
  criteria: [{ id: 'button', description: 'The requested button is present and checks pass.' }],
  requiresPreview: true,
};

const user: AnyMessage = { role: 'user', content: 'Change the button' };

function result(name: string, output: Record<string, unknown>, id = name) {
  return { type: `tool-${name}`, toolCallId: id, state: 'output-available', output };
}

function response(...parts: Record<string, unknown>[]): AnyMessage {
  return { role: 'assistant', parts };
}

const planned = result('agent_plan', { plan });
const edited = result('project_patch_file', { patched: true, changed: true }, 'edit');

const run = result(
  'project_run_command',
  { processId: 'server', purpose: 'run', status: 'running', previewReady: true },
  'run',
);
const test = result(
  'project_run_command',
  { processId: 'check', purpose: 'test', status: 'exited', exitCode: 0, previewReady: true },
  'test',
);

const complete = result('agent_complete', { completed: true });
const verifiedMessages = [user, response(planned, edited, run, test)];

describe('agent build loop', () => {
  it('polls a running install and returns to verification after a successful retry', () => {
    const install = result('project_run_command', { purpose: 'install', status: 'running', processId: 'install-1' });

    const waiting = result(
      'project_run_command',
      {
        purpose: 'run',
        status: 'waiting-for-install',
        installProcessId: 'install-1',
      },
      'waiting',
    );

    const failing = result('project_get_process_output', { purpose: 'run', exitCode: 127, isError: true });

    const done = result('project_get_process_output', {
      purpose: 'install',
      processId: 'install-1',
      status: 'exited',
      exitCode: 0,
    });

    const messages = [user, response(planned, edited, install, waiting)];

    const polling = getAgentLoopProgress(messages, true);
    expect(getAgentLoopInstructions(polling)).toContain('processId "install-1"');
    expect(polling.evidence).not.toContain('waiting');

    const recovery = getAgentLoopProgress([...messages, response(done, failing)], true);
    expect(recovery.installingProcessId).toBeUndefined();
    expect(getAgentLoopInstructions(recovery)).toContain('Recover the failed command');

    const finished = getAgentLoopProgress([...messages, response(done, failing, run, test, complete)], true);
    expect(finished.needsCommandRepair).toBe(false);
    expect(finished.status).toBe('ready');
  });
  it('retains the failed creation path after an invalid attempt to patch it', () => {
    const path = 'src/PomodoroTimer.tsx';
    const failedWrite = result('project_write_file', { isError: true, retryCreatePath: path });
    const invalidPatch = { type: 'tool-project_patch_file', state: 'output-error' };
    const messages = [user, response(planned, failedWrite, invalidPatch)];

    const retry = getAgentLoopProgress(messages, true);
    expect(getAgentLoopInstructions(retry)).toContain(`Create "${path}" with project_write_file`);

    const saved = result('project_write_file', { path, written: true });
    const recovered = getAgentLoopProgress([...messages, response(saved)], true);
    expect(recovered.retryCreatePath).toBeUndefined();
    expect(recovered.needsRepair).toBe(false);
  });

  it('stops after the same invalid write content fails twice but allows a corrected attempt', () => {
    const path = 'src/Clock.tsx';
    const content = 'export const Clock = () => <main>';
    const error = 'Syntax check failed for src/Clock.tsx: Unexpected token';

    const failedWrite = (id: string, source = content) => ({
      type: 'tool-project_write_file',
      toolCallId: id,
      input: { path, content: source, overwrite: false },
      state: 'output-available',
      output: { isError: true, retryCreatePath: path, error },
    });

    const first = getAgentLoopProgress([user, response(planned, failedWrite('write-1'))], true);
    expect(first.status).toBe('pending');
    expect(first.repeatedWriteFailure).toBeUndefined();

    const repeatedMessages = [user, response(planned, failedWrite('write-1'), failedWrite('write-2'))];
    const repeated = getAgentLoopProgress(repeatedMessages, true);
    expect(repeated.status).toBe('blocked');
    expect(repeated.repeatedWriteFailure).toMatchObject({ path, attempts: 2 });
    expect(getAgentLoopInstructions(repeated)).toContain('Stop retrying the same invalid write');

    const saved = result('project_write_file', { path, written: true });
    expect(getAgentLoopProgress([...repeatedMessages, response(saved)], true).repeatedWriteFailure).toBeUndefined();

    const corrected = failedWrite('write-3', 'export const Clock = () => <main />');
    expect(getAgentLoopProgress([user, response(planned, failedWrite('write-1'), corrected)], true).status).toBe(
      'pending',
    );
  });

  it('stops after four distinct failed writes to the same path', () => {
    const path = 'src/components/Button.tsx';
    const error = 'Syntax check failed for src/components/Button.tsx: Expression expected';

    const failedWrite = (id: string, source: string) => ({
      type: 'tool-project_write_file',
      toolCallId: id,
      input: { path, content: source, overwrite: false },
      state: 'output-available',
      output: { isError: true, retryCreatePath: path, error },
    });

    const attempts = [1, 2, 3, 4].map((index) => failedWrite(`write-${index}`, `export const Button = ${index};`));

    expect(getAgentLoopProgress([user, response(planned, ...attempts.slice(0, 3))], true).status).toBe('pending');

    const exhausted = getAgentLoopProgress([user, response(planned, ...attempts)], true);
    expect(exhausted.status).toBe('blocked');
    expect(exhausted.exhaustedWritePath).toMatchObject({ path, attempts: 4 });
    expect(getAgentLoopInstructions(exhausted)).toContain('Stop writing');

    const saved = result('project_write_file', { path, written: true });
    expect(
      getAgentLoopProgress([user, response(planned, ...attempts, saved)], true).exhaustedWritePath,
    ).toBeUndefined();
  });

  it('stops after the same unchanged write succeeds twice without modifying the file', () => {
    const path = 'package.json';

    const noOpWrite = (id: string) => ({
      type: 'tool-project_write_file',
      toolCallId: id,
      input: { path, content: '{"scripts":{}}' },
      state: 'output-available',
      output: { path, written: true, created: false, changed: false },
    });

    const first = getAgentLoopProgress([user, response(planned, noOpWrite('write-1'))], true);
    expect(first.status).toBe('pending');
    expect(first.repeatedNoOpWrite).toBeUndefined();

    const repeatedMessages = [user, response(planned, noOpWrite('write-1'), noOpWrite('write-2'))];
    const repeated = getAgentLoopProgress(repeatedMessages, true);
    expect(repeated.status).toBe('blocked');
    expect(repeated.repeatedNoOpWrite).toMatchObject({ path, attempts: 2 });
    expect(getAgentLoopInstructions(repeated)).toContain('Stop rewriting');

    const changed = result('project_write_file', { path, written: true, created: false, changed: true });
    expect(getAgentLoopProgress([...repeatedMessages, response(changed)], true).repeatedNoOpWrite).toBeUndefined();
  });

  it('requires a recorded plan, real execution, passing verification and explicit completion', () => {
    const initial = getAgentLoopProgress([user, response({ type: 'text', text: 'I will build it.' })], true);
    expect(initial.status).toBe('pending');
    expect(getAgentCompletionProblems(initial)).toHaveLength(3);

    const verified = getAgentLoopProgress(verifiedMessages, true);
    expect(verified).toMatchObject({ status: 'pending', edited: true, ran: true, tested: true, previewReady: true });
    expect(getAgentCompletionProblems(verified)).toEqual([]);
    expect(getAgentLoopProgress([...verifiedMessages, response(complete)], true).status).toBe('ready');
  });

  it('does not treat a started check or an install as passing verification', () => {
    for (const output of [
      { processId: 'test', purpose: 'test', status: 'running' },
      { processId: 'install', purpose: 'install', status: 'exited', exitCode: 0 },
    ]) {
      const progress = getAgentLoopProgress(
        [user, response(planned, edited, run, result('project_run_command', output), complete)],
        true,
      );
      expect(progress.tested).toBe(false);
      expect(progress.status).toBe('pending');
    }
  });

  it('repairs failed checks and requires a fresh passing result after the repair', () => {
    const failed = result('project_run_command', {
      processId: 'bad',
      purpose: 'test',
      status: 'exited',
      exitCode: 1,
      isError: true,
    });

    const messages = [user, response(planned, edited, run, failed, edited)];
    expect(getAgentLoopProgress(messages, true).tested).toBe(false);
    expect(getAgentLoopProgress([...messages, response(test, complete)], true).status).toBe('ready');
  });

  it('invalidates passing verification and completion after any subsequent change', () => {
    const messages = [...verifiedMessages, response(complete, edited)];
    expect(getAgentLoopProgress(messages, true)).toMatchObject({ tested: false, status: 'pending' });
    expect(getAgentLoopProgress([...messages, response(test, complete)], true).status).toBe('ready');
  });

  it('rejects a check started before an edit even if it finishes afterward', () => {
    const started = result('project_run_command', { processId: 'check', purpose: 'test', status: 'running' });

    const polled = result('project_get_process_output', {
      processId: 'check',
      purpose: 'test',
      status: 'exited',
      exitCode: 0,
    });

    const progress = getAgentLoopProgress([user, response(planned, started, edited, run, polled, complete)], true);
    expect(progress.tested).toBe(false);
    expect(progress.status).toBe('pending');
  });

  it('requires a check after execution and does not complete after stopping the app', () => {
    const nonWebPlan = result('agent_plan', { plan: { ...plan, requiresPreview: false } });
    const earlyTest = { ...test, output: { ...test.output, previewReady: false } };

    const programRun = result('project_run_command', {
      processId: 'program',
      purpose: 'run',
      status: 'exited',
      exitCode: 0,
    });
    expect(
      getAgentLoopProgress([user, response(nonWebPlan, edited, earlyTest, programRun, complete)], true).tested,
    ).toBe(false);
    expect(
      getAgentLoopProgress([user, response(nonWebPlan, edited, programRun, earlyTest, complete)], true).status,
    ).toBe('ready');
    expect(
      getAgentLoopProgress(
        [
          ...verifiedMessages,
          response(complete, result('project_stop_process', { processId: 'server', stopped: true, purpose: 'run' })),
        ],
        true,
      ).status,
    ).toBe('pending');
  });

  it('invalidates a non-web program run after edits', () => {
    const progress = getAgentLoopProgress(
      [
        user,
        response(
          result('agent_plan', { plan: { ...plan, requiresPreview: false } }),
          result('project_run_command', { processId: 'script', purpose: 'run', status: 'exited', exitCode: 0 }),
          edited,
          { ...test, output: { ...test.output, previewReady: false } },
          complete,
        ),
      ],
      true,
    );
    expect(progress.ran).toBe(false);
    expect(progress.status).toBe('pending');
  });

  it('requires preview readiness for a web app and notices a stopped preview', () => {
    const progress = getAgentLoopProgress(
      [
        ...verifiedMessages,
        response(
          complete,
          result('project_get_process_output', {
            processId: 'server',
            purpose: 'run',
            previewReady: false,
            status: 'exited',
            exitCode: 1,
          }),
        ),
      ],
      true,
    );
    expect(progress.previewReady).toBe(false);
    expect(progress.status).toBe('pending');
    expect(getAgentCompletionProblems(progress)).toContain('Confirm a running preview.');
  });

  it('does not force unnecessary edits when a request is already satisfied', () => {
    const progress = getAgentLoopProgress(
      [
        user,
        response(
          planned,
          result('project_read_file', { content: 'requested button already present' }),
          run,
          test,
          complete,
        ),
      ],
      true,
    );
    expect(progress).toMatchObject({ edited: false, status: 'ready' });
  });

  it('no-op patches preserve verification while plan revisions invalidate completion', () => {
    expect(
      getAgentLoopProgress(
        [...verifiedMessages, response(result('project_patch_file', { patched: true, changed: false }), complete)],
        true,
      ).status,
    ).toBe('ready');
    expect(getAgentLoopProgress([...verifiedMessages, response(complete, planned)], true).status).toBe('pending');
  });

  it('excludes failed and unfinished command evidence', () => {
    const progress = getAgentLoopProgress(
      [
        user,
        response(
          result('project_run_command', { processId: 'pending', status: 'running' }, 'pending'),
          result('project_patch_file', { isError: true }, 'failed'),
          result('project_read_file', { content: 'source' }, 'read'),
        ),
      ],
      true,
    );
    expect(progress.evidence).toEqual(['read']);
  });

  it('isolates each follow-up from previous plans, changes and checks', () => {
    expect(
      getAgentLoopProgress(
        [...verifiedMessages, response(complete), { role: 'user', content: 'Move the microphone' }],
        true,
      ),
    ).toMatchObject({ status: 'pending', plan: undefined, tested: false, edited: false, steps: 0, evidence: [] });
  });

  it('keeps informational requests and disabled agent mode outside the build loop', () => {
    expect(getAgentLoopProgress([{ role: 'user', content: 'Explain this component' }], true).status).toBe('inactive');
    expect(getAgentLoopProgress([user], false).status).toBe('inactive');
  });

  it('bounds the task across browser continuation requests and respects denial', () => {
    const messages = [
      user,
      ...Array.from({ length: MAX_AGENT_STEPS }, () =>
        response({ type: 'step-start' }, result('project_read_file', { content: 'source' })),
      ),
    ];
    expect(getAgentLoopProgress(messages, true).status).toBe('limited');

    const denied = getAgentLoopProgress(
      [user, response({ type: 'tool-project_run_command', toolCallId: 'denied', state: 'output-denied' })],
      true,
    );
    expect(denied.status).toBe('blocked');
    expect(getAgentLoopInstructions(denied)).toContain('without claiming success');
  });

  it('rejects completion while project operations are still pending', () => {
    const progress = getAgentLoopProgress(
      [
        ...verifiedMessages,
        response({ type: 'tool-project_patch_file', toolCallId: 'pending', state: 'input-available' }, complete),
      ],
      true,
    );
    expect(progress.status).toBe('pending');
    expect(getAgentCompletionProblems(progress)).toContain('Wait for pending project tool results before completing.');
  });
});

describe('incomplete task continuation', () => {
  it('recognizes an announced next action instead of a finished answer', () => {
    expect(hasIncompleteTaskIntent('Let me fix the TypeScript errors by rewriting db.ts:')).toBe(true);
    expect(hasIncompleteTaskIntent('I need to fix the db.ts types.\n\nooh')).toBe(true);
    expect(hasIncompleteTaskIntent("Now let's run the typecheck.")).toBe(true);
  });

  it('recognizes tool-call syntax printed as text as an unfinished action', () => {
    expect(
      hasIncompleteTaskIntent(
        '<tool_call>project_run_command<arg_key>command</arg_key><arg_value>npm install</arg_value></tool_call>',
      ),
    ).toBe(true);
    expect(hasIncompleteTaskIntent('{"name":"project_read_file","parameters":{"path":"src/App.tsx"}}')).toBe(true);
    expect(
      hasIncompleteTaskIntent('<invoke name="project_write_file"><parameter name="path">src/App.tsx</parameter>'),
    ).toBe(true);
  });

  it('does not continue a normal final answer or a request for user input', () => {
    expect(hasIncompleteTaskIntent('The app is built and the checks pass.')).toBe(false);
    expect(hasIncompleteTaskIntent('Let me know if you want any changes.')).toBe(false);
    expect(hasIncompleteTaskIntent(undefined)).toBe(false);
  });

  it('only resumes an active pending task, with a hard attempt cap', () => {
    const text = 'Let me fix the page imports:';
    const base = { text, enabled: true, status: 'pending', continuationCount: 0 };

    expect(shouldAutoContinueIncompleteTask({ ...base, continuationCount: 0 })).toBe(true);
    expect(shouldAutoContinueIncompleteTask({ ...base, continuationCount: MAX_INCOMPLETE_TASK_CONTINUATIONS })).toBe(
      false,
    );
    expect(shouldAutoContinueIncompleteTask({ ...base, status: 'ready' })).toBe(false);
    expect(shouldAutoContinueIncompleteTask({ ...base, status: 'blocked' })).toBe(false);
    expect(shouldAutoContinueIncompleteTask({ ...base, status: 'limited' })).toBe(false);
    expect(shouldAutoContinueIncompleteTask({ ...base, enabled: false })).toBe(false);
  });
});
