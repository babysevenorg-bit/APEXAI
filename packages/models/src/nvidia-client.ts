import type { ChatRequest, ChatResponse } from "@apex/core";

export const DEFAULT_NVIDIA_BASE_URL = "https://integrate.api.nvidia.com/v1";

export interface RawModel {
  id: string;
  object?: string;
  created?: number;
  owned_by?: string;
}

export interface NvidiaClientOptions {
  apiKey: string;
  baseUrl?: string;
  timeoutMs?: number;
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

function joinUrl(baseUrl: string, path: string): string {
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

export class NvidiaClient {
  private readonly apiKey: string;
  private readonly baseUrl: string;
  private readonly timeoutMs: number;

  constructor(options: NvidiaClientOptions) {
    this.apiKey = options.apiKey;
    this.baseUrl = joinUrl(options.baseUrl ?? DEFAULT_NVIDIA_BASE_URL, "");
    this.timeoutMs = options.timeoutMs ?? 60_000;
  }

  async listModels(): Promise<RawModel[]> {
    const response = await this.request(joinUrl(this.baseUrl, "models"), {
      method: "GET"
    });
    const payload = (await response.json()) as { data?: RawModel[] };
    if (!Array.isArray(payload.data)) {
      throw new ModelProviderError("NVIDIA model catalog returned an unexpected payload.");
    }
    return payload.data.filter((model) => typeof model?.id === "string");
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

  private async request(url: string, init: RequestInit): Promise<Response> {
    let response: Response;
    try {
      response = await fetch(url, {
        ...init,
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${this.apiKey}`,
          ...(init.headers ?? {})
        },
        signal: AbortSignal.timeout(this.timeoutMs),
        cache: "no-store"
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      throw new ModelProviderError(`Could not reach NVIDIA endpoint: ${message}`);
    }

    if (!response.ok) {
      const body = await response.text().catch(() => "");
      throw new ModelProviderError(
        `NVIDIA API request failed (${response.status}).`,
        response.status,
        body.slice(0, 800)
      );
    }

    return response;
  }
}
