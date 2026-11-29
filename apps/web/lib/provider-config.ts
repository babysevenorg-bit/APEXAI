import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import type { AgentRole } from "@apex/core";
import {
  CredentialVault,
  maskApexApiKey,
  maskApiKey,
  PROVIDER_DEFINITIONS,
  PROVIDER_IDS,
  type ProviderCredential,
  type ProviderId
} from "@apex/models";
import { defaultBaseUrl, sharedApiKey } from "./server-config";

export interface ProviderCredentialView {
  apiKey: string;
  baseUrl: string;
  credentialKind: "apiKey" | "aws";
  region?: string;
  accessKeyId?: string;
  sessionToken?: string;
  maskedApiKey: string;
  updatedAt?: string;
  roleModelIds?: Partial<Record<AgentRole, string>>;
}

export interface ProviderStatusView {
  id: ProviderId;
  label: string;
  shortLabel: string;
  configured: boolean;
  source: "user" | "apex" | null;
  userConfigured: boolean;
  sharedKeyAvailable: boolean;
  maskedApiKey?: string;
  baseUrl: string;
  credentialKind: "apiKey" | "aws";
  apiStyle: "openai" | "anthropic" | "cohere" | "bedrock";
  keyPlaceholder: string;
  baseUrlRequired: boolean;
  updatedAt?: string;
  docsUrl: string;
}

export interface ActiveProviderConfig {
  provider: ProviderId;
  model: string;
  tested?: boolean;
  /** Set when auto-setup fell back to the shared Apex key. */
  credentialSource?: "user" | "apex";
  updatedAt: string;
}

export type ActiveRuntime =
  | { status: "none" }
  | { status: "invalid"; provider: ProviderId }
  | {
      status: "ready";
      provider: ProviderId;
      model: string;
      apiKey: string;
      baseUrl: string;
      credentialKind: "apiKey" | "aws";
      region?: string;
      accessKeyId?: string;
      sessionToken?: string;
      label: string;
      source: "user" | "apex";
    };

const credentialsFile = process.env.APEX_CREDENTIALS_FILE ?? ".data/credentials.json";
const appSecret = process.env.APP_KEY_SECRET ?? "dev-only-insecure-secret";
const vault = new CredentialVault(credentialsFile, appSecret);

function resolveActiveProviderFile(): string {
  const configured = process.env.APEX_ACTIVE_PROVIDER_FILE?.trim();
  if (configured) return resolve(configured);
  if (process.env.APEX_CREDENTIALS_FILE?.trim()) {
    return resolve(dirname(resolve(process.env.APEX_CREDENTIALS_FILE)), "active-provider.json");
  }
  return resolve(".data/active-provider.json");
}

class JsonStateStore<T extends object> {
  private readonly filePath: string;

  constructor(filePath: string) {
    this.filePath = resolve(filePath);
  }

  get(): T | null {
    if (!existsSync(this.filePath)) return null;
    try {
      const value = JSON.parse(readFileSync(this.filePath, "utf8")) as T;
      return value && typeof value === "object" ? value : null;
    } catch {
      return null;
    }
  }

  set(value: T): T {
    mkdirSync(dirname(this.filePath), { recursive: true });
    writeFileSync(this.filePath, JSON.stringify(value, null, 2), { mode: 0o600 });
    return value;
  }

  delete(): void {
    if (!existsSync(this.filePath)) return;
    try {
      writeFileSync(this.filePath, "{}", { mode: 0o600 });
    } catch {
      // A failed clear is reported by the next read; never crash the request.
    }
  }
}

export const activeProviderStore = new JsonStateStore<ActiveProviderConfig>(resolveActiveProviderFile());

function recordId(provider: ProviderId): string {
  return `provider:${provider}`;
}

function maskedCredentialApiKey(record: {
  apiKey: string;
  credentialKind?: "apiKey" | "aws";
  accessKeyId?: string;
}): string {
  return record.credentialKind === "aws"
    ? maskApexApiKey(record.accessKeyId ?? record.apiKey)
    : maskApiKey(record.apiKey);
}

export function getProviderCredential(provider: ProviderId): ProviderCredentialView | null {
  const record = vault.get(recordId(provider));
  if (!record?.apiKey) return null;
  const credentialKind = record.credentialKind ?? "apiKey";

  return {
    apiKey: record.apiKey,
    baseUrl: credentialKind === "aws" ? "" : (record.baseUrl ?? PROVIDER_DEFINITIONS[provider].defaultBaseUrl),
    credentialKind,
    ...(record.region ? { region: record.region } : {}),
    ...(record.accessKeyId ? { accessKeyId: record.accessKeyId } : {}),
    ...(record.sessionToken ? { sessionToken: record.sessionToken } : {}),
    maskedApiKey: maskedCredentialApiKey({ ...record, credentialKind }),
    updatedAt: record.updatedAt,
    roleModelIds: record.roleModelIds
  };
}

export function setProviderCredential(
  provider: ProviderId,
  value: {
    apiKey: string;
    baseUrl: string;
    credentialKind?: "apiKey" | "aws";
    region?: string;
    accessKeyId?: string;
    sessionToken?: string;
    roleModelIds?: Partial<Record<AgentRole, string>>;
  }
): ProviderCredentialView {
  const credentialKind = value.credentialKind ?? "apiKey";
  const record = vault.set(recordId(provider), { ...value, credentialKind });

  return {
    apiKey: record.apiKey,
    baseUrl: credentialKind === "aws" ? "" : (record.baseUrl ?? PROVIDER_DEFINITIONS[provider].defaultBaseUrl),
    credentialKind,
    ...(record.region ? { region: record.region } : {}),
    ...(record.accessKeyId ? { accessKeyId: record.accessKeyId } : {}),
    ...(record.sessionToken ? { sessionToken: record.sessionToken } : {}),
    maskedApiKey: maskedCredentialApiKey({ ...record, credentialKind }),
    updatedAt: record.updatedAt,
    roleModelIds: record.roleModelIds
  };
}

/** Convert a resolved server credential into the shape used by native adapters. */
export function providerAdapterCredential(
  provider: ProviderId,
  credential: Pick<
    ProviderCredentialView,
    "apiKey" | "baseUrl" | "credentialKind" | "region" | "accessKeyId" | "sessionToken"
  >
): ProviderCredential {
  return {
    provider,
    apiKey: credential.apiKey,
    baseUrl: credential.baseUrl || PROVIDER_DEFINITIONS[provider].defaultBaseUrl,
    credentialKind: credential.credentialKind,
    ...(credential.region ? { region: credential.region } : {}),
    ...(credential.accessKeyId ? { accessKeyId: credential.accessKeyId } : {}),
    ...(credential.sessionToken ? { sessionToken: credential.sessionToken } : {})
  };
}

export function providerSecrets(
  credential: Pick<ProviderCredentialView, "apiKey" | "credentialKind" | "region" | "accessKeyId" | "sessionToken">
): Array<string | undefined> {
  if (credential.credentialKind === "aws") {
    return [credential.apiKey, credential.accessKeyId, credential.sessionToken, credential.region];
  }

  return [credential.apiKey];
}

export function deleteProviderCredential(provider: ProviderId): void {
  vault.delete(recordId(provider));
  const active = activeProviderStore.get();
  if (active?.provider === provider && !(provider === "nvidia" && Boolean(sharedApiKey))) {
    activeProviderStore.delete();
  }
}

export function resolveSharedCredential(): (ProviderCredentialView & { source: "apex" }) | null {
  if (!sharedApiKey) return null;
  return {
    apiKey: sharedApiKey,
    baseUrl: defaultBaseUrl || PROVIDER_DEFINITIONS.nvidia.defaultBaseUrl,
    credentialKind: "apiKey",
    maskedApiKey: maskApiKey(sharedApiKey),
    source: "apex"
  };
}

export function resolveProviderCredential(
  provider: ProviderId
): (ProviderCredentialView & { source: "user" | "apex" }) | null {
  const userRecord = getProviderCredential(provider);
  if (userRecord) return { ...userRecord, source: "user" };

  if (provider === "nvidia") {
    return resolveSharedCredential();
  }

  return null;
}

export function providerStatuses(): ProviderStatusView[] {
  return PROVIDER_IDS.map((id) => {
    const credential = resolveProviderCredential(id);
    const definition = PROVIDER_DEFINITIONS[id];
    return {
      id,
      label: definition.label,
      shortLabel: definition.shortLabel,
      configured: Boolean(credential),
      source: credential?.source ?? null,
      userConfigured: Boolean(getProviderCredential(id)),
      sharedKeyAvailable: id === "nvidia" && Boolean(sharedApiKey),
      maskedApiKey: credential?.maskedApiKey,
      baseUrl: credential?.baseUrl ?? (definition.baseUrlRequired ? "" : definition.defaultBaseUrl),
      credentialKind: definition.credentialKind,
      apiStyle: definition.apiStyle,
      keyPlaceholder: definition.keyPlaceholder,
      baseUrlRequired: definition.baseUrlRequired === true,
      updatedAt: getProviderCredential(id)?.updatedAt,
      docsUrl: definition.docsUrl
    };
  });
}

export function activeProviderView(): ActiveProviderConfig | null {
  const active = activeProviderStore.get();
  if (!active) return null;
  if (!PROVIDER_IDS.includes(active.provider)) return null;
  if (typeof active.model !== "string" || !active.model.trim()) return null;
  return active;
}

export function resolveActiveRuntime(): ActiveRuntime {
  const active = activeProviderView();
  if (!active) return { status: "none" };

  const credential =
    active.credentialSource === "apex" && active.provider === "nvidia"
      ? resolveSharedCredential()
      : resolveProviderCredential(active.provider);

  if (!credential) return { status: "invalid", provider: active.provider };

  return {
    status: "ready",
    provider: active.provider,
    model: active.model,
    apiKey: credential.apiKey,
    baseUrl: credential.baseUrl,
    credentialKind: credential.credentialKind,
    ...(credential.region ? { region: credential.region } : {}),
    ...(credential.accessKeyId ? { accessKeyId: credential.accessKeyId } : {}),
    ...(credential.sessionToken ? { sessionToken: credential.sessionToken } : {}),
    label: PROVIDER_DEFINITIONS[active.provider].shortLabel,
    source: credential.source
  };
}

export function redactSecret(value: string, secrets: Array<string | undefined>): string {
  let redacted = value;
  for (const secret of secrets) {
    if (secret && secret.length >= 6) {
      redacted = redacted.split(secret).join("[redacted]");
    }
  }
  return redacted.slice(0, 1000);
}
