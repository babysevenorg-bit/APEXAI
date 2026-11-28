/*
 * Apex local patch: pure contracts shared by Electron main and focused tests.
 * This module deliberately has no Electron or Node runtime imports so it can be
 * exercised by the unit suite without mocking `electron`.
 */

export type ProviderId = 'nvidia' | 'openrouter';

export interface ProviderDefinition {
  id: ProviderId;
  label: string;
  shortLabel: string;
  defaultBaseUrl: string;
  keyPlaceholder: string;
  docsUrl: string;
}

export const DEFAULT_NVIDIA_BASE_URL = 'https://integrate.api.nvidia.com/v1';
export const DEFAULT_OPENROUTER_BASE_URL = 'https://openrouter.ai/api/v1';

export const PROVIDER_IDS: readonly ProviderId[] = ['nvidia', 'openrouter'];

export const PROVIDER_DEFINITIONS: Record<ProviderId, ProviderDefinition> = {
  nvidia: {
    id: 'nvidia',
    label: 'NVIDIA NIM',
    shortLabel: 'NVIDIA',
    defaultBaseUrl: DEFAULT_NVIDIA_BASE_URL,
    keyPlaceholder: 'nvapi-...',
    docsUrl: 'https://build.nvidia.com/settings/api-keys',
  },
  openrouter: {
    id: 'openrouter',
    label: 'OpenRouter',
    shortLabel: 'OpenRouter',
    defaultBaseUrl: DEFAULT_OPENROUTER_BASE_URL,
    keyPlaceholder: 'sk-or-...',
    docsUrl: 'https://openrouter.ai/keys',
  },
};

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
  return typeof value === 'string' && (PROVIDER_IDS as readonly string[]).includes(value);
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

  const free = usableIds.filter((id) => id === 'openrouter/free' || id.endsWith(':free'));
  return unique([...free, ...usableIds.sort((a, b) => a.localeCompare(b))]);
}
