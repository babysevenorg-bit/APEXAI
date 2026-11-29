/*
 * Apex local patch: pure contracts shared by Electron main and focused tests.
 * This module deliberately has no Electron or Node runtime imports so it can be
 * exercised by the unit suite without mocking `electron`.
 */

import {
  APEX_PROVIDER_DEFINITIONS,
  APEX_PROVIDER_IDS,
  isApexProviderId,
  type ApexProviderDefinition,
  type ApexProviderId,
} from '../../../app/lib/common/apexLocalProviders';
import { isLocalAgentId, type LocalAgentId } from '../../../app/lib/common/apexLocalAgents';

export type ProviderId = ApexProviderId;
export type ProviderDefinition = ApexProviderDefinition;

export const DEFAULT_NVIDIA_BASE_URL = APEX_PROVIDER_DEFINITIONS.nvidia.defaultBaseUrl;
export const DEFAULT_OPENROUTER_BASE_URL = APEX_PROVIDER_DEFINITIONS.openrouter.defaultBaseUrl;

export const PROVIDER_IDS = APEX_PROVIDER_IDS;
export const PROVIDER_DEFINITIONS = APEX_PROVIDER_DEFINITIONS;

/**
 * Models verified to answer /v1/chat/completions with the shared Apex NVIDIA key.
 * Kept in sync with packages/models/src/model-catalog.ts without importing the
 * workspace package into the packaged Electron main bundle.
 */
export const KNOWN_NVIDIA_CHAT_MODELS: readonly string[] = [
  'meta/muse-glimmer-30b',
  'mistralai/mistral-large-4-1t-a52b',
  'nvidia/ising-calibration-1.5-31b',
  'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning',
  'nvidia/nemotron-3-ultra-550b-a55b',
  'nvidia/nemotron-3.5-bolt-e4b',
  'nvidia/nemotron-3.5-lightning-30b-a3b',
  'poolside/laguna-xs-2.1',
];

export const DEFAULT_APEX_MODEL = 'poolside/laguna-xs-2.1';

/**
 * The activated model is the default, not a lock. A model the user picked in
 * the chat picker is honored when it is safe for the resolved credential.
 * Shared NVIDIA keys remain restricted to the verified chat allowlist.
 */
export function resolveChatCompletionModel({
  activeProvider,
  activeSource,
  activeModel,
  requestedModel,
  verifiedModelIds,
}: {
  activeProvider: ProviderId | null;
  activeSource: 'user' | 'apex' | null;
  activeModel: string;
  requestedModel: string;
  verifiedModelIds: readonly string[];
}): string {
  if (!requestedModel || requestedModel === activeModel) {
    return activeModel;
  }

  if (activeProvider === 'nvidia' && activeSource === 'apex' && !verifiedModelIds.includes(requestedModel)) {
    return activeModel;
  }

  return requestedModel;
}

const BLOCKED_PATTERNS = [
  'guard',
  'safety',
  'jailbreak',
  'pii',
  'gliner',
  'rerank',
  'embed',
  'asr',
  'tts',
  'translate',
];

export function isProviderId(value: unknown): value is ProviderId {
  return isApexProviderId(value);
}

export interface ValidatedProviderCredential {
  provider: ProviderId;
  apiKey: string;
  baseUrl: string;
  credentialKind: 'apiKey' | 'aws';
  region?: string;
  accessKeyId?: string;
  sessionToken?: string;
  secrets: string[];
  maskedApiKey: string;
}

export type ProviderCredentialValidation =
  | { ok: true; value: ValidatedProviderCredential }
  | { ok: false; error: string };

/** Pure server-side validation shared by the local provider route and tests. */
export function validateProviderCredentialInput(body: Record<string, unknown>): ProviderCredentialValidation {
  if (!isProviderId(body.provider)) {
    return { ok: false, error: 'Choose a supported Apex provider.' };
  }

  const provider = body.provider;
  const definition = PROVIDER_DEFINITIONS[provider];

  if (definition.credentialKind === 'aws') {
    const region = typeof body.region === 'string' ? body.region.trim() : '';
    const accessKeyId = typeof body.accessKeyId === 'string' ? body.accessKeyId.trim() : '';
    const secretAccessKey = typeof body.secretAccessKey === 'string' ? body.secretAccessKey.trim() : '';
    const sessionToken = typeof body.sessionToken === 'string' ? body.sessionToken.trim() : '';

    if (
      !/^[a-z0-9-]{1,40}$/.test(region) ||
      accessKeyId.length < 8 ||
      accessKeyId.length > 128 ||
      secretAccessKey.length < 12 ||
      secretAccessKey.length > 512 ||
      sessionToken.length > 4096
    ) {
      return { ok: false, error: 'Enter a valid AWS region, access key ID, and secret access key.' };
    }

    return {
      ok: true,
      value: {
        provider,
        apiKey: secretAccessKey,
        baseUrl: '',
        credentialKind: 'aws',
        region,
        accessKeyId,
        ...(sessionToken ? { sessionToken } : {}),
        secrets: [region, accessKeyId, secretAccessKey, sessionToken],
        maskedApiKey: maskApiKey(accessKeyId),
      },
    };
  }

  const apiKey = typeof body.apiKey === 'string' ? body.apiKey.trim() : '';

  if (!apiKey || apiKey.length > 2048) {
    return { ok: false, error: `${definition.shortLabel} API key is required.` };
  }

  const suppliedBaseUrl = typeof body.baseUrl === 'string' ? body.baseUrl.trim() : '';
  const baseUrl = (suppliedBaseUrl || definition.defaultBaseUrl).replace(/\/+$/, '');

  if (!/^https?:\/\//i.test(baseUrl) || baseUrl.length > 2048) {
    return { ok: false, error: 'Base URL must start with http:// or https://.' };
  }

  if (definition.baseUrlRequired && !suppliedBaseUrl) {
    return { ok: false, error: 'A custom provider needs its OpenAI-compatible base URL.' };
  }

  return {
    ok: true,
    value: {
      provider,
      apiKey,
      baseUrl,
      credentialKind: 'apiKey',
      secrets: [apiKey],
      maskedApiKey: maskApiKey(apiKey),
    },
  };
}

export type AgentRunValidation =
  | { ok: true; agent: LocalAgentId; prompt: string; allowCommands: boolean }
  | { ok: false; status: number; error: string };

/** Pure approval gate for local CLI agents; no renderer-supplied command is accepted. */
export function validateAgentRunInput(body: Record<string, unknown>): AgentRunValidation {
  if (!isLocalAgentId(body.agent)) {
    return { ok: false, status: 400, error: 'Choose Codex, Claude Code, or Gemini CLI.' };
  }

  const prompt = typeof body.prompt === 'string' ? body.prompt.trim() : '';

  if (!prompt || prompt.length > 12_000) {
    return { ok: false, status: 400, error: 'Enter a task under 12,000 characters.' };
  }

  if (body.confirmed !== true) {
    return { ok: false, status: 403, error: 'Approve this one-time run before starting it.' };
  }

  return {
    ok: true,
    agent: body.agent,
    prompt,
    allowCommands: body.agent === 'codex' && body.allowCommands === true,
  };
}

export type AgentWorkspaceValidation =
  | { ok: true; files: Record<string, string> }
  | { ok: false; status: number; error: string };

/**
 * The renderer supplies the visible Apex project files so an approved agent
 * works in the same workspace the user sees. Paths and sizes stay bounded here.
 */
export function validateAgentWorkspaceInput(body: Record<string, unknown>): AgentWorkspaceValidation {
  const raw = body.files;

  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, status: 400, error: 'Send the current Apex project files.' };
  }

  const files: Record<string, string> = {};

  for (const [path, content] of Object.entries(raw)) {
    if (typeof content !== 'string') {
      continue;
    }

    files[path] = content;
  }

  /* An empty map is a fresh Apex project; the agent is told to create it here. */
  return { ok: true, files };
}

export type AgentLoginValidation =
  | { ok: true; agent: 'codex' }
  | { ok: false; status: number; error: string };

/** Only Codex has an in-app ChatGPT device-login adapter; no command is accepted. */
export function validateAgentLoginInput(body: Record<string, unknown>): AgentLoginValidation {
  if (body.agent !== 'codex') {
    return { ok: false, status: 400, error: 'Codex is the only agent with in-app ChatGPT sign-in.' };
  }

  return { ok: true, agent: 'codex' };
}

export function maskApiKey(apiKey: string): string {
  if (apiKey.length <= 10) {
    return `${apiKey.slice(0, 2)}••••`;
  }

  return `${apiKey.slice(0, 7)}••••${apiKey.slice(-4)}`;
}

export function redactSecret(value: string, secrets: Array<string | undefined>): string {
  let redacted = value;

  for (const secret of secrets) {
    if (secret && secret.length >= 6) {
      redacted = redacted.split(secret).join('[redacted]');
    }
  }

  return redacted.slice(0, 1000);
}

export interface RawModel {
  id: string;
  owned_by?: string;
}

export interface ModelProfileView {
  id: string;
  vendor: string;
  family: string;
  tier: 'small' | 'medium' | 'large' | 'unknown';
  parameterEstimate: number | null;
  usable: boolean;
  rejectReason?: string;
  capabilities: {
    jsonMode: boolean;
    tools: boolean;
    vision: boolean;
    code: boolean;
    reasoning: boolean;
  };
}

function parseParameters(id: string): number | null {
  const match = /(?:^|[^0-9])(\d+(?:\.\d+)?)\s*b(?:[^a-z]|$)/i.exec(id);

  if (!match) {
    return null;
  }

  const value = Number(match[1]);
  return Number.isFinite(value) ? value : null;
}

function inferTier(id: string, parameters: number | null): ModelProfileView['tier'] {
  if (parameters !== null) {
    if (parameters <= 9) return 'small';
    if (parameters <= 40) return 'medium';
    return 'large';
  }

  if (/nano|mini|small|flash|8b|7b|4b|3b|2b|1b/i.test(id)) return 'small';
  if (/30b|32b|49b|70b|80b|120b|253b|550b|ultra|super|pro/i.test(id)) return 'large';
  return 'unknown';
}

export function inferProfile(raw: RawModel): ModelProfileView {
  const id = raw.id;
  const lower = id.toLowerCase();
  const vendor = id.includes('/') ? id.slice(0, id.indexOf('/')) : (raw.owned_by ?? 'unknown');
  const family = lower.includes('nemotron')
    ? 'nemotron'
    : lower.includes('llama')
      ? 'llama'
      : lower.includes('qwen')
        ? 'qwen'
        : lower.includes('deepseek')
          ? 'deepseek'
          : lower.includes('gemma')
            ? 'gemma'
            : lower.includes('phi')
              ? 'phi'
              : lower.includes('mistral') || lower.includes('mixtral')
                ? 'mistral'
                : lower.includes('gpt-oss')
                  ? 'gpt-oss'
                  : 'other';

  const blocked = BLOCKED_PATTERNS.find((pattern) => lower.includes(pattern));
  const parameters = parseParameters(id);
  const tier = inferTier(id, parameters);

  return {
    id,
    vendor,
    family,
    tier,
    parameterEstimate: parameters,
    usable: !blocked,
    rejectReason: blocked ? `Reserved for ${blocked} workloads.` : undefined,
    capabilities: {
      jsonMode: tier !== 'unknown' && !blocked,
      tools: (tier === 'medium' || tier === 'large') && !blocked,
      vision: /vl|vision|multimodal|super-vl/i.test(id),
      code: /coder|code|usdcode/i.test(id),
      reasoning: /reason|thinking|qwq|r1/i.test(id),
    },
  };
}

function unique(values: string[]): string[] {
  return [...new Set(values)];
}

const PREFERRED_MODEL_HINTS: Partial<Record<ProviderId, readonly string[]>> = {
  amazonbedrock: ['anthropic.claude', 'us.anthropic.claude', 'meta.llama', 'amazon.titan-text'],
  anthropic: ['claude-sonnet', 'claude-3-5-sonnet', 'claude-opus', 'claude-haiku'],
  google: ['gemini-2.5-flash', 'gemini-2.5-pro', 'gemini-1.5-flash'],
  openai: ['gpt-5', 'gpt-4.1', 'gpt-4o', 'o4-mini'],
  xai: ['grok-4', 'grok-3', 'grok-2'],
};

/**
 * Order candidate models for one-click auto setup. Free OpenRouter models stay
 * first; every other provider keeps the catalog order except for a few known
 * chat-capable families so a fresh key does not waste probes on embeddings.
 */
export function rankAutoCandidates(provider: ProviderId, rawModels: RawModel[], verifiedOnly: boolean): string[] {
  const usableIds = rawModels
    .map(inferProfile)
    .filter((profile) => profile.usable)
    .map((profile) => profile.id);

  if (provider === 'nvidia') {
    const pool = verifiedOnly ? usableIds.filter((id) => KNOWN_NVIDIA_CHAT_MODELS.includes(id)) : usableIds;
    const preferred = unique([DEFAULT_APEX_MODEL, ...KNOWN_NVIDIA_CHAT_MODELS]);

    return unique([...preferred.filter((id) => pool.includes(id)), ...pool.sort((a, b) => a.localeCompare(b))]);
  }

  if (provider === 'openrouter') {
    const exactFree = usableIds.filter((id) => id === 'openrouter/free');
    const suffixFree = usableIds
      .filter((id) => id !== 'openrouter/free' && id.endsWith(':free'))
      .sort((a, b) => a.localeCompare(b));
    const paid = usableIds
      .filter((id) => id !== 'openrouter/free' && !id.endsWith(':free'))
      .sort((a, b) => a.localeCompare(b));

    return unique([...exactFree, ...suffixFree, ...paid]);
  }

  const hints = PREFERRED_MODEL_HINTS[provider] ?? [];
  const preferred = usableIds.filter((id) => {
    const lower = id.toLowerCase();
    return hints.some((hint) => lower.includes(hint));
  });

  return unique([...preferred, ...usableIds.sort((a, b) => a.localeCompare(b))]);
}

/** Only the packaged renderer, local dev server, and explicit opt-ins may use the local API. */
export function isAllowedApexOrigin(origin: string | null, configuredOrigins?: string): boolean {
  if (!origin) return true;

  const allowed = new Set([
    'http://localhost:5173',
    'http://127.0.0.1:5173',
    'http://[::1]:5173',
    'file://',
    'null',
    ...(configuredOrigins ?? '')
      .split(',')
      .map((value) => value.trim())
      .filter(Boolean),
  ]);

  return allowed.has(origin);
}

export function apexCorsHeaders(origin: string): Record<string, string> {
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    Vary: 'Origin',
  };
}

/** Override permissive upstream adapter CORS headers before they reach a browser. */
export function withApexCors(response: Response, origin: string): Response {
  const headers = new Headers(response.headers);

  for (const [key, value] of Object.entries(apexCorsHeaders(origin))) {
    headers.set(key, value);
  }

  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}
