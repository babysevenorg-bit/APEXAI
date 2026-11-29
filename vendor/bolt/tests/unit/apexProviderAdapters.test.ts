import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  anthropicMessages,
  chatWithProvider,
  fetchProviderModels,
  signAwsRequest,
  type ProviderCredential,
} from '../../electron/main/utils/apexProviderAdapters';

const openRouterCredential: ProviderCredential = {
  provider: 'openrouter',
  apiKey: 'test-openrouter-key',
  baseUrl: 'https://openrouter.ai/api/v1',
  credentialKind: 'apiKey',
};

const anthropicCredential: ProviderCredential = {
  provider: 'anthropic',
  apiKey: 'test-anthropic-key',
  baseUrl: 'https://api.anthropic.com/v1',
  credentialKind: 'apiKey',
};

const cohereCredential: ProviderCredential = {
  provider: 'cohere',
  apiKey: 'test-cohere-key',
  baseUrl: 'https://api.cohere.com/v2',
  credentialKind: 'apiKey',
};

const bedrockCredential: ProviderCredential = {
  provider: 'amazonbedrock',
  apiKey: 'bedrock-secret-value',
  baseUrl: '',
  credentialKind: 'aws',
  region: 'us-east-1',
  accessKeyId: 'AKIATESTVALUE',
  sessionToken: 'test-session-token',
};

function lastInit(): RequestInit {
  const calls = fetchMock.mock.calls as Array<[string | URL, RequestInit?]>;
  return calls[calls.length - 1][1] ?? {};
}

const fetchMock = vi.fn<typeof fetch>();

describe('Apex provider adapters', () => {
  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('translates Anthropic system and tool messages into the native format', () => {
    expect(
      anthropicMessages([
        { role: 'system', content: 'Be brief.' },
        {
          role: 'assistant',
          content: '',
          tool_calls: [{ id: 'toolu_1', type: 'function', function: { name: 'lookup', arguments: '{"q":"apex"}' } }],
        },
        { role: 'tool', tool_call_id: 'toolu_1', content: '{"ok":true}' },
      ]),
    ).toEqual([
      {
        role: 'assistant',
        content: [
          { type: 'tool_use', id: 'toolu_1', name: 'lookup', input: { q: 'apex' } },
        ],
      },
      {
        role: 'user',
        content: [{ type: 'tool_result', tool_use_id: 'toolu_1', content: '{"ok":true}' }],
      },
    ]);
  });

  it('uses Anthropic messages headers and shapes the response for the renderer', async () => {
    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          id: 'msg_1',
          model: 'claude-sonnet-test',
          content: [{ type: 'text', text: 'OK' }],
          stop_reason: 'end_turn',
          usage: { input_tokens: 8, output_tokens: 2 },
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      ),
    );

    const response = await chatWithProvider(anthropicCredential, {
      model: 'claude-sonnet-test',
      messages: [
        { role: 'system', content: 'Be brief.' },
        { role: 'user', content: 'Reply with OK.' },
      ],
      max_tokens: 32,
      stream: false,
    });

    expect(fetchMock.mock.calls[0][0]).toBe('https://api.anthropic.com/v1/messages');
    const init = lastInit();
    const headers = init.headers as Record<string, string>;
    expect(headers['x-api-key']).toBe('test-anthropic-key');
    expect(headers['anthropic-version']).toBe('2023-06-01');
    expect(headers.Authorization).toBeUndefined();

    const payload = JSON.parse(String(init.body)) as { system?: string; messages?: unknown[]; max_tokens?: number };
    expect(payload.system).toBe('Be brief.');
    expect(payload.max_tokens).toBe(32);
    expect(payload.messages).toEqual([{ role: 'user', content: [{ type: 'text', text: 'Reply with OK.' }] }]);

    const body = (await response.json()) as {
      choices: Array<{ message: { content: string } }>;
      usage: { prompt_tokens: number; completion_tokens: number; total_tokens: number };
    };
    expect(body.choices[0].message.content).toBe('OK');
    expect(body.usage).toEqual({ prompt_tokens: 8, completion_tokens: 2, total_tokens: 10 });
  });

  it('emits OpenAI-style SSE for a requested Anthropic stream', async () => {
    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          id: 'msg_2',
          model: 'claude-sonnet-test',
          content: [{ type: 'text', text: 'OK' }],
          stop_reason: 'end_turn',
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      ),
    );

    const response = await chatWithProvider(anthropicCredential, {
      model: 'claude-sonnet-test',
      messages: [{ role: 'user', content: 'Reply with OK.' }],
      stream: true,
    });

    expect(response.headers.get('content-type')).toContain('text/event-stream');

    const sse = await response.text();
    expect(sse).toContain('"finish_reason":"stop"');
    expect(sse).toContain('"content":"OK"');
    expect(sse).toContain('data: [DONE]');
  });

  it('uses Cohere v2 endpoints and filters non-chat models', async () => {
    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          models: [
            { name: 'command-a-test', endpoints: ['chat'] },
            { name: 'embed-test', endpoints: ['embed'] },
            { name: 'old-chat-test', is_deprecated: true, endpoints: ['chat'] },
          ],
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      ),
    );

    const models = await fetchProviderModels(cohereCredential);

    expect(models.map((model) => model.id)).toEqual(['command-a-test']);
    expect(fetchMock.mock.calls[0][0]).toBe('https://api.cohere.com/v1/models?endpoint=chat&page_size=100');

    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          id: 'gen_1',
          message: { content: [{ type: 'text', text: 'Hello' }] },
          finish_reason: 'COMPLETE',
          meta: { billed_units: { input_tokens: 3, output_tokens: 1 } },
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      ),
    );

    const response = await chatWithProvider(cohereCredential, {
      model: 'command-a-test',
      messages: [{ role: 'user', content: 'Hi' }],
      max_tokens: 32,
      stream: false,
    });

    expect(fetchMock.mock.calls[1][0]).toBe('https://api.cohere.com/v2/chat');
    expect(JSON.parse(String(lastInit().body))).toMatchObject({ model: 'command-a-test', max_tokens: 32 });

    const body = (await response.json()) as {
      choices: Array<{ message: { content: string } }>;
      usage: { prompt_tokens: number; completion_tokens: number };
    };
    expect(body.choices[0].message.content).toBe('Hello');
    expect(body.usage).toEqual({ prompt_tokens: 3, completion_tokens: 1, total_tokens: 4 });
  });

  it('signs Bedrock Converse requests without returning the secret', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-01-02T03:04:05.000Z'));

    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          output: { message: { content: [{ text: 'OK' }] } },
          stopReason: 'end_turn',
          usage: { inputTokens: 5, outputTokens: 1, totalTokens: 6 },
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      ),
    );

    const response = await chatWithProvider(bedrockCredential, {
      model: 'anthropic.claude-3-5-sonnet-20241022-v2:0',
      messages: [
        { role: 'system', content: 'Be brief.' },
        { role: 'user', content: 'Hi' },
      ],
      max_tokens: 32,
      temperature: 0,
      stream: false,
    });

    expect(fetchMock.mock.calls[0][0].toString()).toBe(
      'https://bedrock-runtime.us-east-1.amazonaws.com/model/anthropic.claude-3-5-sonnet-20241022-v2%3A0/converse',
    );

    const init = lastInit();
    const headers = init.headers as Record<string, string>;
    expect(headers.authorization).toMatch(
      /^AWS4-HMAC-SHA256 Credential=AKIATESTVALUE\/20260102\/us-east-1\/bedrock\/aws4_request, SignedHeaders=[^,]+, Signature=[a-f0-9]{64}$/,
    );
    expect(headers.authorization).toContain(
      'SignedHeaders=host;x-amz-content-sha256;x-amz-date;x-amz-security-token',
    );
    expect(headers['x-amz-security-token']).toBe('test-session-token');
    expect(JSON.stringify(headers)).not.toContain('bedrock-secret-value');

    const payload = JSON.parse(String(init.body)) as {
      system?: Array<{ text: string }>;
      messages?: Array<{ role: string; content: Array<{ text: string }> }>;
      inferenceConfig?: { maxTokens?: number };
    };
    expect(payload.system).toEqual([{ text: 'Be brief.' }]);
    expect(payload.messages).toEqual([{ role: 'user', content: [{ text: 'Hi' }] }]);
    expect(payload.inferenceConfig?.maxTokens).toBe(32);

    const body = (await response.json()) as {
      choices: Array<{ message: { content: string } }>;
      usage: { prompt_tokens: number; completion_tokens: number; total_tokens: number };
    };
    expect(body.choices[0].message.content).toBe('OK');
    expect(body.usage).toEqual({ prompt_tokens: 5, completion_tokens: 1, total_tokens: 6 });
  });

  it('round-trips Bedrock tool calls and tool results', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-01-02T03:04:05.000Z'));

    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          output: {
            message: {
              content: [
                { toolUse: { toolUseId: 'tool-1', name: 'lookup', input: { query: 'apex' } } },
              ],
            },
          },
          stopReason: 'tool_use',
          usage: { inputTokens: 9, outputTokens: 2, totalTokens: 11 },
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      ),
    );

    const response = await chatWithProvider(bedrockCredential, {
      model: 'anthropic.claude-3-5-sonnet-20241022-v2:0',
      messages: [
        { role: 'user', content: 'Look up Apex' },
        {
          role: 'assistant',
          content: '',
          tool_calls: [
            {
              id: 'tool-1',
              type: 'function',
              function: { name: 'lookup', arguments: '{"query":"apex"}' },
            },
          ],
        },
        { role: 'tool', tool_call_id: 'tool-1', content: 'Found' },
      ],
      tools: [
        {
          type: 'function',
          function: {
            name: 'lookup',
            description: 'Look something up',
            parameters: { type: 'object', properties: { query: { type: 'string' } } },
          },
        },
      ],
      max_tokens: 32,
      stream: false,
    });

    const payload = JSON.parse(String(lastInit().body)) as {
      toolConfig?: {
        tools: Array<{ toolSpec: { name: string; description?: string; inputSchema: { json: unknown } } }>;
      };
      messages: Array<{ role: string; content: Array<Record<string, unknown>> }>;
    };

    expect(payload.toolConfig?.tools[0].toolSpec).toMatchObject({
      name: 'lookup',
      description: 'Look something up',
    });
    expect(payload.messages).toEqual([
      { role: 'user', content: [{ text: 'Look up Apex' }] },
      {
        role: 'assistant',
        content: [{ toolUse: { toolUseId: 'tool-1', name: 'lookup', input: { query: 'apex' } } }],
      },
      {
        role: 'user',
        content: [{ toolResult: { toolUseId: 'tool-1', content: [{ text: 'Found' }], status: 'success' } }],
      },
    ]);

    const body = (await response.json()) as {
      choices: Array<{
        finish_reason: string;
        message: { tool_calls?: Array<{ id: string; function: { name: string; arguments: string } }> };
      }>;
    };
    expect(body.choices[0].finish_reason).toBe('tool_calls');
    const toolCall = body.choices[0].message.tool_calls?.[0];
    expect(toolCall?.id).toBe('tool-1');
    expect(toolCall?.function.name).toBe('lookup');
    expect(JSON.parse(toolCall?.function.arguments ?? '{}')).toEqual({ query: 'apex' });
  });

  it('emits Bedrock tool calls in OpenAI-style SSE', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-01-02T03:04:05.000Z'));

    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          output: {
            message: { content: [{ toolUse: { toolUseId: 'tool-2', name: 'lookup', input: {} } }] },
          },
          stopReason: 'tool_use',
          usage: { inputTokens: 3, outputTokens: 1, totalTokens: 4 },
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      ),
    );

    const response = await chatWithProvider(bedrockCredential, {
      model: 'anthropic.claude-3-5-sonnet-20241022-v2:0',
      messages: [{ role: 'user', content: 'Look it up' }],
      tools: [
        {
          type: 'function',
          function: { name: 'lookup', parameters: { type: 'object', properties: {} } },
        },
      ],
      stream: true,
    });

    const sse = await response.text();
    expect(sse).toContain('"finish_reason":"tool_calls"');
    expect(sse).toContain('"id":"tool-2"');
    expect(sse).toContain('"name":"lookup"');
    expect(sse).toContain('data: [DONE]');
  });

  it('signs Bedrock control-plane requests with a stable scope', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-01-02T03:04:05.000Z'));

    const headers = signAwsRequest(
      new URL('https://bedrock.us-east-1.amazonaws.com/foundation-models'),
      'GET',
      '',
      {
        region: 'us-east-1',
        accessKeyId: 'AKIATESTVALUE',
        secretAccessKey: 'bedrock-secret-value',
      },
    );

    expect(headers.authorization).toContain(
      'Credential=AKIATESTVALUE/20260102/us-east-1/bedrock/aws4_request',
    );
    expect(headers['x-amz-content-sha256']).toBe('e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
  });

  it('redacts upstream secrets and does not retry a fatal response', async () => {
    fetchMock.mockResolvedValueOnce(
      new Response('bad request for test-openrouter-key', {
        status: 400,
        headers: { 'content-type': 'text/plain' },
      }),
    );

    await expect(
      chatWithProvider(openRouterCredential, {
        model: 'vendor/chat',
        messages: [{ role: 'user', content: 'Hi' }],
        stream: false,
      }),
    ).rejects.toThrow(/\[redacted\]/);

    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
