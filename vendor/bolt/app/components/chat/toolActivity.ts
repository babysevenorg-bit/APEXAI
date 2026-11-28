import { isToolUIPart, lastAssistantMessageIsCompleteWithToolCalls, type UIMessage } from 'ai';
import { isModelThinking } from './Thinking';
import { APEX_QUESTION_TOOL } from '~/lib/common/apexQuestion';
import {
  getMessageParts,
  getToolCallId,
  getToolInput,
  getToolName,
  getToolOutput,
  getToolState,
} from '~/lib/persistence/messageMigration';
import { TOOL_EXECUTION_DENIED, TOOL_EXECUTION_ERROR, TOOL_NO_EXECUTE_FUNCTION } from '~/utils/constants';

export function shouldContinueAfterToolResults({ messages }: { messages: UIMessage[] }) {
  if (!lastAssistantMessageIsCompleteWithToolCalls({ messages })) {
    return false;
  }

  // The server can retry invalid calls within its step limit. An error-only step must not start a fresh request.
  const parts = messages.at(-1)!.parts;
  const stepStart = parts.findLastIndex((part) => part.type === 'step-start');

  return parts
    .slice(stepStart + 1)
    .some((part) => isToolUIPart(part) && !part.providerExecuted && part.state === 'output-available');
}

export function getToolDisplayState(part: unknown) {
  const state = getToolState(part);
  const rawOutput = getToolOutput(part);
  const output = rawOutput && typeof rawOutput === 'object' ? (rawOutput as Record<string, unknown>) : {};

  if (
    state === 'output-error' ||
    state === 'output-denied' ||
    output.isError === true ||
    output.blocked === true ||
    [TOOL_EXECUTION_DENIED, TOOL_EXECUTION_ERROR, TOOL_NO_EXECUTE_FUNCTION].includes(rawOutput as any) ||
    (output.status === 'exited' && typeof output.exitCode === 'number' && output.exitCode !== 0)
  ) {
    return 'output-error';
  }

  if (
    state === 'output-available' &&
    output.status === 'running' &&
    ['project_run_command', 'project_get_process_output'].includes(getToolName(part) ?? '')
  ) {
    return 'process-running';
  }

  return state;
}

/** Human-readable activity text shared by the timeline and the composer monitor. */
export function getToolActivityLabel(toolName: string, rawInput: unknown, rawOutput?: unknown, state?: string): string {
  const input = rawInput && typeof rawInput === 'object' ? (rawInput as Record<string, unknown>) : {};
  const output = rawOutput && typeof rawOutput === 'object' ? (rawOutput as Record<string, unknown>) : {};
  const path = typeof input.path === 'string' ? input.path : '';
  const shortPath = path.replace(/^\/home\/project\/?/, '');

  if (state === 'output-error') {
    if (toolName === 'agent_complete') {
      return output.blocked === true ? 'Task blocked' : 'Completion criteria not met';
    }

    const command = input.command ?? output.command;

    return `Failed: ${typeof command === 'string' ? command : shortPath || toolName}`;
  }

  if (output.status === 'waiting-for-install' && typeof output.command === 'string') {
    return `Waiting for dependencies before ${output.command}`;
  }

  if (
    state === 'output-available' &&
    output.changed === false &&
    ['project_write_file', 'project_replace_lines', 'project_patch_file'].includes(toolName)
  ) {
    return `Unchanged ${shortPath || 'project file'}`;
  }

  switch (toolName) {
    case 'agent_plan':
      return 'Plan and completion criteria recorded';
    case 'agent_complete':
      return output.blocked === true
        ? 'Task blocked'
        : output.completed === true
          ? 'Completion criteria checked'
          : 'Checking completion criteria';
    case 'project_read_file':
      return `Read ${shortPath || 'project file'}`;
    case 'project_list_paths':
      return 'Listed project files';
    case 'project_search_content':
      return 'Searched project files';
    case 'project_find_related_files':
      return `Found related files${shortPath ? ` for ${shortPath}` : ''}`;
    case 'project_write_file':
      return `${output.created === true ? 'Created' : output.created === false ? 'Edited' : state === 'output-available' ? 'Wrote' : 'Writing'} ${shortPath || 'project file'}`;
    case 'project_patch_file':
    case 'project_replace_lines':
      return `${state === 'output-available' ? 'Edited' : 'Editing'} ${shortPath || 'project file'}`;
    case 'project_create_directory':
      return `${state === 'output-available' ? 'Created' : 'Creating'} ${shortPath || 'project directory'}`;
    case 'project_delete_path':
      return `${state === 'output-available' ? 'Deleted' : 'Deleting'} ${shortPath || 'project path'}`;
    case 'project_run_command':
      return `${state === 'process-running' ? 'Started' : state === 'output-available' ? 'Finished' : 'Running'} ${typeof input.command === 'string' ? input.command : 'project command'}`;
    case 'project_get_process_output':
      return state === 'process-running'
        ? 'Command is still running'
        : state === 'output-available'
          ? 'Command finished'
          : 'Checking command output';
    case 'project_stop_process':
      return 'Stopping command';
    case 'web_search':
      return 'Searching the web';
    case 'web_fetch':
      return 'Opening a web page';
    case 'web_image_search':
      return 'Searching for images';
    default:
      return `Using ${toolName}`;
  }
}

export function getToolDisplayError(part: unknown): string | undefined {
  if (getToolDisplayState(part) !== 'output-error') {
    return undefined;
  }

  const output = getToolOutput(part);

  if (output && typeof output === 'object') {
    if ('reason' in output && typeof output.reason === 'string') {
      return output.reason;
    }

    if ('error' in output && typeof output.error === 'string') {
      return output.error;
    }

    if ('exitCode' in output && typeof output.exitCode === 'number') {
      return `Command exited with code ${output.exitCode}.`;
    }
  }

  if (part && typeof part === 'object' && 'errorText' in part && typeof part.errorText === 'string') {
    return part.errorText;
  }

  return typeof output === 'string' ? output : 'Tool execution failed.';
}

export type AgentActivityState = 'thinking' | 'approval-needed' | 'tool-pending' | 'process-running' | 'done' | 'error';

export interface AgentActivity {
  id: string;
  toolName: string;
  source: 'agent' | 'tool';
  label: string;
  state: AgentActivityState;
  stillRunning: boolean;
}

function activityStateFor(toolName: string, rawState: string | undefined): AgentActivityState {
  if (rawState === 'output-error' || rawState === 'output-denied') {
    return 'error';
  }

  if (rawState === 'process-running') {
    return 'process-running';
  }

  if (rawState === 'approval-requested') {
    return 'approval-needed';
  }

  if (toolName === APEX_QUESTION_TOOL && (rawState === 'input-available' || rawState === 'input-streaming')) {
    return 'approval-needed';
  }

  if (rawState === 'input-streaming' || rawState === 'input-available' || rawState === 'approval-responded') {
    return 'tool-pending';
  }

  return 'done';
}

/** Derives the composer monitor from existing message parts; it never executes anything. */
export function getAgentActivities({
  messages,
  isStreaming,
  limit = 8,
}: {
  messages: UIMessage[];
  isStreaming: boolean;
  limit?: number;
}): AgentActivity[] {
  const currentTurnStart = messages.findLastIndex((message) => message.role === 'user');
  const byId = new Map<string, AgentActivity>();

  for (let messageIndex = currentTurnStart + 1; messageIndex < messages.length; messageIndex += 1) {
    const parts = getMessageParts(messages[messageIndex] as any) ?? [];

    for (const part of parts) {
      const toolName = getToolName(part);

      if (!toolName) {
        continue;
      }

      const state = getToolDisplayState(part);
      const activityState = activityStateFor(toolName, state);

      const label =
        activityState === 'approval-needed' && toolName === APEX_QUESTION_TOOL
          ? 'Waiting for your answers'
          : getToolActivityLabel(toolName, getToolInput(part), getToolOutput(part), state);

      const id = getToolCallId(part) ?? `activity-${messageIndex}-${byId.size}`;

      byId.set(id, {
        id,
        toolName,
        source: toolName.startsWith('agent_') ? 'agent' : 'tool',
        label,
        state: activityState,
        stillRunning: activityState === 'tool-pending' || activityState === 'process-running',
      });
    }
  }

  const activities = [...byId.values()].reverse().slice(0, Math.max(0, Math.min(limit, 20)));

  if (isModelThinking(messages as any, isStreaming) && !activities.some((activity) => activity.stillRunning)) {
    activities.unshift({
      id: 'apex-thinking',
      toolName: 'agent_thinking',
      source: 'agent',
      label: 'Apex is planning the next step',
      state: 'thinking',
      stillRunning: true,
    });
  }

  return activities;
}
