import {
  DEFAULT_NVIDIA_BASE_URL,
  DEFAULT_OPENROUTER_BASE_URL,
  OpenAiCompatibleClient,
  type OpenAiCompatibleClientOptions
} from "./openai-compatible-client";

export {
  DEFAULT_NVIDIA_BASE_URL,
  DEFAULT_OPENROUTER_BASE_URL,
  ModelProviderError,
  OpenAiCompatibleClient,
  joinUrl
} from "./openai-compatible-client";
export type {
  OpenAiCompatibleClientOptions,
  RawModel
} from "./openai-compatible-client";

export interface NvidiaClientOptions {
  apiKey: string;
  baseUrl?: string;
  timeoutMs?: number;
}

export class NvidiaClient extends OpenAiCompatibleClient {
  constructor(options: NvidiaClientOptions) {
    super({
      ...options,
      baseUrl: options.baseUrl ?? DEFAULT_NVIDIA_BASE_URL,
      providerLabel: "NVIDIA"
    });
  }
}

export interface OpenRouterClientOptions {
  apiKey: string;
  baseUrl?: string;
  timeoutMs?: number;
}

/** OpenRouter is OpenAI-compatible and needs its attribution headers. */
export class OpenRouterClient extends OpenAiCompatibleClient {
  constructor(options: OpenRouterClientOptions) {
    const extraHeaders: OpenAiCompatibleClientOptions["extraHeaders"] = {
      "HTTP-Referer": "https://apex.spyrocompanies.com",
      "X-Title": "Apex by Spyro Companies"
    };
    super({
      ...options,
      baseUrl: options.baseUrl ?? DEFAULT_OPENROUTER_BASE_URL,
      providerLabel: "OpenRouter",
      extraHeaders
    });
  }
}
