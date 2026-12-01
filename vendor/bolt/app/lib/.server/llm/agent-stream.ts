import {
  generateId,
  ToolChoiceViolationError,
  wrapLanguageModel,
  type LanguageModel,
  type StreamTextOnErrorRetryCallback,
} from 'ai';
import { decodeXmlEntities, normalizeBuildToolCall } from './project-tool-input';
import { restoreEscapedLineBreaks } from '~/lib/common/sourceText';

const DEFAULT_ATTEMPT_LIMITS = { firstMs: 120_000, idleMs: 120_000, attemptMs: 300_000 };
const MAX_RECOVERY_ATTEMPTS = 2;
const MAX_RECOVERED_CALLS = 8;

/** Recover complete JSON calls to available tools or retry once. Effects still use normal validation and approvals. */
export function withAgentToolCallRecovery(
  model: LanguageModel,
  onRetry: () => void,
  missingToolCallFallback?: (choice: ToolChoice) => RecoveredCall | undefined,
) {
  if (typeof model === 'string') {
    return model;
  }

  const normalized = wrapLanguageModel({ model, middleware: [] });

  return {
    ...normalized,

    /*
     * APEX LOCAL PATCH: AI SDK v7 keeps `provider` non-enumerable, so object
     * spread drops it and streamText crashes on resolvedModel.provider.split().
     */
    provider: normalized.provider,
    doStream: async (params: Parameters<typeof normalized.doStream>[0]) => {
      const choice = params.toolChoice;
      const choiceType = typeof choice === 'string' ? choice : (choice?.type ?? 'auto');
      const strict = choiceType === 'required' || choiceType === 'tool';

      /* `none` disables tools; recovering a printed call would widen capability. */
      if (choiceType === 'none') {
        return normalized.doStream(params);
      }

      const toolName = choice && typeof choice === 'object' && choice.type === 'tool' ? choice.toolName : undefined;

      const recoveryChoice: ToolChoice =
        strict && choiceType === 'tool' && toolName ? { type: 'tool', toolName } : { type: 'required' };

      const cancellation = new AbortController();

      const abortSignal = params.abortSignal
        ? AbortSignal.any([params.abortSignal, cancellation.signal])
        : cancellation.signal;

      const initial = await normalized.doStream({ ...params, abortSignal });
      type Part = Awaited<ReturnType<typeof normalized.doStream>>['stream'] extends ReadableStream<infer T> ? T : never;

      let reader: ReadableStreamDefaultReader<Part> | undefined;
      let cancelled = false;

      return {
        ...initial,
        stream: new ReadableStream<Part>({
          async start(controller) {
            let previousAttemptTruncated = false;

            try {
              for (let attempt = 0; attempt < (strict ? MAX_RECOVERY_ATTEMPTS : 1) && !cancelled; attempt++) {
                const requiredTool =
                  recoveryChoice.type === 'tool' ? `Call ${recoveryChoice.toolName}.` : 'Call an available tool.';

                const retryGuidance = previousAttemptTruncated
                  ? 'Your previous response reached the output limit before completing a tool call. Make one call with concise arguments and omit any preamble. For a large edit, write one small complete file per call and finish the rest in later calls. Use real line breaks and semicolons; never collapse source onto one line. Aim for about 10 lines of code in this call.'
                  : 'Your previous response did not call a required tool.';

                const correction = `${retryGuidance} ${requiredTool} Use the native tools interface and follow its input schema exactly. If native tool calling is unavailable, return only one complete JSON object of the form {"name":"<tool name>","parameters":{...}} or one <tool_call>...</tool_call> block with no surrounding explanation. Apex can validate and recover that call.`;

                const retryPrompt =
                  params.prompt[0]?.role === 'system'
                    ? [
                        { ...params.prompt[0], content: `${params.prompt[0].content}\n\n${correction}` },
                        ...params.prompt.slice(1),
                      ]
                    : [{ role: 'system' as const, content: correction }, ...params.prompt];

                const result: typeof initial =
                  attempt === 0 ? initial : await normalized.doStream({ ...params, prompt: retryPrompt, abortSignal });

                if (cancelled) {
                  await result.stream.cancel();
                  return;
                }

                reader = result.stream.getReader();

                const buffered: Part[] = [];

                let satisfied = false;
                let failed = false;
                let finished = false;

                while (!cancelled) {
                  const { done, value } = await reader.read();

                  if (done) {
                    break;
                  }

                  if (
                    value.type === 'tool-call' &&
                    (!strict || recoveryChoice.type === 'required' || value.toolName === recoveryChoice.toolName)
                  ) {
                    satisfied = true;
                  }

                  if (satisfied) {
                    for (const part of buffered.splice(0)) {
                      controller.enqueue(part);
                    }

                    /* Never run a web search/fetch for localhost or completion checks. */
                    if (value.type === 'tool-call') {
                      let parsedInput: unknown = value.input;

                      if (typeof value.input === 'string') {
                        try {
                          parsedInput = JSON.parse(value.input);
                        } catch {
                          parsedInput = value.input;
                        }
                      }

                      if (isLocalhostWebSearch(value.toolName, parsedInput)) {
                        continue;
                      }
                    }

                    controller.enqueue(value);
                  } else {
                    buffered.push(value);
                  }

                  failed ||= value.type === 'error';

                  if (value.type === 'finish') {
                    previousAttemptTruncated = value.finishReason.unified === 'length';
                    finished = true;
                    void reader.cancel().catch(() => undefined);
                    break;
                  }
                }

                reader.releaseLock();
                reader = undefined;

                if (cancelled) {
                  return;
                }

                if (finished && !satisfied && !failed) {
                  const text = buffered
                    .filter((part) => part.type === 'text-delta')
                    .map((part) => part.delta)
                    .join('');

                  const calls = recoverToolCallsFromText(text, params.tools, recoveryChoice);
                  const finish = buffered.find((part) => part.type === 'finish');

                  if (calls.length && finish?.type === 'finish') {
                    for (const part of buffered.filter(
                      (part) => !part.type.startsWith('text-') && part.type !== 'finish',
                    )) {
                      controller.enqueue(part);
                    }

                    for (const call of calls) {
                      controller.enqueue({
                        type: 'tool-call',
                        toolCallId: generateId(),
                        toolName: call.name,
                        input: JSON.stringify(call.input),
                        providerMetadata: { bolt: { recoveredFromText: true } },
                      });
                    }
                    controller.enqueue({
                      ...finish,
                      finishReason: { unified: 'tool-calls', raw: 'recovered-tool-calls' },
                    });
                    controller.close();

                    return;
                  }
                }

                if (strict && attempt === 0 && finished && !satisfied && !failed) {
                  onRetry();
                  continue;
                }

                const available = (params.tools ?? [])
                  .filter((tool) => tool.type === 'function')
                  .map((tool) => tool.name);

                const emitFallback = (fallback: RecoveredCall, source: string) => {
                  if (!available.includes(fallback.name)) {
                    return false;
                  }

                  if (recoveryChoice.type === 'tool' && fallback.name !== recoveryChoice.toolName) {
                    return false;
                  }

                  for (const part of buffered.filter(
                    (part) => !part.type.startsWith('text-') && part.type !== 'finish',
                  )) {
                    controller.enqueue(part);
                  }

                  controller.enqueue({
                    type: 'tool-call',
                    toolCallId: generateId(),
                    toolName: fallback.name,
                    input: JSON.stringify(fallback.input),
                    providerMetadata: { bolt: { [source]: true } },
                  });

                  const finish = buffered.find((part) => part.type === 'finish');

                  if (finish?.type === 'finish') {
                    controller.enqueue({
                      ...finish,
                      finishReason: { unified: 'tool-calls', raw: source },
                    });
                  }

                  controller.close();

                  return true;
                };

                /*
                 * A small model may write a final summary while a preview process
                 * is still unverified. Rather than surfacing a tool-choice error,
                 * complete the missing verification with the real process ID.
                 */
                if (strict && finished && !satisfied && !failed && missingToolCallFallback) {
                  const fallback = missingToolCallFallback(recoveryChoice);

                  if (fallback && emitFallback(fallback, 'recoveredFromFallback')) {
                    return;
                  }
                }

                /*
                 * A small model may keep answering in prose even after the retry
                 * prompt. Satisfy a required tool step with a read-only inspection
                 * call (or a minimal plan) so the build loop can continue instead
                 * of failing on a tool-choice violation.
                 */
                if (strict && finished && !satisfied && !failed) {
                  const text = buffered
                    .filter((part) => part.type === 'text-delta')
                    .map((part) => part.delta)
                    .join('');

                  /* A malformed printed call must stay an error, not become a synthetic action. */
                  const looksLikeToolCallAttempt = /[\[{<]/.test(text);

                  if (!looksLikeToolCallAttempt) {
                    const safeFallbacks: RecoveredCall[] = [{ name: 'project_list_paths', input: {} }];

                    const plan = buildAgentPlanFallback(params.prompt);

                    if (plan) {
                      safeFallbacks.push({ name: 'agent_plan', input: plan });
                    }

                    for (const fallback of safeFallbacks) {
                      if (emitFallback(fallback, 'recoveredFromMissingToolCall')) {
                        return;
                      }
                    }
                  }
                }

                for (const part of buffered) {
                  controller.enqueue(part);
                }
                controller.close();

                return;
              }
            } catch (error) {
              void reader?.cancel(error).catch(() => undefined);

              if (!cancelled) {
                controller.enqueue({ type: 'error', error });
                controller.close();
              }
            }
          },
          async cancel(reason) {
            cancelled = true;
            cancellation.abort(reason);
            await reader?.cancel(reason);
          },
        }),
      };
    },
  };
}

type RecoveredCall = { name: string; input: Record<string, unknown> };
type ModelTools = Parameters<Exclude<LanguageModel, string>['doStream']>[0]['tools'];
type ToolChoice = { type: 'required' } | { type: 'tool'; toolName: string };

/** Minimal valid agent_plan input derived from the latest user request. */
function buildAgentPlanFallback(prompt: unknown): Record<string, unknown> | undefined {
  if (!Array.isArray(prompt)) {
    return undefined;
  }

  let request = '';

  for (const message of prompt) {
    if (!message || typeof message !== 'object' || (message as { role?: unknown }).role !== 'user') {
      continue;
    }

    const content = (message as { content?: unknown }).content;

    if (typeof content === 'string') {
      request = content;
    } else if (Array.isArray(content)) {
      request = content
        .map((part) => {
          if (typeof part === 'string') {
            return part;
          }

          if (part && typeof part === 'object' && 'text' in part) {
            return String((part as { text?: unknown }).text ?? '');
          }

          return '';
        })
        .join('\n');
    }
  }

  return {
    goal: request.slice(0, 500) || 'Inspect the project and complete the requested change.',
    steps: [
      'Inspect the current project files.',
      'Implement the requested change.',
      'Run the relevant checks and verify the result.',
    ],
    criteria: [
      { id: 'implemented', description: 'The requested change is present in the project.' },
      { id: 'verified', description: 'Relevant checks pass and the result is verified.' },
    ],
    requiresPreview: true,
  };
}

const RECOVERABLE_ARGUMENT_KEYS = new Set([
  'path',
  'filePath',
  'filename',
  'file',
  'content',
  'code',
  'source',
  'text',
  'newText',
  'value',
  'fileContents',
  'file_content',
  'sourceCode',
  'goal',
  'steps',
  'criteria',
  'requiresPreview',
  'outcome',
  'summary',
  'evidence',
  'id',
  'description',
  'command',
  'query',
  'pattern',
  'replacement',
  'replacementReason',
  'startLine',
  'endLine',
  'patch',
]);

/** Text that merely illustrates a call must never be executed as one. */
function hasExampleCue(text: string): boolean {
  const firstCall = text.search(/[[{<]/);
  const prefix = (firstCall >= 0 ? text.slice(0, firstCall) : text).trim();

  return /^(?:example|examples|for example|e\.g\.|sample|illustration|demo only|just a demo)\b/i.test(prefix);
}

const ARGUMENT_REQUIRED_TOOLS = new Set([
  'project_read_file',
  'project_write_file',
  'project_patch_file',
  'project_replace_lines',
  'project_delete_file',
  'project_list_paths',
  'project_search_content',
  'project_run_command',
]);

/** Require an explicit argument so repair cannot invent a path from the tool name. */
function hasMeaningfulInput(
  toolName: string,
  input: Record<string, unknown>,
  schema: Record<string, unknown> | undefined,
): boolean {
  const keys = Object.keys(input);

  if (keys.length === 0) {
    const required = Array.isArray(schema?.required) ? schema.required : [];
    return required.length === 0 && !ARGUMENT_REQUIRED_TOOLS.has(toolName);
  }

  const properties = toRecord(schema?.properties);

  if (properties && Object.keys(properties).length > 0) {
    return keys.some((key) => key in properties || RECOVERABLE_ARGUMENT_KEYS.has(key));
  }

  return keys.some((key) => RECOVERABLE_ARGUMENT_KEYS.has(key));
}

/**
 * Recover tool calls that a small OpenAI-compatible model printed as JSON or XML.
 * Only tools declared for the current step can be recovered, and each candidate is
 * normalized with the same repair rules used for native tool calls.
 */
/** Never recover a web search/fetch for localhost, ports, or completion checks. */
function isLocalhostWebSearch(toolName: string, input: unknown): boolean {
  if (toolName !== 'web_search' && toolName !== 'web_fetch') {
    return false;
  }

  const text = JSON.stringify(input ?? '').toLowerCase();

  return /localhost|127\.0\.0\.1|::1|0\.0\.0\.0|:5173|:5174|:54321|:54322|:54323|:3001|previewready|exit ?code|exited with/.test(
    text,
  );
}

export function recoverToolCallsFromText(text: string, tools: ModelTools, choice: ToolChoice): RecoveredCall[] {
  if (hasExampleCue(text)) {
    return [];
  }

  const available = (tools?.filter((tool) => tool.type === 'function').map((tool) => tool.name) ?? []).filter(
    (name): name is string => typeof name === 'string',
  );

  const schemas = new Map<string, Record<string, unknown> | undefined>();

  for (const tool of tools ?? []) {
    if (
      tool.type === 'function' &&
      typeof tool.name === 'string' &&
      tool.inputSchema &&
      typeof tool.inputSchema === 'object'
    ) {
      schemas.set(tool.name, tool.inputSchema as Record<string, unknown>);
    }
  }

  /* Completion is always honoured, even mid required-tool step. */
  const completionAlwaysAccepted = (calls: RecoveredCall[]) => calls.every((call) => call.name === 'agent_complete');

  const accepts = (calls: RecoveredCall[]) =>
    calls.length > 0 &&
    calls.length <= MAX_RECOVERED_CALLS &&
    (choice.type === 'required' ||
      calls.some((call) => call.name === choice.toolName) ||
      completionAlwaysAccepted(calls))
      ? calls
      : [];

  const normalize = (calls: RecoveredCall[]) => {
    const normalized: RecoveredCall[] = [];

    for (const call of calls) {
      if (!hasMeaningfulInput(call.name, call.input, schemas.get(call.name))) {
        continue;
      }

      const repaired = normalizeBuildToolCall({
        toolName: call.name,
        input: call.input,
        availableToolNames: available,
      });

      if (repaired && !isLocalhostWebSearch(repaired.toolName, repaired.input)) {
        normalized.push({ name: repaired.toolName, input: repaired.input });
      }
    }

    return normalized;
  };

  const seen = new Set<string>();

  const unique = normalize([...recoverJsonCalls(text), ...recoverXmlCalls(text)]).filter((call) => {
    const key = `${call.name}:${JSON.stringify(call.input)}`;

    if (seen.has(key)) {
      return false;
    }

    seen.add(key);

    return true;
  });

  return accepts(unique);
}

function jsonTextCandidates(text: string): string[] {
  const candidates = new Set<string>([text.trim()]);

  for (const match of text.matchAll(/```(?:json)?\s*([\s\S]*?)```/gi)) {
    candidates.add(match[1].trim());
  }

  for (const candidate of [...candidates]) {
    const start = candidate.search(/[[{]/);

    if (start < 0) {
      continue;
    }

    let depth = 0;
    let quote = false;
    let escaped = false;

    for (let index = start; index < candidate.length; index++) {
      const character = candidate[index];

      if (quote) {
        if (escaped) {
          escaped = false;
        } else if (character === '\\') {
          escaped = true;
        } else if (character === '"') {
          quote = false;
        }

        continue;
      }

      if (character === '"') {
        quote = true;
      } else if (character === '{' || character === '[') {
        depth++;
      } else if (character === '}' || character === ']') {
        depth--;

        if (depth === 0) {
          candidates.add(candidate.slice(start, index + 1));
          break;
        }
      }
    }
  }

  return [...candidates].filter(Boolean);
}

function candidateCallsFromJson(parsed: unknown, depth = 0): RecoveredCall[] {
  if (depth > 2 || !parsed || typeof parsed !== 'object') {
    return [];
  }

  if (Array.isArray(parsed)) {
    return parsed.flatMap((item) => candidateCallsFromJson(item, depth + 1));
  }

  const entry = parsed as Record<string, unknown>;
  const nested = entry.tool_calls ?? entry.toolCalls ?? entry.calls;

  if (Array.isArray(nested)) {
    return nested.flatMap((item) => candidateCallsFromJson(item, depth + 1));
  }

  const functionArgs = toRecord(entry.function);
  const name = entry.name ?? entry.tool ?? entry.toolName ?? functionArgs?.name;
  const rawInput = entry.parameters ?? entry.arguments ?? entry.input ?? functionArgs?.arguments;
  const input = typeof rawInput === 'string' ? parseJsonRecord(rawInput) : toRecord(rawInput);

  return typeof name === 'string' && input ? [{ name, input }] : [];
}

function recoverJsonCalls(text: string): RecoveredCall[] {
  const calls: RecoveredCall[] = [];

  for (const candidate of jsonTextCandidates(text)) {
    const parsed = parseAnyJson(candidate);

    if (parsed !== undefined) {
      calls.push(...candidateCallsFromJson(parsed));
    }
  }

  return calls;
}

function parseAnyJson(value: string): unknown {
  try {
    return JSON.parse(value);
  } catch {
    return undefined;
  }
}

function parseJsonRecord(value: string): Record<string, unknown> | undefined {
  const parsed = parseAnyJson(value);
  return toRecord(parsed);
}

function toRecord(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : undefined;
}

const STRUCTURED_XML_ARGUMENTS = new Set([
  'steps',
  'criteria',
  'evidence',
  'lineRange',
  'requiresPreview',
  'startLine',
  'endLine',
]);

function parseXmlArgumentValue(key: string, value: string): unknown {
  const decoded = decodeXmlEntities(value.trim());

  if (STRUCTURED_XML_ARGUMENTS.has(key)) {
    try {
      return JSON.parse(decoded);
    } catch {
      // Fall through: a plain scalar is still useful for the schema validator.
    }
  }

  return restoreEscapedLineBreaks(decoded) ?? decoded;
}

function functionTagInfo(attributes: string): string | undefined {
  return /^\s*=\s*["']?([^"'\s>]+)/.exec(attributes)?.[1] ?? /\bname\s*=\s*["']([^"']+)["']/.exec(attributes)?.[1];
}

function parseFunctionParameters(body: string): Record<string, unknown> {
  const input: Record<string, unknown> = {};

  for (const match of body.matchAll(/<parameter\b([^>]*)>([\s\S]*?)<\/parameter>/gi)) {
    const key = decodeXmlEntities(functionTagInfo(match[1]) ?? '').trim();

    if (key) {
      input[key] = parseXmlArgumentValue(key, match[2]);
    }
  }

  return input;
}

function recoverXmlCalls(text: string): RecoveredCall[] {
  const calls: RecoveredCall[] = [];

  for (const match of text.matchAll(
    /<(?:tool_call|toolCall|invoke)\b([^>]*)>([\s\S]*?)<\/(?:tool_call|toolCall|invoke)>/gi,
  )) {
    const attributes = match[1];
    const body = match[2];
    const nestedJson = candidateCallsFromJson(parseAnyJson(body.trim()));

    if (nestedJson.length > 0) {
      calls.push(...nestedJson);
      continue;
    }

    /*
     * Small models often print `<function=project_write_file>{...}</function>`
     * instead of a native call. The body is an argument object, not a tool call.
     */
    const functionTag = /<function\s*=\s*([^>\s]+)\s*>([\s\S]*?)<\/function\s*>/i.exec(body);

    if (functionTag) {
      const functionName = decodeXmlEntities(functionTag[1]).trim();
      const parsedBody = parseAnyJson(functionTag[2].trim());
      const nestedFunctionCalls = candidateCallsFromJson(parsedBody);

      if (nestedFunctionCalls.length > 0) {
        calls.push(...nestedFunctionCalls);
      } else {
        const args = toRecord(parsedBody);

        if (args) {
          calls.push({ name: functionName, input: args });
        } else {
          const input = parseFunctionParameters(body);

          if (Object.keys(input).length > 0) {
            calls.push({ name: functionName, input });
          }
        }
      }

      continue;
    }

    const attributeName = /\bname\s*=\s*["']([^"']+)["']/i.exec(attributes)?.[1];

    const leadingName =
      attributeName ??
      body
        .split(/<arg_key>|<parameter\b/i, 1)[0]
        .replace(/:$/, '')
        .trim();

    const input: Record<string, unknown> = {};

    for (const argument of body.matchAll(/<arg_key>([\s\S]*?)<\/arg_key>\s*<arg_value>([\s\S]*?)<\/arg_value>/gi)) {
      const key = decodeXmlEntities(argument[1]).trim();

      if (key) {
        input[key] = parseXmlArgumentValue(key, argument[2]);
      }
    }

    for (const parameter of body.matchAll(/<parameter\b([^>]*)>([\s\S]*?)<\/parameter>/gi)) {
      const key = decodeXmlEntities(functionTagInfo(parameter[1]) ?? '').trim();

      if (key) {
        input[key] = parseXmlArgumentValue(key, parameter[2]);
      }
    }

    /*
     * Some models print a bare <tool_call> with only <parameter=path> and
     * <parameter=content>. The argument shape identifies a full file write;
     * requiring both fields prevents this from inventing a call from prose.
     */
    const inferredName = leadingName
      ? decodeXmlEntities(leadingName).trim()
      : typeof input.path === 'string' && typeof input.content === 'string'
        ? 'project_write_file'
        : typeof input.path === 'string' &&
            (typeof input.newText === 'string' || typeof input.patch === 'string' || input.lineRange !== undefined)
          ? 'project_patch_file'
          : undefined;

    if (inferredName) {
      calls.push({ name: inferredName, input });
    }
  }

  for (const match of text.matchAll(/<boltAction\b([^>]*)>([\s\S]*?)<\/boltAction>/gi)) {
    const type = /\btype\s*=\s*["']([^"']+)["']/i.exec(match[1])?.[1];

    if (type && type.toLowerCase() !== 'file') {
      continue;
    }

    const path = /\b(?:filePath|path|name)\s*=\s*["']([^"']+)["']/i.exec(match[1])?.[1];

    if (path) {
      calls.push({
        name: 'project_write_file',
        input: { path: decodeXmlEntities(path), content: decodeXmlEntities(match[2]) },
      });
    }
  }

  /* Small OpenAI-compatible models sometimes emit a function/parameter shape. */
  for (const match of text.matchAll(/<function\b([^>]*)>([\s\S]*?)<\/function>/gi)) {
    const name = functionTagInfo(match[1]);
    const input = parseFunctionParameters(match[2]);

    if (name && Object.keys(input).length > 0) {
      calls.push({ name, input });
    }
  }

  return calls;
}

/** Each model attempt has its own deadline, so a timeout can be retried with a fresh signal. */
export function withAgentStreamDeadlines(model: LanguageModel, limits = DEFAULT_ATTEMPT_LIMITS) {
  if (typeof model === 'string') {
    return model;
  }

  const normalized = wrapLanguageModel({ model, middleware: [] });

  return {
    ...normalized,

    // APEX LOCAL PATCH: preserve the non-enumerable provider (see above).
    provider: normalized.provider,
    doStream: async (params: Parameters<typeof normalized.doStream>[0]) => {
      const attempt = new AbortController();
      const signal = params.abortSignal ? AbortSignal.any([params.abortSignal, attempt.signal]) : attempt.signal;
      const timeout = () => attempt.abort(new DOMException('Agent model response timed out.', 'TimeoutError'));

      let idleTimer = setTimeout(timeout, limits.firstMs);

      const attemptTimer = setTimeout(timeout, limits.attemptMs);

      const cleanup = () => {
        clearTimeout(idleTimer);
        clearTimeout(attemptTimer);
      };

      let abortHandler: () => void = () => undefined;

      const aborted = new Promise<never>((_, reject) => {
        abortHandler = () => reject(signal.reason);

        if (signal.aborted) {
          abortHandler();
        } else {
          signal.addEventListener('abort', abortHandler, { once: true });
        }
      });
      const release = () => {
        cleanup();
        signal.removeEventListener('abort', abortHandler);
      };

      try {
        const result = await Promise.race([normalized.doStream({ ...params, abortSignal: signal }), aborted]);
        const reader = result.stream.getReader();

        let finished = false;

        return {
          ...result,
          stream: new ReadableStream<
            Awaited<ReturnType<typeof normalized.doStream>>['stream'] extends ReadableStream<infer T> ? T : never
          >({
            async pull(controller) {
              if (finished) {
                return;
              }

              try {
                const { done, value } = await Promise.race([reader.read(), aborted]);

                if (done) {
                  finished = true;
                  release();
                  reader.releaseLock();
                  controller.close();

                  return;
                }

                // A completed attempt must not be replayed because its transport fails afterward.
                if (value.type === 'finish') {
                  finished = true;
                  release();
                  controller.enqueue(value);
                  controller.close();
                  void reader.cancel().catch(() => undefined);

                  return;
                }

                if (
                  ['text-delta', 'reasoning-delta', 'tool-input-start', 'tool-input-delta', 'tool-call'].includes(
                    value.type,
                  )
                ) {
                  clearTimeout(idleTimer);
                  idleTimer = setTimeout(timeout, limits.idleMs);
                }

                controller.enqueue(value);
              } catch (error) {
                finished = true;
                release();
                void reader.cancel(error).catch(() => undefined);
                controller.enqueue({ type: 'error', error });
                controller.close();
              }
            },
            async cancel(reason) {
              finished = true;
              attempt.abort(reason);
              release();
              await reader.cancel(reason);
            },
          }),
        };
      } catch (error) {
        release();
        return {
          stream: new ReadableStream({
            start(controller) {
              controller.enqueue({ type: 'error' as const, error });
              controller.close();
            },
          }),
        };
      }
    },
  };
}

/** The SDK buffers tool inputs until an attempt succeeds, preserving earlier steps on retry. */
export function createAgentStreamRecovery(onRetry: (reason: 'tool-call' | 'provider') => void) {
  let retried = false;
  let firstError: unknown;

  const onError: StreamTextOnErrorRetryCallback = ({ error }) => {
    firstError ??= error;

    if (retried || ToolChoiceViolationError.isInstance(error)) {
      return undefined;
    }

    const message = error instanceof Error ? error.message.toLowerCase() : '';
    const status = error && typeof error === 'object' && 'statusCode' in error ? error.statusCode : undefined;

    if (
      (error instanceof Error && error.name === 'AbortError') ||
      (typeof status === 'number' && status >= 400 && status < 500)
    ) {
      return undefined;
    }

    const retryable =
      (error instanceof Error && error.name === 'TimeoutError') ||
      /network|fetch failed|connection|timed?\s*out|timeout/.test(message) ||
      (typeof status === 'number' && status >= 500);

    if (!retryable) {
      return undefined;
    }

    retried = true;
    onRetry('provider');

    return { retry: true };
  };

  return {
    onError,
    getError: (error: unknown) => firstError ?? error,
    stepSucceeded: () => {
      firstError = undefined;
    },
  };
}
