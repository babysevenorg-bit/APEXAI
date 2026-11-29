import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  chatWithProvider,
  fetchProviderModels,
  isAllowedApexOrigin,
  isProviderId,
  PROVIDER_IDS,
  rankAutoCandidates,
  validateAgentLoginInput,
  validateAgentRunInput,
  validateProviderCredentialInput,
  withApexCors,
  type ProviderCredential
} from "./index";
import { APEX_PROVIDER_IDS } from "../../../vendor/bolt/app/lib/common/apexLocalProviders";
import {
  validateAgentLoginInput as validateDesktopAgentLoginInput,
  validateAgentRunInput as validateDesktopAgentRunInput
} from "../../../vendor/bolt/electron/main/utils/apex-local-contract";

const fetchMock = vi.fn<typeof fetch>();

const openRouterCredential: ProviderCredential = {
  provider: "openrouter",
  apiKey: "test-openrouter-key",
  baseUrl: "https://openrouter.ai/api/v1",
  credentialKind: "apiKey"
};

const anthropicCredential: ProviderCredential = {
  provider: "anthropic",
  apiKey: "test-anthropic-key",
  baseUrl: "https://api.anthropic.com/v1",
  credentialKind: "apiKey"
};

const bedrockCredential: ProviderCredential = {
  provider: "amazonbedrock",
  apiKey: "bedrock-secret-value",
  baseUrl: "",
  credentialKind: "aws",
  region: "us-east-1",
  accessKeyId: "AKIATESTVALUE"
};

describe("Apex web provider contract", () => {
  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("matches the desktop origin gate", () => {
    expect(isAllowedApexOrigin("http://localhost:5173")).toBe(true);
    expect(isAllowedApexOrigin("https://evil.example")).toBe(false);
  });

  it("allowlists Codex sign-in and preserves the one-time run approval gate", () => {
    expect(validateAgentLoginInput({ agent: "codex" })).toEqual({ ok: true, agent: "codex" });
    expect(validateAgentLoginInput({ agent: "claude-code" })).toMatchObject({ ok: false, status: 400 });
    expect(validateAgentRunInput({ agent: "codex", prompt: " Review ", confirmed: true })).toEqual({
      ok: true,
      agent: "codex",
      prompt: "Review",
      allowCommands: false
    });
    expect(validateAgentRunInput({ agent: "codex", prompt: "Review" })).toMatchObject({ ok: false, status: 403 });

    expect(validateDesktopAgentLoginInput({ agent: "codex" })).toEqual({ ok: true, agent: "codex" });
    expect(validateDesktopAgentLoginInput({ agent: "gemini-cli" })).toMatchObject({ ok: false, status: 400 });
    expect(validateDesktopAgentRunInput({ agent: "codex", prompt: "Review", confirmed: true })).toEqual({
      ok: true,
      agent: "codex",
      prompt: "Review",
      allowCommands: false
    });
    expect(validateDesktopAgentRunInput({ agent: "codex", prompt: "Review" })).toMatchObject({
      ok: false,
      status: 403
    });
  });

  it("overrides adapter CORS headers on streamed responses", async () => {
    const sse = "data: {\"choices\":[]}\n\ndata: [DONE]\n\n";
    const wrapped = withApexCors(
      new Response(sse, {
        status: 200,
        headers: { "access-control-allow-origin": "*", "content-type": "text/event-stream" },
      }),
      "http://localhost:5173",
    );

    expect(wrapped.headers.get("access-control-allow-origin")).toBe("http://localhost:5173");
    await expect(wrapped.text()).resolves.toBe(sse);
  });

  it("matches the desktop provider list", () => {
    expect([...PROVIDER_IDS]).toEqual([...APEX_PROVIDER_IDS]);
    expect(isProviderId("amazonbedrock")).toBe(true);
    expect(isProviderId("unknown-provider")).toBe(false);
  });

  it("ranks free OpenRouter models first and keeps the same ordering", () => {
    const models = [{ id: "vendor/paid" }, { id: "vendor/model:free" }, { id: "openrouter/free" }];
    expect(rankAutoCandidates("openrouter", models, false)).toEqual([
      "openrouter/free",
      "vendor/model:free",
      "vendor/paid"
    ]);
  });

  it("validates API and AWS credentials without returning secrets", () => {
    expect(validateProviderCredentialInput({ provider: "openrouter" }).ok).toBe(false);

    const api = validateProviderCredentialInput({
      provider: "openrouter",
      apiKey: "test-openrouter-key",
      baseUrl: "https://openrouter.ai/api/v1/"
    });
    expect(api.ok).toBe(true);
    if (api.ok) {
      expect(api.value.baseUrl).toBe("https://openrouter.ai/api/v1");
      expect(api.value.maskedApiKey).not.toContain("test-openrouter-key");
    }

    const aws = validateProviderCredentialInput({
      provider: "amazonbedrock",
      region: "us-east-1",
      accessKeyId: "AKIATESTVALUE",
      secretAccessKey: "bedrock-secret-value"
    });
    expect(aws.ok).toBe(true);
    if (aws.ok) {
      expect(aws.value.credentialKind).toBe("aws");
      expect(aws.value.secrets).toContain("bedrock-secret-value");
    }
  });

  it("uses Anthropic's native messages endpoint", async () => {
    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          id: "msg_1",
          model: "claude-test",
          content: [{ type: "text", text: "OK" }],
          stop_reason: "end_turn"
        }),
        { status: 200, headers: { "content-type": "application/json" } }
      ),
    );

    const response = await chatWithProvider(anthropicCredential, {
      model: "claude-test",
      messages: [
        { role: "system", content: "Be brief." },
        { role: "user", content: "Reply with OK." }
      ],
      max_tokens: 32,
      stream: false
    });

    expect(fetchMock.mock.calls[0][0]).toBe("https://api.anthropic.com/v1/messages");
    const init = fetchMock.mock.calls[0][1] as RequestInit;
    const headers = init.headers as Record<string, string>;
    expect(headers["x-api-key"]).toBe("test-anthropic-key");
    expect(headers["anthropic-version"]).toBe("2023-06-01");
    expect(headers.Authorization).toBeUndefined();

    const payload = JSON.parse(String(init.body)) as { system?: string };
    expect(payload.system).toBe("Be brief.");

    const body = (await response.json()) as { choices: Array<{ message: { content: string } }> };
    expect(body.choices[0].message.content).toBe("OK");
  });

  it("signs and shapes Amazon Bedrock responses", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-02T03:04:05.000Z"));

    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          output: { message: { content: [{ text: "OK" }] } },
          stopReason: "end_turn",
          usage: { inputTokens: 5, outputTokens: 1, totalTokens: 6 }
        }),
        { status: 200, headers: { "content-type": "application/json" } }
      ),
    );

    const response = await chatWithProvider(bedrockCredential, {
      model: "anthropic.claude-3-5-sonnet-20241022-v2:0",
      messages: [{ role: "user", content: "Hi" }],
      max_tokens: 32,
      stream: false
    });

    expect(fetchMock.mock.calls[0][0].toString()).toContain("bedrock-runtime.us-east-1.amazonaws.com");
    const init = fetchMock.mock.calls[0][1] as RequestInit;
    const headers = init.headers as Record<string, string>;
    expect(headers.authorization).toContain("Credential=AKIATESTVALUE/20260102/us-east-1/bedrock/aws4_request");
    expect(headers.authorization).toMatch(/Signature=[a-f0-9]{64}$/);
    expect(JSON.stringify(headers)).not.toContain("bedrock-secret-value");

    const body = (await response.json()) as {
      choices: Array<{ message: { content: string } }>;
      usage: { prompt_tokens: number; total_tokens: number };
    };
    expect(body.choices[0].message.content).toBe("OK");
    expect(body.usage).toEqual({ prompt_tokens: 5, completion_tokens: 1, total_tokens: 6 });
  });

  it("round-trips Bedrock tool calls through the shared adapter", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-02T03:04:05.000Z"));

    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          output: {
            message: {
              content: [{ toolUse: { toolUseId: "tool-1", name: "lookup", input: { query: "apex" } } }],
            },
          },
          stopReason: "tool_use",
          usage: { inputTokens: 9, outputTokens: 2, totalTokens: 11 },
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      ),
    );

    const response = await chatWithProvider(bedrockCredential, {
      model: "anthropic.claude-3-5-sonnet-20241022-v2:0",
      messages: [
        { role: "user", content: "Look up Apex" },
        {
          role: "assistant",
          content: "",
          tool_calls: [
            { id: "tool-1", type: "function", function: { name: "lookup", arguments: '{"query":"apex"}' } },
          ],
        },
        { role: "tool", tool_call_id: "tool-1", content: "Found" },
      ],
      tools: [
        {
          type: "function",
          function: {
            name: "lookup",
            description: "Look something up",
            parameters: { type: "object", properties: { query: { type: "string" } } },
          },
        },
      ],
      max_tokens: 32,
      stream: false,
    });

    const init = fetchMock.mock.calls[0][1] as RequestInit;
    const payload = JSON.parse(String(init.body)) as {
      messages: Array<{ role: string; content: Array<Record<string, unknown>> }>;
    };
    expect(payload.messages[2]).toEqual({
      role: "user",
      content: [{ toolResult: { toolUseId: "tool-1", content: [{ text: "Found" }], status: "success" } }],
    });

    const body = (await response.json()) as {
      choices: Array<{ finish_reason: string; message: { tool_calls?: Array<{ id: string }> } }>;
    };
    expect(body.choices[0].finish_reason).toBe("tool_calls");
    expect(body.choices[0].message.tool_calls?.[0].id).toBe("tool-1");
  });

  it("emits Bedrock tool calls in shared OpenAI-style SSE", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-02T03:04:05.000Z"));

    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          output: {
            message: { content: [{ toolUse: { toolUseId: "tool-2", name: "lookup", input: {} } }] },
          },
          stopReason: "tool_use",
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      ),
    );

    const response = await chatWithProvider(bedrockCredential, {
      model: "anthropic.claude-3-5-sonnet-20241022-v2:0",
      messages: [{ role: "user", content: "Look it up" }],
      tools: [
        { type: "function", function: { name: "lookup", parameters: { type: "object", properties: {} } } },
      ],
      stream: true,
    });

    const sse = await response.text();
    expect(sse).toContain('"finish_reason":"tool_calls"');
    expect(sse).toContain('"name":"lookup"');
    expect(sse).toContain("data: [DONE]");
  });

  it("lists OpenAI-compatible models through the generic adapter", async () => {
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ data: [{ id: "vendor/chat" }] }), {
        status: 200,
        headers: { "content-type": "application/json" }
      }),
    );

    const models = await fetchProviderModels(openRouterCredential, 30_000);

    expect(models).toEqual([{ id: "vendor/chat" }]);
    expect(fetchMock.mock.calls[0][0]).toBe("https://openrouter.ai/api/v1/models");
    const init = fetchMock.mock.calls[0][1] as RequestInit;
    const headers = init.headers as Record<string, string>;
    expect(headers.Authorization).toBe("Bearer test-openrouter-key");
    expect(headers["X-Title"]).toBe("Apex by Spyro Companies");
  });
});
