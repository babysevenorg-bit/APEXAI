import {
  getMessageParts,
  getMessageText,
  getToolCallId,
  getToolInput,
  getToolName,
  getToolOutput,
  getToolState,
  type AnyMessage,
} from '~/lib/persistence/messageMigration';

export const MAX_AGENT_STEPS = 32;

/**
 * A byte-for-byte identical failed write cannot become valid by being sent
 * again. Stop after the second attempt so a small model cannot consume the
 * whole step budget replaying the same rejected content.
 */
export const MAX_IDENTICAL_WRITE_ATTEMPTS = 2;

/**
 * Distinct invalid attempts to the same path can also consume the whole step
 * budget. Cap those as well, while still allowing a small number of genuine
 * corrections after reading the exact validation error.
 */
export const MAX_PATH_WRITE_FAILURES = 4;

/**
 * A small model can end a turn with a stated next action instead of calling the
 * tool. Resume that turn a few times, but never let prose-only "continuations"
 * consume the whole request budget.
 */
export const MAX_INCOMPLETE_TASK_CONTINUATIONS = 3;

function hashText(value: string) {
  let hash = 2166136261;

  for (let index = 0; index < value.length; index++) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }

  return (hash >>> 0).toString(36);
}

function firstErrorLine(value: unknown) {
  const text =
    typeof value === 'string'
      ? value
      : value && typeof value === 'object' && 'message' in value && typeof value.message === 'string'
        ? value.message
        : 'Write failed';

  const [line = text] = text.split(/\r?\n/);

  return line.slice(0, 240);
}

/** These tools execute on the server and must never receive a client approval result. */
export function isServerAgentTool(name: string | undefined): boolean {
  return name === 'agent_plan' || name === 'agent_complete';
}

export interface AgentPlan {
  goal: string;
  steps: string[];
  criteria: Array<{ id: string; description: string }>;
  requiresPreview: boolean;
}

export function isAgentPlan(value: unknown): value is AgentPlan {
  if (!value || typeof value !== 'object') {
    return false;
  }

  const plan = value as Partial<AgentPlan>;

  return (
    typeof plan.goal === 'string' &&
    Array.isArray(plan.steps) &&
    plan.steps.every((step) => typeof step === 'string') &&
    Array.isArray(plan.criteria) &&
    plan.criteria.length > 0 &&
    plan.criteria.every(
      (criterion) => typeof criterion?.id === 'string' && typeof criterion.description === 'string',
    ) &&
    typeof plan.requiresPreview === 'boolean'
  );
}

export function getAgentLoopProgress(messages: AnyMessage[], enabled: boolean) {
  const userIndex = messages.findLastIndex((message) => message.role === 'user');

  const text =
    userIndex >= 0
      ? getMessageText(messages[userIndex])
          .replace(/\[(?:Model|Provider):[^\]]*\]/g, '')
          .trim()
      : '';
  const informational =
    /^(?:(?:please|can you|could you)\s+)*(?:explain|tell me|what|where|when|why|how|which|who|find|search|research)\b/i.test(
      text,
    ) && !/\b(?:build|create|implement|make|add|change|edit|fix|update|remove|move|replace|refactor)\b/i.test(text);

  let plan: AgentPlan | undefined;
  let lastEdit = -1;
  let lastFailure = -1;
  let lastCommandFailure = -1;
  let lastPassingTest = -1;
  let lastRun = -1;
  let lastPlan = -1;
  let previewReady = false;
  let denied = false;
  let completedAt = -1;
  let blocked = false;
  let steps = 0;
  let position = 0;

  const evidence: string[] = [];
  const starts = new Map<string, number>();

  let retryCreatePath: string | undefined;
  let installingProcessId: string | undefined;
  let runningProcessId: string | undefined;
  let repeatedWriteFailure: { path: string; error: string; attempts: number } | undefined;
  let repeatedNoOpWrite: { path: string; attempts: number } | undefined;
  let exhaustedWritePath: { path: string; attempts: number; error: string } | undefined;

  const failedWrites = new Map<string, { path: string; count: number; error: string }>();
  const pathFailures = new Map<string, number>();
  const noOpWrites = new Map<string, number>();

  const toolPath = (part: unknown, output: Record<string, unknown>) => {
    const input = getToolInput(part) as Record<string, unknown> | undefined;

    return (
      (typeof input?.path === 'string' && input.path) || (typeof output.path === 'string' && output.path) || undefined
    );
  };

  const recordFailedWrite = (path: string | undefined, content: unknown, error: unknown) => {
    if (!path) {
      return;
    }

    const normalizedError = firstErrorLine(error);
    const signature = `${path}\u0000${hashText(typeof content === 'string' ? content : '')}\u0000${hashText(normalizedError)}`;
    const count = (failedWrites.get(signature)?.count ?? 0) + 1;
    const pathAttempts = (pathFailures.get(path) ?? 0) + 1;

    failedWrites.set(signature, { path, count, error: normalizedError });
    pathFailures.set(path, pathAttempts);

    if (count >= MAX_IDENTICAL_WRITE_ATTEMPTS) {
      repeatedWriteFailure = { path, error: normalizedError, attempts: count };
    }

    if (pathAttempts >= MAX_PATH_WRITE_FAILURES) {
      exhaustedWritePath = { path, attempts: pathAttempts, error: normalizedError };
    }
  };

  const clearFailedWrites = (path: string) => {
    for (const [signature, record] of failedWrites) {
      if (record.path === path) {
        failedWrites.delete(signature);
      }
    }

    pathFailures.delete(path);

    if (repeatedWriteFailure?.path === path) {
      repeatedWriteFailure = undefined;
    }

    if (exhaustedWritePath?.path === path) {
      exhaustedWritePath = undefined;
    }
  };

  let pendingProjectCalls = false;

  for (const message of messages.slice(userIndex + 1)) {
    if (message.role !== 'assistant') {
      continue;
    }

    const parts = getMessageParts(message) ?? [];
    steps +=
      parts.filter((part) => part.type === 'step-start').length || (parts.some((part) => getToolName(part)) ? 1 : 0);

    for (const part of parts) {
      const name = getToolName(part);

      if (!name) {
        continue;
      }

      position++;

      const output = getToolOutput(part) as Record<string, unknown> | undefined;
      const state = getToolState(part);
      denied ||= state === 'output-denied' || output?.denied === true;

      if (
        name.startsWith('project_') &&
        (state === 'input-available' || state === 'input-streaming' || state === 'approval-requested')
      ) {
        pendingProjectCalls = true;
      }

      if (name.startsWith('project_') && state === 'output-error') {
        lastFailure = position;
      }

      if (name === 'project_write_file' && state === 'output-error') {
        const input = getToolInput(part) as Record<string, unknown> | undefined;

        recordFailedWrite(
          typeof input?.path === 'string' ? input.path : undefined,
          input?.content,
          output?.error ?? 'Invalid tool call',
        );
      }

      if (state !== 'output-available' || !output) {
        continue;
      }

      if (name === 'agent_complete' && output.blocked === true) {
        blocked = true;
      }

      const failed = output.isError === true || (typeof output.exitCode === 'number' && output.exitCode !== 0);
      const commandResult = name === 'project_run_command' || name === 'project_get_process_output';
      const processId = typeof output.processId === 'string' ? output.processId : undefined;
      const input = commandResult ? (getToolInput(part) as Record<string, unknown> | undefined) : undefined;
      const purpose = output.purpose ?? (name === 'project_run_command' ? input?.purpose : undefined);

      if (commandResult && purpose === 'install' && processId) {
        if (output.status === 'running') {
          installingProcessId = processId;
        } else if (processId === installingProcessId && output.status === 'exited') {
          installingProcessId = undefined;
        }
      }

      if (commandResult && purpose === 'run' && processId) {
        if (output.status === 'running') {
          runningProcessId = processId;
        } else if (processId === runningProcessId && output.status === 'exited') {
          runningProcessId = undefined;
        }
      }

      if (commandResult && output.status === 'waiting-for-install' && typeof output.installProcessId === 'string') {
        installingProcessId = output.installProcessId;
      }

      if (name === 'project_stop_process' && output.stopped === true) {
        if (processId === installingProcessId) {
          installingProcessId = undefined;
        }

        if (processId === runningProcessId) {
          runningProcessId = undefined;
        }
      }

      if (name === 'project_write_file' && failed) {
        const input = getToolInput(part) as Record<string, unknown> | undefined;

        const path =
          typeof output.retryCreatePath === 'string'
            ? output.retryCreatePath
            : typeof input?.path === 'string'
              ? input.path
              : undefined;

        recordFailedWrite(path, input?.content, output.error ?? 'Write failed');

        if (typeof output.retryCreatePath === 'string') {
          retryCreatePath = output.retryCreatePath;
        }
      }

      if (
        !failed &&
        typeof output.path === 'string' &&
        ['project_write_file', 'project_patch_file', 'project_replace_lines'].includes(name) &&
        output.changed !== false &&
        (output.written === true || output.patched === true)
      ) {
        clearFailedWrites(output.path);
      }

      if (!failed && output.path === retryCreatePath && (name === 'project_read_file' || output.written === true)) {
        retryCreatePath = undefined;
      }

      if (commandResult && typeof output.previewReady === 'boolean') {
        previewReady = output.previewReady;
      }

      if (name === 'project_stop_process' && output.stopped === true && output.purpose === 'run') {
        previewReady = false;
      }

      if (failed) {
        if (name.startsWith('project_')) {
          lastFailure = position;
        }

        if (commandResult) {
          lastCommandFailure = position;
        }

        continue;
      }

      if (name === 'agent_plan' && isAgentPlan(output.plan)) {
        plan = output.plan;
        lastPlan = position;
      }

      if (name === 'agent_complete' && output.completed === true) {
        completedAt = position;
      }

      if (['project_write_file', 'project_replace_lines', 'project_patch_file', 'project_delete_path'].includes(name)) {
        const path = toolPath(part, output);

        if (
          output.changed !== false &&
          (output.written === true || output.patched === true || output.deleted === true)
        ) {
          lastEdit = position;

          if (path) {
            noOpWrites.delete(path);

            if (repeatedNoOpWrite?.path === path) {
              repeatedNoOpWrite = undefined;
            }
          }
        }

        if (name === 'project_write_file' && output.changed === false && output.written === true && path) {
          const attempts = (noOpWrites.get(path) ?? 0) + 1;

          noOpWrites.set(path, attempts);

          if (attempts >= MAX_IDENTICAL_WRITE_ATTEMPTS) {
            repeatedNoOpWrite = { path, attempts };
          }
        }
      }

      if (name === 'project_run_command' && processId) {
        starts.set(processId, position);
      }

      if (commandResult) {
        const startedAt = processId ? starts.get(processId) : undefined;

        if (
          purpose === 'run' &&
          output.status === 'exited' &&
          output.exitCode === 0 &&
          startedAt !== undefined &&
          startedAt > lastEdit
        ) {
          lastRun = position;
        }

        if (
          purpose === 'test' &&
          output.status === 'exited' &&
          output.exitCode === 0 &&
          startedAt !== undefined &&
          startedAt > lastEdit &&
          startedAt > lastFailure &&
          (lastRun > lastEdit || previewReady)
        ) {
          lastPassingTest = position;
        }
      }

      const id = getToolCallId(part);

      if (
        id &&
        name.startsWith('project_') &&
        output.status !== 'waiting-for-install' &&
        (output.status !== 'running' || output.previewReady === true)
      ) {
        evidence.push(id);
      }
    }
  }

  const tested = lastPassingTest > lastEdit && lastPassingTest > lastFailure && lastPassingTest >= 0;
  const active = enabled && userIndex >= 0 && !informational;
  const ran = (lastRun > lastEdit && lastRun >= 0) || previewReady;

  const completed =
    completedAt > lastPlan &&
    completedAt > lastEdit &&
    completedAt > lastFailure &&
    tested &&
    ran &&
    Boolean(plan) &&
    (!plan?.requiresPreview || previewReady) &&
    !pendingProjectCalls;
  const status = !active
    ? 'inactive'
    : denied || blocked || repeatedWriteFailure || repeatedNoOpWrite || exhaustedWritePath
      ? 'blocked'
      : completed
        ? 'ready'
        : steps >= MAX_AGENT_STEPS
          ? 'limited'
          : 'pending';

  return {
    status,
    plan,
    edited: lastEdit >= 0,
    needsRepair: lastFailure > Math.max(lastEdit, lastPassingTest),
    needsCommandRepair: lastCommandFailure > Math.max(lastEdit, lastPassingTest),
    retryCreatePath,
    repeatedWriteFailure,
    repeatedNoOpWrite,
    exhaustedWritePath,
    installingProcessId,
    runningProcessId,
    ran,
    previewReady,
    tested,
    steps,
    evidence,
    pendingProjectCalls,
  };
}

const INCOMPLETE_ACTION_PATTERN =
  /\b(?:let me|let's|i(?:'ll| will| need to| have to|'m going to)|now i|next i|first i)\s+(?:(?:properly|quickly|now|just|then)\s+)?(?:fix|check|continue|update|rewrite|install|run|create|add|patch|inspect|read|review|verify|start|test|apply|complete|implement|resolve|repair|finish|look|try|make|build|remove|edit|configure|debug|re-?run|address|correct|change|search|find|write|replace|record|call|use|poll|wait)\b/i;

/** Small models often print tool syntax as prose; it is an unfinished action, not a final answer. */
const PRINTED_TOOL_CALL_PATTERN =
  /<\/?(?:tool_call|toolCall|invoke|boltAction|function|parameter)\b|\[?\s*\{\s*["'](?:name|tool)["']\s*:\s*["'][\w./-]+["']\s*,\s*["'](?:arguments|parameters|input)["']\s*:\s*\{|\b(?:project_\w+|write|read|shell|run_command)\s*\(/i;

/** Detect a turn that ended on "let me fix..." or a printed call instead of a real tool call. */
export function hasIncompleteTaskIntent(text: string | undefined): boolean {
  if (!text) {
    return false;
  }

  const tail = text.trim().slice(-600);

  return INCOMPLETE_ACTION_PATTERN.test(tail) || PRINTED_TOOL_CALL_PATTERN.test(tail);
}

export function shouldAutoContinueIncompleteTask({
  text,
  status,
  enabled,
  continuationCount,
}: {
  text: string | undefined;
  status: string;
  enabled: boolean;
  continuationCount: number;
}): boolean {
  return (
    enabled &&
    status === 'pending' &&
    continuationCount < MAX_INCOMPLETE_TASK_CONTINUATIONS &&
    hasIncompleteTaskIntent(text)
  );
}

export function getAgentCompletionProblems(progress: ReturnType<typeof getAgentLoopProgress>) {
  const problems: string[] = [];

  if (progress.status === 'inactive') {
    problems.push('There is no active build task.');
  }

  if (progress.pendingProjectCalls) {
    problems.push('Wait for pending project tool results before completing.');
  }

  if (!progress.plan) {
    problems.push('Record a plan with explicit completion criteria using agent_plan.');
  }

  if (!progress.ran) {
    problems.push('Run the app or requested program and inspect the result.');
  }

  if (progress.plan?.requiresPreview && !progress.previewReady) {
    problems.push('Confirm a running preview.');
  }

  if (!progress.tested) {
    problems.push(
      'Run a relevant test/check with purpose test and confirm exit code 0 after the latest edit or failure.',
    );
  }

  return problems;
}

export function getAgentLoopInstructions(progress: ReturnType<typeof getAgentLoopProgress>) {
  if (progress.status === 'inactive') {
    return '';
  }

  if (progress.repeatedWriteFailure) {
    const { path, error, attempts } = progress.repeatedWriteFailure;

    return `Stop retrying the same invalid write to ${JSON.stringify(path)}. Identical content failed ${attempts} times with: ${error}. Explain the blocker and list unmet completion criteria. Do not call tools. If the user asks to continue, read the file and submit a smaller corrected version.`;
  }

  if (progress.repeatedNoOpWrite) {
    const { path, attempts } = progress.repeatedNoOpWrite;

    return `Stop rewriting ${JSON.stringify(path)}: the last ${attempts} writes matched the existing file and changed nothing. Move to the next distinct step, such as installing dependencies or running a check. Do not call tools for another identical write.`;
  }

  if (progress.exhaustedWritePath) {
    const { path, attempts, error } = progress.exhaustedWritePath;

    return `Stop writing ${JSON.stringify(path)}: ${attempts} separate attempts failed validation, most recently with: ${error}. Read the file, explain the blocker and list unmet completion criteria. Do not call tools until the user gives new direction.`;
  }

  if (progress.status === 'blocked') {
    return 'Stop using tools. Explain the blocker or denied operation and list unmet completion criteria without claiming success.';
  }

  if (progress.status === 'limited') {
    return `The ${MAX_AGENT_STEPS}-step task limit was reached. Stop using tools and report actual progress, unmet completion criteria, and checks that did not pass.`;
  }

  if (progress.status === 'ready') {
    return 'The completion gate accepted this task. Summarize the relevant changed files, passing checks, and fulfilled criteria. Do not start unrelated work.';
  }

  if (!progress.plan) {
    return 'Use the available project tools to list files and read relevant files if you need context for the latest request. Call agent_plan as soon as you have enough context, ideally before edits, with a concise plan and observable completion criteria grounded in the existing project. Completion requires a recorded plan.';
  }

  const nextAction = progress.installingProcessId
    ? `Poll the dependency install with project_get_process_output and processId ${JSON.stringify(progress.installingProcessId)}. Wait for exit code 0 before starting the app or running checks.`
    : progress.needsCommandRepair && !progress.retryCreatePath
      ? 'Recover the failed command. Use its process output to check whether dependencies finished installing. Retry the dev server or check with project_run_command after the cause is resolved.'
      : progress.needsRepair
        ? progress.retryCreatePath
          ? `Create ${JSON.stringify(progress.retryCreatePath)} with project_write_file. Its earlier write failed validation before saving. Send path and complete valid content with real line breaks. Split long code into smaller complete files if needed. Use a numbered patch only after the file exists.`
          : 'Repair the latest failed project tool action. Use its exact error, reread the file if needed, and retry only after correcting the cause. Do not run or complete yet.'
        : !progress.edited
          ? 'Follow the plan for the existing project. Use project_run_command when you need to install dependencies or check the project before editing. Use project_write_file to create files or replace a starter placeholder with complete source. For targeted edits, use project_replace_lines after a numbered read. Implement the requested changes before reporting completion.'
          : !progress.ran
            ? 'Run the changed app or program now with project_run_command and purpose="run". Inspect its output.'
            : !progress.tested
              ? 'Run the smallest relevant check now with project_run_command and purpose="test". Prefer an existing project script that checks the changed source. Wait for exit code 0; repair failures before continuing.'
              : progress.plan?.requiresPreview && !progress.previewReady
                ? 'Start or inspect the app preview now. Confirm it is running before completing.'
                : 'Call agent_complete alone and report every recorded criterion by its exact ID. The server attaches evidence from successful project tool calls automatically; do not provide process IDs, command names, or guessed evidence IDs.';

  return `Follow the recorded plan. Inspect any remaining relevant files, then use targeted patches. Run the app/program with purpose run; use an existing live server for follow-up UI edits. Run the smallest relevant available checks with purpose test and wait for exit code 0. If a check fails, inspect its output, patch the cause, and rerun the check. Any edit after a passing check requires fresh verification. Call agent_complete alone and report each planned criterion by its exact ID; the server attaches evidence from successful project tool calls automatically. A plan or started process alone is not completion. If no automated test script exists, use an available typecheck, lint, focused runtime assertion, or smoke check and explain its limits; do not invent passing tests. If work cannot proceed, report outcome blocked with a concrete reason.
NEXT REQUIRED ACTION: ${nextAction}
Do not send a prose response while this action is pending. Remaining task steps: ${MAX_AGENT_STEPS - progress.steps}. Confirmed: plan=${Boolean(progress.plan)}, edits=${progress.edited}, run=${progress.ran}, passing check after latest changes=${progress.tested}, preview=${progress.previewReady}.
Recorded criteria: ${JSON.stringify(progress.plan?.criteria ?? [])}. Report each criterion by its exact ID; the server attaches successful project tool-call evidence automatically.`;
}
