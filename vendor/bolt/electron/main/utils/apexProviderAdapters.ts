/*
 * Provider adapters for the packaged Apex desktop app. The renderer speaks only
 * OpenAI-style /chat/completions. Most providers already do; Anthropic, Cohere,
 * and Amazon Bedrock are translated here so secrets never leave Electron main.
 *
 * This module has no Electron imports and is exercised by the node unit suite.
 */

import { createHash, createHmac, randomUUID } from 'node:crypto';
import { PROVIDER_DEFINITIONS, redactSecret, type ProviderId, type RawModel } from './apex-local-contract';

export const PROVIDER_CORS_HEADERS: Record<string, string> = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET, POST, DELETE, OPTIONS',
  'access-control-allow-headers': 'Content-Type, Authorization',
};

export interface ProviderCredential {
  provider: ProviderId;
  apiKey: string;
  baseUrl: string;
  credentialKind: 'apiKey' | 'aws';
  region?: string;
  accessKeyId?: string;
  sessionToken?: string;
}

export interface ChatToolCall {
  id: string;
  name: string;
  arguments: string;
}

class ProviderHttpError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = 'ProviderHttpError';
    this.status = status;
  }
}

interface ChatResult {
  id?: string;
  model: string;
  text: string;
  toolCalls?: ChatToolCall[];
  finishReason?: 'stop' | 'length' | 'tool_calls' | 'content_filter';
  usage?: {
    promptTokens?: number;
    completionTokens?: number;
    totalTokens?: number;
  };
}

interface OpenAiMessage {
  role?: string;
  content?: unknown;
  tool_call_id?: string;
  tool_calls?: Array<{
    id?: string;
    type?: string;
    function?: { name?: string; arguments?: string };
  }>;
}

function providerLabel(credential: ProviderCredential): string {
  return PROVIDER_DEFINITIONS[credential.provider].shortLabel;
}

function secretValues(credential: ProviderCredential): Array<string | undefined> {
  return [credential.apiKey, credential.accessKeyId, credential.sessionToken];
}

function safeError(error: unknown, credential: ProviderCredential): Error {
  const message = error instanceof Error ? error.message : String(error);
  return new Error(redactSecret(message, secretValues(credential)).slice(0, 1000));
}

async function assertOk(response: Response, credential: ProviderCredential): Promise<Response> {
  if (response.ok) {
    return response;
  }

  const detail = await response.text().catch(() => '');
  const redacted = redactSecret(detail, secretValues(credential)).slice(0, 500);
  throw new ProviderHttpError(response.status, `${providerLabel(credential)} request failed (${response.status}). ${redacted}`.trim());
}

function baseUrl(credential: ProviderCredential): string {
  return (credential.baseUrl || PROVIDER_DEFINITIONS[credential.provider].defaultBaseUrl).replace(/\/+$/, '');
}

function messageText(content: unknown): string {
  if (typeof content === 'string') {
    return content;
  }

  if (!Array.isArray(content)) {
    return '';
  }

  return content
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

function boundedTokens(value: unknown, fallback = 4096): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return fallback;
  }

  return Math.max(1, Math.min(32_000, Math.round(value)));
}

function optionalNumber(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

function openAiChatResponse(result: ChatResult, stream: boolean): Response {
  const id = result.id ?? `chatcmpl-${randomUUID()}`;
  const created = Math.floor(Date.now() / 1000);
  const toolCalls = result.toolCalls ?? [];
  const finishReason = result.finishReason ?? (toolCalls.length ? 'tool_calls' : 'stop');
  const formattedToolCalls = toolCalls.map((tool) => ({
    id: tool.id,
    type: 'function',
    function: { name: tool.name, arguments: tool.arguments },
  }));

  if (!stream) {
    return new Response(
      JSON.stringify({
        id,
        object: 'chat.completion',
        created,
        model: result.model,
        choices: [
          {
            index: 0,
            message: {
              role: 'assistant',
              content: result.text,
              ...(toolCalls.length ? { tool_calls: formattedToolCalls } : {}),
            },
            finish_reason: finishReason,
          },
        ],
        usage: {
          prompt_tokens: result.usage?.promptTokens ?? 0,
          completion_tokens: result.usage?.completionTokens ?? 0,
          total_tokens: result.usage?.totalTokens ?? 0,
        },
      }),
      {
        status: 200,
        headers: {
          ...PROVIDER_CORS_HEADERS,
          'content-type': 'application/json; charset=utf-8',
          'cache-control': 'no-store',
          'x-apex-model': result.model,
        },
      },
    );
  }

  const chunk = (delta: Record<string, unknown>, finish: string | null) =>
    `data: ${JSON.stringify({
      id,
      object: 'chat.completion.chunk',
      created,
      model: result.model,
      choices: [{ index: 0, delta, finish_reason: finish }],
    })}\n\n`;

  const events = [chunk({ role: 'assistant', content: '' }, null)];

  if (result.text) {
    events.push(chunk({ content: result.text }, null));
  }

  toolCalls.forEach((tool, index) => {
    events.push(
      chunk(
        {
          tool_calls: [
            { index, id: tool.id, type: 'function', function: { name: tool.name, arguments: '' } },
          ],
        },
        null,
      ),
    );
    events.push(chunk({ tool_calls: [{ index, id: tool.id, type: 'function', function: { arguments: tool.arguments } }] }, null));
  });

  events.push(chunk({}, finishReason));
  events.push('data: [DONE]\n\n');

  return new Response(events.join(''), {
    status: 200,
    headers: {
      ...PROVIDER_CORS_HEADERS,
      'content-type': 'text/event-stream; charset=utf-8',
      'cache-control': 'no-cache, no-transform',
      'x-apex-model': result.model,
    },
  });
}

/* ----------------------------- OpenAI-compatible ---------------------------- */

function openAiHeaders(credential: ProviderCredential): Record<string, string> {
  const headers: Record<string, string> = {
    'content-type': 'application/json',
    accept: 'application/json',
    Authorization: `Bearer ${credential.apiKey}`,
  };

  if (credential.provider === 'openrouter') {
    headers['HTTP-Referer'] = 'https://apex.spyrocompanies.com';
    headers['X-Title'] = 'Apex by Spyro Companies';
  }

  return headers;
}

async function openAiModels(credential: ProviderCredential, timeoutMs: number): Promise<RawModel[]> {
  const response = await assertOk(
    await fetch(`${baseUrl(credential)}/models`, {
      headers: openAiHeaders(credential),
      signal: AbortSignal.timeout(timeoutMs),
      cache: 'no-store',
    }),
    credential,
  );

  const payload = (await response.json()) as { data?: RawModel[] };

  return Array.isArray(payload.data) ? payload.data : [];
}

async function openAiChat(
  credential: ProviderCredential,
  body: Record<string, unknown>,
  timeoutMs: number,
): Promise<Response> {
  const stream = body.stream === true;
  const payload = JSON.stringify({ ...body, stream });

  for (let attempt = 1; attempt <= 3; attempt += 1) {
    try {
      const upstream = await fetch(`${baseUrl(credential)}/chat/completions`, {
        method: 'POST',
        headers: openAiHeaders(credential),
        body: payload,
        signal: AbortSignal.timeout(timeoutMs),
        cache: 'no-store',
      });

      if (!upstream.ok && [502, 503, 504].includes(upstream.status) && attempt < 3) {
        await new Promise((resolve) => setTimeout(resolve, attempt * 600));
        continue;
      }

      await assertOk(upstream, credential);

      return new Response(upstream.body, {
        status: 200,
        headers: {
          ...PROVIDER_CORS_HEADERS,
          'content-type': upstream.headers.get('content-type') ?? (stream ? 'text/event-stream' : 'application/json'),
          'cache-control': 'no-cache, no-transform',
          'x-apex-model': String(body.model ?? ''),
        },
      });
    } catch (error) {
      const fatalStatus =
        error instanceof ProviderHttpError && ![502, 503, 504].includes(error.status);

      if (!fatalStatus && attempt < 3) {
        await new Promise((resolve) => setTimeout(resolve, attempt * 600));
        continue;
      }

      throw safeError(error, credential);
    }
  }

  throw new Error(`${providerLabel(credential)} request failed after 3 attempts.`);
}

/* -------------------------------- Anthropic -------------------------------- */

function anthropicHeaders(credential: ProviderCredential): Record<string, string> {
  return {
    'content-type': 'application/json',
    accept: 'application/json',
    'x-api-key': credential.apiKey,
    'anthropic-version': '2023-06-01',
  };
}

function pushAnthropicMessage(
  out: Array<{ role: 'user' | 'assistant'; content: Array<Record<string, unknown>> }>,
  role: 'user' | 'assistant',
  blocks: Array<Record<string, unknown>>,
): void {
  if (!blocks.length) {
    return;
  }

  const previous = out[out.length - 1];

  if (previous?.role === role) {
    previous.content.push(...blocks);
    return;
  }

  out.push({ role, content: blocks });
}

function anthropicMessages(messages: unknown): Array<{ role: 'user' | 'assistant'; content: Array<Record<string, unknown>> }> {
  const out: Array<{ role: 'user' | 'assistant'; content: Array<Record<string, unknown>> }> = [];

  for (const message of Array.isArray(messages) ? (messages as OpenAiMessage[]) : []) {
    if (message.role === 'system') {
      continue;
    }

    if (message.role === 'tool') {
      pushAnthropicMessage(out, 'user', [
        {
          type: 'tool_result',
          tool_use_id: message.tool_call_id ?? '',
          content: messageText(message.content) || '{}',
        },
      ]);
      continue;
    }

    if (message.role === 'assistant' && message.tool_calls?.length) {
      const blocks: Array<Record<string, unknown>> = [];
      const text = messageText(message.content);

      if (text) {
        blocks.push({ type: 'text', text });
      }

      for (const tool of message.tool_calls) {
        let input: Record<string, unknown> = {};

        try {
          const parsed = JSON.parse(tool.function?.arguments ?? '{}') as unknown;
          if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
            input = parsed as Record<string, unknown>;
          }
        } catch {
          input = {};
        }

        blocks.push({
          type: 'tool_use',
          id: tool.id ?? randomUUID(),
          name: tool.function?.name ?? 'tool',
          input,
        });
      }

      pushAnthropicMessage(out, 'assistant', blocks);
      continue;
    }

    if (message.role !== 'user' && message.role !== 'assistant') {
      continue;
    }

    const text = messageText(message.content);
    pushAnthropicMessage(out, message.role, text ? [{ type: 'text', text }] : []);
  }

  return out.length ? out : [{ role: 'user', content: [{ type: 'text', text: 'Reply with exactly OK.' }] }];
}

function anthropicTools(tools: unknown): Array<Record<string, unknown>> {
  if (!Array.isArray(tools)) {
    return [];
  }

  return tools
    .map((tool): Record<string, unknown> | null => {
      if (!tool || typeof tool !== 'object') {
        return null;
      }

      const functionDef = (tool as { function?: Record<string, unknown> }).function;
      const name = functionDef?.name ?? (tool as { name?: unknown }).name;

      if (typeof name !== 'string' || !name) {
        return null;
      }

      const parameters = functionDef?.parameters ?? (tool as { input_schema?: unknown }).input_schema;

      return {
        name,
        description:
          typeof functionDef?.description === 'string'
            ? functionDef.description
            : typeof (tool as { description?: unknown }).description === 'string'
              ? (tool as { description: string }).description
              : '',
        input_schema: parameters && typeof parameters === 'object' ? parameters : { type: 'object', properties: {} },
      };
    })
    .filter((tool): tool is Record<string, unknown> => tool !== null);
}

function anthropicToolChoice(toolChoice: unknown): Record<string, unknown> | undefined {
  if (toolChoice === 'required' || toolChoice === 'any') {
    return { type: 'any' };
  }

  if (!toolChoice || toolChoice === 'none' || typeof toolChoice !== 'object') {
    return undefined;
  }

  const name = (toolChoice as { function?: { name?: unknown }; name?: unknown }).function?.name ??
    (toolChoice as { name?: unknown }).name;

  return typeof name === 'string' && name ? { type: 'tool', name } : { type: 'auto' };
}

async function anthropicModels(credential: ProviderCredential, timeoutMs: number): Promise<RawModel[]> {
  const response = await assertOk(
    await fetch(`${baseUrl(credential)}/models`, {
      headers: anthropicHeaders(credential),
      signal: AbortSignal.timeout(timeoutMs),
      cache: 'no-store',
    }),
    credential,
  );

  const payload = (await response.json()) as {
    data?: Array<{ id?: string; display_name?: string }>;
  };

  return (payload.data ?? [])
    .filter((model): model is { id: string; display_name?: string } => typeof model.id === 'string')
    .map((model) => ({ id: model.id, owned_by: 'anthropic' }));
}

async function anthropicChat(
  credential: ProviderCredential,
  body: Record<string, unknown>,
  timeoutMs: number,
): Promise<Response> {
  const system = (Array.isArray(body.messages) ? (body.messages as OpenAiMessage[]) : [])
    .filter((message) => message.role === 'system')
    .map((message) => messageText(message.content))
    .filter(Boolean)
    .join('\n');
  const tools = anthropicTools(body.tools);
  const toolChoice = anthropicToolChoice(body.tool_choice);
  const payload: Record<string, unknown> = {
    model: String(body.model ?? ''),
    max_tokens: boundedTokens(body.max_tokens ?? body.max_completion_tokens),
    messages: anthropicMessages(body.messages),
    ...(system ? { system } : {}),
    ...(tools.length ? { tools } : {}),
    ...(toolChoice ? { tool_choice: toolChoice } : {}),
  };
  const temperature = optionalNumber(body.temperature);
  const topP = optionalNumber(body.top_p);

  if (temperature !== undefined) payload.temperature = temperature;
  if (topP !== undefined) payload.top_p = topP;

  const response = await assertOk(
    await fetch(`${baseUrl(credential)}/messages`, {
      method: 'POST',
      headers: anthropicHeaders(credential),
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(timeoutMs),
      cache: 'no-store',
    }),
    credential,
  );

  const data = (await response.json()) as {
    id?: string;
    model?: string;
    content?: Array<{ type?: string; text?: string; id?: string; name?: string; input?: unknown }>;
    stop_reason?: string;
    usage?: { input_tokens?: number; output_tokens?: number };
  };
  const blocks = data.content ?? [];
  const text = blocks
    .filter((block) => block.type === 'text')
    .map((block) => block.text ?? '')
    .join('\n')
    .trim();
  const toolCalls: ChatToolCall[] = blocks
    .filter((block) => block.type === 'tool_use')
    .map((block) => ({
      id: block.id ?? randomUUID(),
      name: block.name ?? 'tool',
      arguments: JSON.stringify(block.input ?? {}),
    }));
  const stopReason = data.stop_reason;
  const finishReason: ChatResult['finishReason'] =
    stopReason === 'tool_use'
      ? 'tool_calls'
      : stopReason === 'max_tokens'
        ? 'length'
        : 'stop';

  return openAiChatResponse(
    {
      id: data.id,
      model: data.model ?? String(body.model ?? ''),
      text,
      toolCalls,
      finishReason,
      usage: {
        promptTokens: data.usage?.input_tokens,
        completionTokens: data.usage?.output_tokens,
        totalTokens: (data.usage?.input_tokens ?? 0) + (data.usage?.output_tokens ?? 0),
      },
    },
    body.stream === true,
  );
}

/* ---------------------------------- Cohere --------------------------------- */

function cohereModelsUrl(credential: ProviderCredential): string {
  const origin = new URL(baseUrl(credential) || PROVIDER_DEFINITIONS.cohere.defaultBaseUrl).origin;
  return `${origin}/v1/models?endpoint=chat&page_size=100`;
}

function cohereMessages(messages: unknown): Array<Record<string, unknown>> {
  const out: Array<Record<string, unknown>> = [];

  for (const message of Array.isArray(messages) ? (messages as OpenAiMessage[]) : []) {
    const role = message.role;

    if (role !== 'system' && role !== 'user' && role !== 'assistant' && role !== 'tool') {
      continue;
    }

    const text = messageText(message.content);
    const entry: Record<string, unknown> = { role, content: text || (role === 'tool' ? '{}' : '') };

    if (role === 'tool' && message.tool_call_id) {
      entry.tool_call_id = message.tool_call_id;
    }

    if (role === 'assistant' && message.tool_calls?.length) {
      entry.tool_calls = message.tool_calls.map((tool) => ({
        id: tool.id ?? randomUUID(),
        type: 'function',
        function: {
          name: tool.function?.name ?? 'tool',
          arguments: tool.function?.arguments ?? '{}',
        },
      }));
    }

    out.push(entry);
  }

  return out.length ? out : [{ role: 'user', content: 'Reply with exactly OK.' }];
}

async function cohereModels(credential: ProviderCredential, timeoutMs: number): Promise<RawModel[]> {
  const response = await assertOk(
    await fetch(cohereModelsUrl(credential), {
      headers: openAiHeaders(credential),
      signal: AbortSignal.timeout(timeoutMs),
      cache: 'no-store',
    }),
    credential,
  );

  const payload = (await response.json()) as {
    models?: Array<{ name?: string; is_deprecated?: boolean; endpoints?: string[] }>;
  };

  return (payload.models ?? [])
    .filter(
      (model): model is { name: string; is_deprecated?: boolean; endpoints?: string[] } =>
        typeof model.name === 'string' && model.is_deprecated !== true,
    )
    .filter((model) => !model.endpoints || model.endpoints.includes('chat'))
    .map((model) => ({ id: model.name, owned_by: 'cohere' }));
}

async function cohereChat(
  credential: ProviderCredential,
  body: Record<string, unknown>,
  timeoutMs: number,
): Promise<Response> {
  const payload: Record<string, unknown> = {
    model: String(body.model ?? ''),
    messages: cohereMessages(body.messages),
    max_tokens: boundedTokens(body.max_tokens ?? body.max_completion_tokens),
  };
  const temperature = optionalNumber(body.temperature);
  const topP = optionalNumber(body.top_p);

  if (temperature !== undefined) payload.temperature = temperature;
  if (topP !== undefined) payload.p = topP;
  if (Array.isArray(body.tools)) payload.tools = body.tools;
  if (body.tool_choice === 'required' || body.tool_choice === 'none' || body.tool_choice === 'auto') {
    payload.tool_choice = body.tool_choice;
  }

  const response = await assertOk(
    await fetch(`${baseUrl(credential)}/chat`, {
      method: 'POST',
      headers: openAiHeaders(credential),
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(timeoutMs),
      cache: 'no-store',
    }),
    credential,
  );

  const data = (await response.json()) as {
    id?: string;
    message?: {
      content?: Array<{ type?: string; text?: string }>;
      tool_calls?: Array<{
        id?: string;
        function?: { name?: string; arguments?: string };
      }>;
    };
    finish_reason?: string;
    meta?: { billed_units?: { input_tokens?: number; output_tokens?: number } };
  };
  const text = (data.message?.content ?? [])
    .map((block) => (block.type === 'text' ? (block.text ?? '') : ''))
    .join('\n')
    .trim();
  const toolCalls: ChatToolCall[] = (data.message?.tool_calls ?? []).map((tool) => ({
    id: tool.id ?? randomUUID(),
    name: tool.function?.name ?? 'tool',
    arguments: typeof tool.function?.arguments === 'string' ? tool.function.arguments : '{}',
  }));
  const finishReason: ChatResult['finishReason'] =
    data.finish_reason === 'MAX_TOKENS' ? 'length' : toolCalls.length ? 'tool_calls' : 'stop';
  const promptTokens = data.meta?.billed_units?.input_tokens;
  const completionTokens = data.meta?.billed_units?.output_tokens;

  return openAiChatResponse(
    {
      id: data.id,
      model: String(body.model ?? ''),
      text,
      toolCalls,
      finishReason,
      usage: {
        promptTokens,
        completionTokens,
        totalTokens:
          promptTokens !== undefined || completionTokens !== undefined
            ? (promptTokens ?? 0) + (completionTokens ?? 0)
            : undefined,
      },
    },
    body.stream === true,
  );
}

/* ------------------------------- Amazon Bedrock ----------------------------- */

export interface AwsCredential {
  region: string;
  accessKeyId: string;
  secretAccessKey: string;
  sessionToken?: string;
}

function requireAws(credential: ProviderCredential): AwsCredential {
  if (
    credential.credentialKind !== 'aws' ||
    !credential.region ||
    !credential.accessKeyId ||
    !credential.apiKey
  ) {
    throw new Error('Amazon Bedrock needs a region, access key ID, and secret access key.');
  }

  if (!/^[a-z0-9-]{1,40}$/.test(credential.region)) {
    throw new Error('Enter a valid AWS region.');
  }

  return {
    region: credential.region,
    accessKeyId: credential.accessKeyId,
    secretAccessKey: credential.apiKey,
    sessionToken: credential.sessionToken,
  };
}

function sha256Hex(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

function hmac(key: Buffer | string, value: string): Buffer {
  return createHmac('sha256', key).update(value).digest();
}

function signAwsRequest(url: URL, method: string, body: string, aws: AwsCredential): Record<string, string> {
  const amzDate = new Date().toISOString().replace(/[:-]|\.\d{3}/g, '');
  const dateStamp = amzDate.slice(0, 8);
  const payloadHash = sha256Hex(body);
  const headers: Record<string, string> = {
    host: url.host,
    'x-amz-content-sha256': payloadHash,
    'x-amz-date': amzDate,
  };

  if (aws.sessionToken) {
    headers['x-amz-security-token'] = aws.sessionToken;
  }

  const signedHeaders = Object.keys(headers).sort();
  const canonicalHeaders = signedHeaders.map((key) => `${key}:${headers[key].trim()}\n`).join('');
  const canonicalRequest = [
    method.toUpperCase(),
    url.pathname || '/',
    url.searchParams.toString(),
    canonicalHeaders,
    signedHeaders.join(';'),
    payloadHash,
  ].join('\n');
  const scope = `${dateStamp}/${aws.region}/bedrock/aws4_request`;
  const stringToSign = ['AWS4-HMAC-SHA256', amzDate, scope, sha256Hex(canonicalRequest)].join('\n');
  const signingKey = hmac(
    hmac(hmac(hmac(`AWS4${aws.secretAccessKey}`, dateStamp), aws.region), 'bedrock'),
    'aws4_request',
  );

  headers.authorization =
    `AWS4-HMAC-SHA256 Credential=${aws.accessKeyId}/${scope}, ` +
    `SignedHeaders=${signedHeaders.join(';')}, Signature=${hmac(signingKey, stringToSign).toString('hex')}`;

  return headers;
}

async function bedrockModels(credential: ProviderCredential, timeoutMs: number): Promise<RawModel[]> {
  const aws = requireAws(credential);
  const url = new URL(`https://bedrock.${aws.region}.amazonaws.com/foundation-models`);
  const response = await assertOk(
    await fetch(url, {
      headers: signAwsRequest(url, 'GET', '', aws),
      signal: AbortSignal.timeout(timeoutMs),
      cache: 'no-store',
    }),
    credential,
  );

  const payload = (await response.json()) as {
    foundationModelSummaries?: Array<{ modelId?: string; providerName?: string }>;
  };

  return (payload.foundationModelSummaries ?? [])
    .filter((model): model is { modelId: string; providerName?: string } => typeof model.modelId === 'string')
    .map((model) => ({ id: model.modelId, owned_by: model.providerName ?? 'bedrock' }));
}

function bedrockToolInput(value: unknown): Record<string, unknown> {
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }

  if (typeof value === 'string') {
    try {
      const parsed = JSON.parse(value) as unknown;
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>;
      }
    } catch {
      // A malformed argument string becomes an empty input object.
    }
  }

  return {};
}

function bedrockConverseBody(body: Record<string, unknown>): string {
  const messages = Array.isArray(body.messages) ? (body.messages as OpenAiMessage[]) : [];
  const system = messages
    .filter((message) => message.role === 'system')
    .map((message) => ({ text: messageText(message.content) }))
    .filter((block) => block.text);
  const turns: Array<{ role: 'user' | 'assistant'; content: Array<Record<string, unknown>> }> = [];
  let toolResults: Array<Record<string, unknown>> = [];

  const flushToolResults = () => {
    if (!toolResults.length) return;
    turns.push({ role: 'user', content: toolResults });
    toolResults = [];
  };

  for (const message of messages) {
    if (message.role === 'system') continue;

    if (message.role === 'tool') {
      toolResults.push({
        toolResult: {
          toolUseId: message.tool_call_id ?? 'unknown',
          content: [{ text: messageText(message.content) }],
          status: 'success',
        },
      });
      continue;
    }

    flushToolResults();

    if (message.role === 'assistant' && Array.isArray(message.tool_calls) && message.tool_calls.length) {
      const content: Array<Record<string, unknown>> = [];
      const text = messageText(message.content);
      if (text) content.push({ text });

      for (const call of message.tool_calls) {
        content.push({
          toolUse: {
            toolUseId: call.id ?? `call-${randomUUID()}`,
            name: call.function?.name ?? 'tool',
            input: bedrockToolInput(call.function?.arguments),
          },
        });
      }

      turns.push({ role: 'assistant', content });
      continue;
    }

    const text = messageText(message.content);
    if (text || message.role === 'user') {
      turns.push({
        role: message.role === 'assistant' ? 'assistant' : 'user',
        content: [{ text }],
      });
    }
  }

  flushToolResults();

  const toolDefinitions = Array.isArray(body.tools)
    ? (body.tools as Array<{
        function?: { name?: unknown; description?: unknown; parameters?: unknown };
      }>)
    : [];
  const tools = toolDefinitions
    .map((tool) => {
      const fn = tool.function ?? {};
      if (typeof fn.name !== 'string' || !fn.name) return null;

      const parameters =
        fn.parameters && typeof fn.parameters === 'object' && !Array.isArray(fn.parameters)
          ? (fn.parameters as Record<string, unknown>)
          : { type: 'object', properties: {} };

      return {
        toolSpec: {
          name: fn.name,
          ...(typeof fn.description === 'string' ? { description: fn.description } : {}),
          inputSchema: { json: parameters },
        },
      };
    })
    .filter((tool) => tool !== null) as Array<{ toolSpec: Record<string, unknown> }>;

  const choice = body.tool_choice;
  let toolChoice: Record<string, unknown> | undefined;

  if (choice === 'required') {
    toolChoice = { any: {} };
  } else if (choice && typeof choice === 'object' && !Array.isArray(choice)) {
    const named = (choice as { function?: { name?: unknown } }).function;
    if (named && typeof named.name === 'string') {
      toolChoice = { tool: { name: named.name } };
    }
  } else {
    toolChoice = { auto: {} };
  }

  return JSON.stringify({
    ...(system.length ? { system } : {}),
    messages: turns.length ? turns : [{ role: 'user', content: [{ text: 'Reply with exactly OK.' }] }],
    ...(tools.length && choice !== 'none'
      ? { toolConfig: { tools, ...(toolChoice ? { toolChoice } : {}) } }
      : {}),
    inferenceConfig: {
      ...(typeof body.max_tokens === 'number' ? { maxTokens: boundedTokens(body.max_tokens) } : {}),
      ...(typeof body.temperature === 'number' ? { temperature: body.temperature } : {}),
      ...(typeof body.top_p === 'number' ? { topP: body.top_p } : {}),
    },
  });
}

async function bedrockChat(
  credential: ProviderCredential,
  body: Record<string, unknown>,
  timeoutMs: number,
): Promise<Response> {
  const aws = requireAws(credential);
  const model = String(body.model ?? '');
  const url = new URL(
    `https://bedrock-runtime.${aws.region}.amazonaws.com/model/${encodeURIComponent(model)}/converse`,
  );
  const payload = bedrockConverseBody(body);
  const response = await assertOk(
    await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...signAwsRequest(url, 'POST', payload, aws) },
      body: payload,
      signal: AbortSignal.timeout(timeoutMs),
      cache: 'no-store',
    }),
    credential,
  );

  const data = (await response.json()) as {
    output?: {
      message?: {
        content?: Array<{
          text?: string;
          toolUse?: { toolUseId?: string; name?: string; input?: unknown };
        }>;
      };
    };
    stopReason?: string;
    usage?: { inputTokens?: number; outputTokens?: number; totalTokens?: number };
  };
  const content = data.output?.message?.content ?? [];
  const text = content
    .map((block) => block.text ?? '')
    .join('\n')
    .trim();
  const toolCalls: ChatToolCall[] = content.flatMap((block) =>
    block.toolUse
      ? [
          {
            id: block.toolUse.toolUseId ?? `call-${randomUUID()}`,
            name: block.toolUse.name ?? 'tool',
            arguments: JSON.stringify(bedrockToolInput(block.toolUse.input)),
          },
        ]
      : [],
  );
  const finishReason =
    toolCalls.length || data.stopReason === 'tool_use'
      ? 'tool_calls'
      : data.stopReason === 'max_tokens'
        ? 'length'
        : 'stop';

  return openAiChatResponse(
    {
      model,
      text,
      toolCalls,
      finishReason,
      usage: {
        promptTokens: data.usage?.inputTokens,
        completionTokens: data.usage?.outputTokens,
        totalTokens: data.usage?.totalTokens,
      },
    },
    body.stream === true,
  );
}

/* --------------------------------- Public API ------------------------------ */

export async function fetchProviderModels(credential: ProviderCredential, timeoutMs = 30_000): Promise<RawModel[]> {
  try {
    if (credential.credentialKind === 'aws') {
      return await bedrockModels(credential, timeoutMs);
    }

    const apiStyle = PROVIDER_DEFINITIONS[credential.provider].apiStyle;

    if (apiStyle === 'anthropic') {
      return await anthropicModels(credential, timeoutMs);
    }

    if (apiStyle === 'cohere') {
      return await cohereModels(credential, timeoutMs);
    }

    return await openAiModels(credential, timeoutMs);
  } catch (error) {
    throw safeError(error, credential);
  }
}

export async function chatWithProvider(
  credential: ProviderCredential,
  body: Record<string, unknown>,
  timeoutMs = 180_000,
): Promise<Response> {
  if (credential.credentialKind === 'aws') {
    return bedrockChat(credential, body, timeoutMs);
  }

  const apiStyle = PROVIDER_DEFINITIONS[credential.provider].apiStyle;

  if (apiStyle === 'anthropic') {
    return anthropicChat(credential, body, timeoutMs);
  }

  if (apiStyle === 'cohere') {
    return cohereChat(credential, body, timeoutMs);
  }

  return openAiChat(credential, body, timeoutMs);
}

/** One-shot probe used by model testing and one-click auto setup. */
export async function providerProbeText(
  credential: ProviderCredential,
  model: string,
  timeoutMs = 45_000,
): Promise<string> {
  const response = await chatWithProvider(
    credential,
    {
      model,
      messages: [{ role: 'user', content: 'Reply with exactly OK.' }],
      temperature: 0,
      max_tokens: 16,
      stream: false,
    },
    timeoutMs,
  );
  const payload = (await response.json()) as {
    choices?: Array<{ message?: { content?: unknown } }>;
  };

  return messageText(payload.choices?.[0]?.message?.content).trim();
}

/** Exported for focused contract tests; production callers use the functions above. */
export {
  anthropicHeaders,
  anthropicMessages,
  bedrockConverseBody,
  cohereMessages,
  openAiChatResponse,
  signAwsRequest,
};
