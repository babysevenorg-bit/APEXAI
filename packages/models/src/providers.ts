import {
  DEFAULT_NVIDIA_BASE_URL,
  DEFAULT_OPENROUTER_BASE_URL,
  NvidiaClient,
  OpenAiCompatibleClient,
  OpenRouterClient
} from "./nvidia-client";
import {
  APEX_PROVIDER_DEFINITIONS,
  APEX_PROVIDER_IDS,
  isApexProviderId
} from "./apex/apexBridge";
import type { ApexProviderDefinition, ApexProviderId } from "./apex/apexBridge";

export type ProviderId = ApexProviderId;
export type ProviderDefinition = ApexProviderDefinition;

export const PROVIDER_IDS: readonly ProviderId[] = APEX_PROVIDER_IDS;
export const PROVIDER_DEFINITIONS: Record<ProviderId, ProviderDefinition> = APEX_PROVIDER_DEFINITIONS;

export function isProviderId(value: unknown): value is ProviderId {
  return isApexProviderId(value);
}

export interface ProviderClientOptions {
  apiKey: string;
  baseUrl?: string;
  timeoutMs?: number;
}

/**
 * OpenAI-compatible client factory. Native Anthropic, Cohere, and Bedrock
 * providers must use `chatWithProvider`/`fetchProviderModels` instead, which
 * translate the wire format inside the server process.
 */
export function createProviderClient(
  provider: ProviderId,
  options: ProviderClientOptions
): OpenAiCompatibleClient {
  const definition = PROVIDER_DEFINITIONS[provider];

  if (definition.apiStyle !== "openai" || definition.credentialKind !== "apiKey") {
    throw new Error(
      `${definition.shortLabel} uses a native API. Use the Apex provider adapter instead.`
    );
  }

  if (provider === "openrouter") {
    return new OpenRouterClient({
      apiKey: options.apiKey,
      baseUrl: options.baseUrl ?? DEFAULT_OPENROUTER_BASE_URL,
      timeoutMs: options.timeoutMs
    });
  }

  if (provider === "nvidia") {
    return new NvidiaClient({
      apiKey: options.apiKey,
      baseUrl: options.baseUrl ?? DEFAULT_NVIDIA_BASE_URL,
      timeoutMs: options.timeoutMs
    });
  }

  return new OpenAiCompatibleClient({
    apiKey: options.apiKey,
    baseUrl: options.baseUrl ?? definition.defaultBaseUrl,
    timeoutMs: options.timeoutMs,
    providerLabel: definition.shortLabel
  });
}
