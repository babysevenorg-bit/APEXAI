import type { AgentRole } from "@apex/core";
import {
  APEX_FREE_ROLE_MODELS,
  CredentialVault,
  DEFAULT_NVIDIA_BASE_URL,
  KNOWN_NVIDIA_CHAT_MODELS
} from "@apex/models";

export const defaultBaseUrl = process.env.NVIDIA_BASE_URL ?? DEFAULT_NVIDIA_BASE_URL;
export const sharedApiKey = process.env.NVIDIA_API_KEY?.trim() || null;

const configuredChatModelIds =
  process.env.NVIDIA_CHAT_MODELS
    ?.split(",")
    .map((id) => id.trim())
    .filter(Boolean) ?? [];

export const verifiedChatModelIds: string[] =
  configuredChatModelIds.length > 0 ? configuredChatModelIds : [...KNOWN_NVIDIA_CHAT_MODELS];

export const vault = new CredentialVault(
  process.env.APEX_CREDENTIALS_FILE ?? ".data/credentials.json",
  process.env.APP_KEY_SECRET ?? "dev-only-insecure-secret"
);

export const hasProductionSecret =
  Boolean(process.env.APP_KEY_SECRET) &&
  process.env.APP_KEY_SECRET !== "replace-with-a-long-random-secret" &&
  process.env.APP_KEY_SECRET !== "dev-only-insecure-secret";

export type CredentialSource = "user" | "apex";

export interface ResolvedCredentials {
  apiKey: string;
  baseUrl: string;
  roleModelIds?: Partial<Record<AgentRole, string>>;
  source: CredentialSource;
  updatedAt?: string;
}

export function resolveCredentials(sessionId: string): ResolvedCredentials | null {
  const userRecord = vault.get(sessionId);

  if (userRecord) {
    return {
      apiKey: userRecord.apiKey,
      baseUrl: userRecord.baseUrl ?? defaultBaseUrl,
      roleModelIds: userRecord.roleModelIds,
      source: "user",
      updatedAt: userRecord.updatedAt
    };
  }

  if (sharedApiKey) {
    return {
      apiKey: sharedApiKey,
      baseUrl: defaultBaseUrl,
      roleModelIds: APEX_FREE_ROLE_MODELS,
      source: "apex"
    };
  }

  return null;
}
