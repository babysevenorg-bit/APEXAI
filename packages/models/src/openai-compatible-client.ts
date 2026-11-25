import type { ChatRequest, ChatResponse } from "@apex/core";

export const DEFAULT_NVIDIA_BASE_URL = "https://integrate.api.nvidia.com/v1";
export const DEFAULT_OPENROUTER_BASE_URL = "https://openrouter.ai/api/v1";

export interface RawModel {
  id: string;
  object?: string;
  created?: number;
  owned_by?: string;
}

export class ModelProviderError extends Error {
  readonly status?: number;
  readonly details?: string;

  constructor(message: string, status?: number, details?: string) {
    super(message);
    this.name = "ModelProviderError";
    this.status = status;
    this.details = details;
  }
}

export interface OpenAiCompatibleClientOptions {
  apiKey: string;
  baseUrl: string;
  timeoutMs?: number;
  extraHeaders?: Record<string, string>;
  providerLabel?: string;
}

export function joinUrl(baseUrl: string, path: string): string {
  return `${baseUrl.replace(/\/+$/, "")}/${path.replace(/^\/+/, "")}`;
}

function normalizeContent(content: unknown): string {
  if (typeof content === "string") return content;
  if (Array.isArray(content)) {
    return content
      .map((part) => {
        if (typeof part === "string") return part;
        if (part && typeof part === "object" && "text" in part) {
          return String((part as { text: unknown }).text ?? "");
        }
        return "";
      })
      .join("\n");
  }
  return content == null ? "" : String(content);
}

/**
 * Minimal OpenAI-compatible client shared by NVIDIA NIM, OpenRouter, and any
 * other local endpoint that speaks /v1/models and /v1/chat/completions.
 */
export class OpenAiCompatibleClient {
  protected readonly apiKey: string;
  protected readonly baseUrl: string;
  protected readonly timeoutMs: number;
  protected readonly extraHeaders: Record<string, string>;
  protected readonly providerLabel: string;

  constructor(options: OpenAiCompatibleClientOptions) {
    this.apiKey = options.apiKey;
    this.baseUrl = joinUrl(options.baseUrl, "");
    this.timeoutMs = options.timeoutMs ?? 60_000;
    this.extraHeaders = options.extraHeaders ?? {};
    this.providerLabel = options.providerLabel ?? "Provider";
  }

  async listModels(): Promise<RawModel[]> {
    const response = await this.request(joinUrl(this.baseUrl, "models"), {
      method: "GET"
    });
    const payload = (await response.json()) as { data?: RawModel[] };
    if (!Array.isArray(payload.data)) {
      throw new ModelProviderError(`${this.providerLabel} model catalog returned an unexpected payload.`);
    }
    return payload.data.filter((model) => typeof model?.id === "string" && model.id.trim());
  }

  async chat(request: ChatRequest): Promise<ChatResponse> {
    const response = await this.request(joinUrl(this.baseUrl, "chat/completions"), {
      method: "POST",
      body: JSON.stringify({
        model: request.model,
        messages: request.messages,
        temperature: request.temperature ?? 0.2,
        top_p: request.topP ?? 1,
        max_tokens: request.maxTokens ?? 2048,
        response_format: request.responseFormat
      })
    });

    const payload = (await response.json()) as {
      choices?: Array<{ message?: { content?: unknown } }>;
      usage?: {
        prompt_tokens?: number;
        completion_tokens?: number;
        total_tokens?: number;
      };
      model?: string;
    };

    const content = normalizeContent(payload.choices?.[0]?.message?.content);
    if (!content.trim()) {
      throw new ModelProviderError("Model returned an empty response.", response.status);
    }

    return {
      content,
      model: payload.model ?? request.model,
      usage: {
        promptTokens: payload.usage?.prompt_tokens,
        completionTokens: payload.usage?.completion_tokens,
        totalTokens: payload.usage?.total_tokens
      }
    };
  }

  protected async request(url: string, init: RequestInit): Promise<Response> {
    let response: Response;
    try {
      response = await fetch(url, {
        ...init,
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
          ...(init.headers ?? {}),
          ...this.extraHeaders,
          Authorization: `Bearer ${this.apiKey}`
        },
        signal: AbortSignal.timeout(this.timeoutMs),
        cache: "no-store"
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      throw new ModelProviderError(`Could not reach ${this.providerLabel} endpoint: ${message}`);
    }

    if (!response.ok) {
      const body = await response.text().catch(() => "");
      throw new ModelProviderError(
        `${this.providerLabel} API request failed (${response.status}).`,
        response.status,
        body.slice(0, 800)
      );
    }

    return response;
  }
}
