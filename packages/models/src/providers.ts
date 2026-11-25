import {
  DEFAULT_NVIDIA_BASE_URL,
  DEFAULT_OPENROUTER_BASE_URL,
  NvidiaClient,
  OpenAiCompatibleClient,
  OpenRouterClient
} from "./nvidia-client";

export type ProviderId = "nvidia" | "openrouter";

export interface ProviderDefinition {
  id: ProviderId;
  label: string;
  shortLabel: string;
  defaultBaseUrl: string;
  keyPlaceholder: string;
  docsUrl: string;
}

export const PROVIDER_IDS: readonly ProviderId[] = ["nvidia", "openrouter"] as const;

export const PROVIDER_DEFINITIONS: Record<ProviderId, ProviderDefinition> = {
  nvidia: {
    id: "nvidia",
    label: "NVIDIA NIM",
    shortLabel: "NVIDIA",
    defaultBaseUrl: DEFAULT_NVIDIA_BASE_URL,
    keyPlaceholder: "nvapi-...",
    docsUrl: "https://build.nvidia.com/settings/api-keys"
  },
  openrouter: {
    id: "openrouter",
    label: "OpenRouter",
    shortLabel: "OpenRouter",
    defaultBaseUrl: DEFAULT_OPENROUTER_BASE_URL,
    keyPlaceholder: "sk-or-...",
    docsUrl: "https://openrouter.ai/keys"
  }
};

export function isProviderId(value: unknown): value is ProviderId {
  return typeof value === "string" && (PROVIDER_IDS as readonly string[]).includes(value);
}

export interface ProviderClientOptions {
  apiKey: string;
  baseUrl?: string;
  timeoutMs?: number;
}

export function createProviderClient(
  provider: ProviderId,
  options: ProviderClientOptions
): OpenAiCompatibleClient {
  if (provider === "openrouter") {
    return new OpenRouterClient({
      apiKey: options.apiKey,
      baseUrl: options.baseUrl ?? PROVIDER_DEFINITIONS.openrouter.defaultBaseUrl,
      timeoutMs: options.timeoutMs
    });
  }

  return new NvidiaClient({
    apiKey: options.apiKey,
    baseUrl: options.baseUrl ?? PROVIDER_DEFINITIONS.nvidia.defaultBaseUrl,
    timeoutMs: options.timeoutMs
  });
}
