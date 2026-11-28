import { InvalidToolInputError, NoSuchToolError, type ToolCallRepairFunction, type ToolSet } from 'ai';
import { agentCompleteSchema, agentPlanSchema } from './agent-loop';
import { restoreEscapedLineBreaks } from '~/lib/common/sourceText';
import { projectToolDefinitions } from '~/lib/runtime/projectMcp.shared';

const patchInputSchema = projectToolDefinitions.project_patch_file.inputSchema;
const writeInputSchema = projectToolDefinitions.project_write_file.inputSchema;
const replaceLinesInputSchema = projectToolDefinitions.project_replace_lines.inputSchema;

type JsonRecord = Record<string, unknown>;
type NormalizedToolCall = { toolName: string; input: JsonRecord };

const TOOL_ALIASES: Record<string, string> = {
  agentPlan: 'agent_plan',
  agent_plan: 'agent_plan',
  plan: 'agent_plan',
  agentComplete: 'agent_complete',
  agent_complete: 'agent_complete',
  complete: 'agent_complete',
  boltArtifact: 'project_write_file',
  boltAction: 'project_write_file',
  bolt_file: 'project_write_file',
  create_file: 'project_write_file',
  createFile: 'project_write_file',
  write_file: 'project_write_file',
  writeFile: 'project_write_file',
  replace_file: 'project_write_file',
  replaceFile: 'project_write_file',
  file: 'project_write_file',
  read: 'project_read_file',
  read_file: 'project_read_file',
  readFile: 'project_read_file',
  glob: 'project_list_paths',
  list_files: 'project_list_paths',
  listFiles: 'project_list_paths',
  ls: 'project_list_paths',
  search_content: 'project_search_content',
  searchContent: 'project_search_content',
  grep: 'project_search_content',
  run_command: 'project_run_command',
  runCommand: 'project_run_command',
  shell: 'project_run_command',
  create_directory: 'project_create_directory',
  createDirectory: 'project_create_directory',
  make_directory: 'project_create_directory',
  makeDirectory: 'project_create_directory',
  create_folder: 'project_create_directory',
  createFolder: 'project_create_directory',
  mkdir: 'project_create_directory',
  delete_directory: 'project_delete_path',
  deleteDirectory: 'project_delete_path',
  delete_folder: 'project_delete_path',
  deleteFolder: 'project_delete_path',
  remove_directory: 'project_delete_path',
  remove_folder: 'project_delete_path',
  rmdir: 'project_delete_path',
  websearch: 'web_search',
  web_search: 'web_search',
  webSearch: 'web_search',
  search_web: 'web_search',
  webfetch: 'web_fetch',
  web_fetch: 'web_fetch',
  webFetch: 'web_fetch',
  fetch_url: 'web_fetch',
  image_search: 'web_image_search',
  web_image_search: 'web_image_search',
  webImageSearch: 'web_image_search',
};

function parseInput(value: unknown): JsonRecord | undefined {
  if (typeof value === 'string') {
    try {
      const parsed = JSON.parse(value);
      return toRecord(parsed);
    } catch {
      return undefined;
    }
  }

  return toRecord(value);
}

function toRecord(value: unknown): JsonRecord | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return undefined;
  }

  return value as JsonRecord;
}

function firstString(args: JsonRecord, keys: string[]): string | undefined {
  for (const key of keys) {
    const value = args[key];

    if (typeof value === 'string' && value.length > 0) {
      return value;
    }
  }

  return undefined;
}

function firstValue(args: JsonRecord, keys: string[]): unknown {
  for (const key of keys) {
    if (args[key] !== undefined) {
      return args[key];
    }
  }

  return undefined;
}

function normalizeLineRange(range: unknown): unknown {
  if (typeof range === 'string') {
    const json = parseInput(range);

    if (json !== undefined) {
      range = json;
    } else {
      const pair = /^\s*\{\s*(start|end)\s*:\s*(\d+)\s*,\s*(start|end)\s*:\s*(\d+)\s*\}\s*$/.exec(range);

      if (pair && pair[1] !== pair[3]) {
        return { [pair[1]]: Number(pair[2]), [pair[3]]: Number(pair[4]) };
      }
    }
  }

  return Array.isArray(range) && range.length === 2 ? { start: range[0], end: range[1] } : range;
}

function normalizeBoolean(value: unknown): boolean | undefined {
  if (typeof value === 'boolean') {
    return value;
  }

  if (typeof value === 'number') {
    return value !== 0;
  }

  if (typeof value === 'string') {
    const normalized = value.trim().toLowerCase();

    if (['true', 'yes', '1'].includes(normalized)) {
      return true;
    }

    if (['false', 'no', '0'].includes(normalized)) {
      return false;
    }
  }

  return undefined;
}

function cleanListLine(value: unknown): string | undefined {
  if (typeof value !== 'string') {
    return undefined;
  }

  const cleaned = value.replace(/^\s*(?:[-*•]|\d+[.)])\s*/, '').trim();

  return cleaned.length > 0 ? cleaned : undefined;
}

function normalizeStringList(value: unknown, maxItems: number): string[] {
  const entries: unknown[] = Array.isArray(value)
    ? value.flatMap((item) => (Array.isArray(item) ? item : [item]))
    : typeof value === 'string'
      ? value.split(/\r?\n|;|\u2022/)
      : value && typeof value === 'object'
        ? Object.values(value)
        : [];

  return entries
    .map(cleanListLine)
    .filter((line): line is string => line !== undefined)
    .slice(0, maxItems)
    .map((line) => line.slice(0, 250));
}

function normalizeCriteria(value: unknown, goal: string): JsonRecord[] | undefined {
  if (value === undefined) {
    return [{ id: 'implementation', description: `The requested change is implemented: ${goal}`.slice(0, 400) }];
  }

  const entries: unknown[] = Array.isArray(value)
    ? value.flat()
    : typeof value === 'string'
      ? value.split(/\r?\n|\u2022/)
      : value && typeof value === 'object'
        ? Object.entries(value).map(([id, description]) => ({ id, description }))
        : [];

  const criteria = entries.slice(0, 8).map((entry, index) => {
    const record = toRecord(entry);

    if (!record) {
      return { id: `criterion-${index + 1}`, description: cleanListLine(entry) ?? '' };
    }

    const rawId = firstString(record, ['id', 'key', 'name']);

    const description =
      firstString(record, ['description', 'text', 'criterion', 'check', 'expectation', 'title']) ?? '';

    return {
      id: (rawId ?? `criterion-${index + 1}`).trim().slice(0, 40),
      description: description.trim().slice(0, 400),
    };
  });

  const usedIds = new Set<string>();

  return criteria.map((criterion, index) => {
    let id = criterion.id;

    if (!id || usedIds.has(id)) {
      id = `criterion-${index + 1}`;

      for (let suffix = 2; usedIds.has(id); suffix++) {
        id = `criterion-${index + 1}-${suffix}`;
      }
    }

    usedIds.add(id);

    return { id: id.slice(0, 40), description: criterion.description };
  });
}

function getLastUserText(messages: unknown): string | undefined {
  if (!Array.isArray(messages)) {
    return undefined;
  }

  for (let index = messages.length - 1; index >= 0; index--) {
    const message = messages[index] as { role?: unknown; content?: unknown } | undefined;

    if (message?.role !== 'user') {
      continue;
    }

    if (typeof message.content === 'string') {
      return message.content.trim();
    }

    if (Array.isArray(message.content)) {
      const text = message.content
        .map((part) => (toRecord(part)?.type === 'text' ? firstString(toRecord(part)!, ['text']) : undefined))
        .filter(Boolean)
        .join(' ')
        .trim();

      if (text) {
        return text;
      }
    }
  }

  return undefined;
}

function normalizeAgentPlan(args: JsonRecord, messages?: unknown): JsonRecord | undefined {
  const goal =
    firstString(args, ['goal', 'objective', 'title', 'task', 'description'])?.trim().slice(0, 500) ??
    getLastUserText(messages)?.slice(0, 500) ??
    'Implement the requested change.';

  const steps = normalizeStringList(firstValue(args, ['steps', 'plan', 'actions', 'tasks']), 6);

  const criteria = normalizeCriteria(
    firstValue(args, ['criteria', 'acceptanceCriteria', 'successCriteria', 'checks']),
    goal,
  );

  const requiresPreview = normalizeBoolean(firstValue(args, ['requiresPreview', 'preview', 'needsPreview'])) ?? true;

  const parsed = agentPlanSchema.safeParse({
    goal,
    steps: steps.length > 0 ? steps : ['Inspect the project', 'Implement the request', 'Run the relevant checks'],
    criteria,
    requiresPreview,
  });

  return parsed.success ? (parsed.data as JsonRecord) : undefined;
}

function normalizeAgentComplete(args: JsonRecord): JsonRecord | undefined {
  const status = firstString(args, ['outcome', 'status', 'result'])?.toLowerCase() ?? '';
  const outcome = status.includes('block') || status.includes('fail') ? 'blocked' : 'complete';

  const summary =
    firstString(args, ['summary', 'message', 'reason', 'description', 'text'])?.slice(0, 1000) ?? 'Task finished.';

  const rawCriteria = firstValue(args, ['criteria', 'results', 'checks']);

  const criteria = Array.isArray(rawCriteria)
    ? rawCriteria.slice(0, 8).map((entry, index) => {
        const record = toRecord(entry);

        if (!record) {
          return { id: `criterion-${index + 1}` };
        }

        return {
          id: firstString(record, ['id', 'key', 'name'])?.slice(0, 40) ?? `criterion-${index + 1}`,
          ...(Array.isArray(record.evidence)
            ? { evidence: record.evidence.filter((item) => typeof item === 'string').slice(0, 20) }
            : {}),
        };
      })
    : [];

  const parsed = agentCompleteSchema.safeParse({ outcome, summary, criteria });

  return parsed.success ? (parsed.data as JsonRecord) : undefined;
}

function normalizePatch(args: JsonRecord): JsonRecord | undefined {
  const { replacementReason, ...patchArgs } = args;
  const range = normalizeLineRange(patchArgs.lineRange);
  const newText = typeof patchArgs.newText === 'string' ? restoreEscapedLineBreaks(patchArgs.newText) : undefined;
  const changedNewText = newText !== undefined && newText !== patchArgs.newText;

  if (changedNewText) {
    patchArgs.newText = newText;
  }

  if (replacementReason !== undefined && typeof replacementReason !== 'string') {
    return undefined;
  }

  if (range === patchArgs.lineRange && replacementReason === undefined && !changedNewText) {
    return undefined;
  }

  if (range !== patchArgs.lineRange) {
    patchArgs.lineRange = range;
  }

  const parsed = patchInputSchema.safeParse(patchArgs);

  return parsed.success ? (parsed.data as JsonRecord) : undefined;
}

function normalizeWrite(args: JsonRecord): JsonRecord | undefined {
  const path = firstString(args, ['path', 'filePath', 'filename', 'file', 'name'])?.trim();
  const rawContent = firstString(args, ['content', 'code', 'source', 'text', 'newText', 'value']);
  const content = rawContent !== undefined ? (restoreEscapedLineBreaks(rawContent) ?? rawContent) : undefined;
  const replacementReason = firstString(args, ['replacementReason']);

  if (!path || content === undefined) {
    return undefined;
  }

  const parsed = writeInputSchema.safeParse({
    path,
    content,
    ...(replacementReason !== undefined ? { replacementReason } : {}),
  });

  return parsed.success ? (parsed.data as JsonRecord) : undefined;
}

function normalizeReplaceLines(args: JsonRecord): JsonRecord | undefined {
  const rawText = firstString(args, ['newText', 'content', 'code', 'source', 'text']);
  const newText = rawText !== undefined ? (restoreEscapedLineBreaks(rawText) ?? rawText) : undefined;

  const parsed = replaceLinesInputSchema.safeParse({
    path: firstString(args, ['path', 'filePath', 'filename', 'file'])?.trim(),
    startLine: firstValue(args, ['startLine', 'start']),
    endLine: firstValue(args, ['endLine', 'end']),
    expectedRevision: firstString(args, ['expectedRevision', 'revision']),
    newText,
  });

  return parsed.success ? (parsed.data as JsonRecord) : undefined;
}

function validateWithDefinition(toolName: string, args: JsonRecord): JsonRecord | undefined {
  const definition = projectToolDefinitions[toolName as keyof typeof projectToolDefinitions];

  if (!definition) {
    return args;
  }

  /*
   * Small models often add a human-readable `description` to strict project
   * inputs. Keep only declared fields so the real command or path is preserved
   * without turning an extra field into a user-visible invalid-argument error.
   */
  const shape = (definition.inputSchema as { shape?: Record<string, unknown> }).shape;

  const candidate = shape
    ? Object.fromEntries(
        Object.keys(shape)
          .filter((key) => args[key] !== undefined)
          .map((key) => [key, args[key]]),
      )
    : args;

  const parsed = definition.inputSchema.safeParse(candidate);

  return parsed.success ? (parsed.data as JsonRecord) : undefined;
}

/** Decode only the XML entities that can appear in a model's serialized tool input. */
export function decodeXmlEntities(value: string): string {
  return value
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&');
}

function firstXmlFileAction(text: string): { path: string; content: string } | undefined {
  for (const match of text.matchAll(/<(?:boltAction|file)\b([^>]*)>([\s\S]*?)<\/(?:boltAction|file)>/gi)) {
    const type = /\btype\s*=\s*["']([^"']+)["']/i.exec(match[1])?.[1];

    if (type && type.toLowerCase() !== 'file') {
      continue;
    }

    const path = /\b(?:filePath|path|name)\s*=\s*["']([^"']+)["']/i.exec(match[1])?.[1];

    if (path) {
      return { path: decodeXmlEntities(path), content: decodeXmlEntities(match[2]) };
    }
  }

  return undefined;
}

function isPathLikeToolName(name: string): boolean {
  return /^(?:[./]?[\w.-]+\/)*[\w.-]+\.[a-z0-9]+$/i.test(name) && !name.includes(' ');
}

function normalizeKnownToolInput(toolName: string, args: JsonRecord, messages?: unknown): JsonRecord | undefined {
  if (toolName === 'agent_plan') {
    return normalizeAgentPlan(args, messages);
  }

  if (toolName === 'agent_complete') {
    return normalizeAgentComplete(args);
  }

  if (toolName === 'project_patch_file') {
    return normalizePatch(args);
  }

  if (toolName === 'project_write_file') {
    return normalizeWrite(args);
  }

  if (toolName === 'project_replace_lines') {
    return normalizeReplaceLines(args);
  }

  return validateWithDefinition(toolName, args);
}

/**
 * Map a model's tool call onto a supplied tool without widening capabilities.
 * Legacy XML writes and filename-style calls are accepted only when their target
 * tool is present in the current step.
 */
export function normalizeBuildToolCall({
  toolName,
  input,
  availableToolNames,
  messages,
}: {
  toolName: string;
  input: unknown;
  availableToolNames: Iterable<string>;
  messages?: unknown;
}): NormalizedToolCall | undefined {
  const available = new Set(availableToolNames);
  const rawText = typeof input === 'string' ? input : undefined;
  const args = parseInput(input);
  const pathLike = isPathLikeToolName(toolName);
  const xmlFile = firstXmlFileAction(firstString(args ?? {}, ['content', 'artifact', 'xml']) ?? rawText ?? '');
  const record: JsonRecord = args ?? {};

  const path =
    firstString(record, ['path', 'filePath', 'filename', 'file', 'name'])?.trim() ?? (pathLike ? toolName : undefined);

  const rawContent = rawText !== undefined && args === undefined && pathLike ? rawText : undefined;

  const content =
    xmlFile?.content ??
    firstString(record, [
      'content',
      'code',
      'source',
      'text',
      'newText',
      'value',
      'fileContents',
      'file_content',
      'sourceCode',
    ]) ??
    rawContent;

  const replacementReason = firstString(record, ['replacementReason']);
  const alias = TOOL_ALIASES[toolName];

  const target =
    (available.has(toolName) ? toolName : undefined) ??
    (alias && available.has(alias) ? alias : undefined) ??
    (pathLike
      ? content !== undefined && available.has('project_write_file')
        ? 'project_write_file'
        : available.has('project_read_file')
          ? 'project_read_file'
          : undefined
      : undefined);

  if (!target || !available.has(target)) {
    return undefined;
  }

  let candidateArgs: JsonRecord;

  if (target === 'project_write_file') {
    candidateArgs = {
      path: path ?? xmlFile?.path ?? '',
      ...(content !== undefined ? { content } : {}),
      ...(replacementReason !== undefined ? { replacementReason } : {}),
    };
  } else if (target === 'project_read_file') {
    candidateArgs = { path: path ?? toolName };
  } else if (rawText && !args && target === 'project_run_command') {
    candidateArgs = { command: rawText };
  } else if (rawText && !args && target === 'project_search_content') {
    candidateArgs = { query: rawText };
  } else if (rawText && !args && target === 'project_list_paths') {
    candidateArgs = { path: rawText };
  } else if (target === 'project_delete_path') {
    /*
     * Small models frequently omit `recursive` when deleting a directory they
     * just created. A file delete is unaffected by the flag, so default it on
     * instead of surfacing a tool error that burns a generation step.
     */
    candidateArgs = { ...record, recursive: record.recursive ?? true };
  } else {
    candidateArgs = record;
  }

  const normalized = normalizeKnownToolInput(target, candidateArgs, messages);

  return normalized ? { toolName: target, input: normalized } : undefined;
}

/** Correct known formatting mistakes while preserving the model's intended plan or edit. */
export const repairBuildToolCall: ToolCallRepairFunction<ToolSet> = async ({ toolCall, error, tools, messages }) => {
  if (!NoSuchToolError.isInstance(error) && !InvalidToolInputError.isInstance(error)) {
    return null;
  }

  const repaired = normalizeBuildToolCall({
    toolName: toolCall.toolName,
    input: toolCall.input,
    availableToolNames: Object.keys(tools ?? {}),
    messages,
  });

  return repaired ? { ...toolCall, toolName: repaired.toolName, input: JSON.stringify(repaired.input) } : null;
};

/** Report schema requirements without including the raw call, values, or arbitrary field names. */
export function getProjectPatchInputHint(rawInput: string) {
  const input = parseInput(rawInput);

  if (!input || typeof input !== 'object' || Array.isArray(input) || Object.keys(input).length === 0) {
    return 'Send one valid JSON object with the patch arguments.';
  }

  const result = patchInputSchema.safeParse(input);

  if (result.success) {
    return 'Use the declared patch input schema.';
  }

  const hints = result.error.issues.map((issue) => {
    if (issue.code === 'unrecognized_keys') {
      return issue.path.length === 0 && issue.keys.length === 1 && issue.keys[0] === 'replacementReason'
        ? 'Remove replacementReason. It belongs to project_write_file.'
        : 'Remove fields outside the patch schema.';
    }

    switch (issue.path[0]) {
      case 'lineRange':
        return 'Use lineRange as an object with positive integer start and end fields.';
      case 'expectedRevision':
        return 'Copy expectedRevision from the latest numbered read.';
      case 'path':
        return 'Supply the file path as a non-empty string.';
      case 'newText':
        return 'Supply newText as a string with the replacement code.';
      case 'oldText':
        return 'Supply a non-empty oldText string for an exact-match patch.';
      case 'expectedContent':
        return 'Omit expectedContent when patching a numbered range.';
      default:
        return 'Supply exactly one of lineRange or oldText. For numbered edits, use project_replace_lines with startLine and endLine from the read.';
    }
  });

  return [...new Set(hints)].join(' ');
}

export function getProjectWriteInputHint(rawInput: string) {
  const input = parseInput(rawInput);

  if (!input || typeof input !== 'object' || Array.isArray(input) || Object.keys(input).length === 0) {
    return 'Send one complete JSON object with path and content. If a long source response was cut off, split the implementation into smaller complete files.';
  }

  const result = writeInputSchema.safeParse(input);

  if (result.success) {
    return 'Use the declared file write input schema.';
  }

  const hints = result.error.issues.map((issue) => {
    switch (issue.path[0]) {
      case 'path':
        return 'Supply the file path as a non-empty string.';
      case 'content':
        return 'Supply the complete file contents as a string with real line breaks.';
      case 'overwrite':
        return 'Supply overwrite as a boolean or omit it.';
      case 'replacementReason':
        return 'Omit replacementReason or supply a string of at most 500 characters.';
      default:
        return 'Remove fields outside the file write schema.';
    }
  });

  return [...new Set(hints)].join(' ');
}

export function getProjectReplaceLinesInputHint(rawInput: string) {
  const input = parseInput(rawInput);

  if (!input || typeof input !== 'object' || Array.isArray(input) || Object.keys(input).length === 0) {
    return 'Send one complete JSON object with path, startLine, endLine, expectedRevision, and newText. For a full-file replacement, use project_write_file with complete source.';
  }

  const result = replaceLinesInputSchema.safeParse(input);

  if (result.success) {
    return 'Use the declared numbered edit input schema.';
  }

  const hints = result.error.issues.map((issue) => {
    switch (issue.path[0]) {
      case 'path':
        return 'Supply the file path as a non-empty string.';
      case 'startLine':
      case 'endLine':
        return 'Supply startLine and endLine as positive JSON integers from the numbered read.';
      case 'expectedRevision':
        return 'Copy the entire revision from the latest numbered read into expectedRevision.';
      case 'newText':
        return 'Supply newText as a string with the complete replacement lines.';
      default:
        return 'Remove fields outside the numbered edit schema.';
    }
  });

  return [...new Set(hints)].join(' ');
}
