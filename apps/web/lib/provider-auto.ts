import {
  createProviderClient,
  inferProfile,
  KNOWN_NVIDIA_CHAT_MODELS,
  type ProviderId,
  type RawModel
} from "@apex/models";
import {
  activeProviderStore,
  resolveProviderCredential,
  resolveSharedCredential,
  type ProviderCredentialView
} from "./provider-config";

const PROBE_MESSAGE = "Reply with exactly OK.";
const MAX_CANDIDATES = 6;
const PROBE_TIMEOUT_MS = 12_000;

type ProbeCredential = ProviderCredentialView & { source: "user" | "apex" };

function unique(values: string[]): string[] {
  return [...new Set(values)];
}

/**
 * Order catalog models for auto-setup. A user-supplied key keeps the entire
 * catalog available; only the shared Apex key is limited to verified chat IDs.
 */
export function rankAutoCandidates(
  provider: ProviderId,
  rawModels: RawModel[],
  verifiedOnly: boolean
): string[] {
  const usableIds = rawModels
    .map(inferProfile)
    .filter((profile) => profile.usable)
    .map((profile) => profile.id);

  if (provider === "nvidia") {
    const pool = verifiedOnly
      ? usableIds.filter((id) => (KNOWN_NVIDIA_CHAT_MODELS as readonly string[]).includes(id))
      : usableIds;
    const preferred = unique(["poolside/laguna-xs-2.1", ...KNOWN_NVIDIA_CHAT_MODELS]);

    return unique([...preferred.filter((id) => pool.includes(id)), ...pool.sort((a, b) => a.localeCompare(b))]);
  }

  const free = usableIds.filter((id) => id === "openrouter/free" || id.endsWith(":free"));

  return unique([...free, ...usableIds.sort((a, b) => a.localeCompare(b))]);
}

export interface AutoSelectResult {
  provider: ProviderId;
  model: string;
  source: ProbeCredential["source"];
  tried: string[];
  response: string;
}

async function probeCredential(
  provider: ProviderId,
  credential: ProbeCredential
): Promise<AutoSelectResult | null> {
  const client = createProviderClient(provider, {
    apiKey: credential.apiKey,
    baseUrl: credential.baseUrl,
    timeoutMs: PROBE_TIMEOUT_MS
  });
  const rawModels = await client.listModels();
  const candidates = rankAutoCandidates(
    provider,
    rawModels,
    provider === "nvidia" && credential.source === "apex"
  ).slice(0, MAX_CANDIDATES);
  const tried: string[] = [];

  for (const model of candidates) {
    tried.push(model);

    try {
      const response = await client.chat({
        model,
        messages: [{ role: "user", content: PROBE_MESSAGE }],
        temperature: 0,
        maxTokens: 16
      });
      const content = response.content.trim();

      if (!content) {
        continue;
      }

      activeProviderStore.set({
        provider,
        model,
        tested: true,
        credentialSource: credential.source,
        updatedAt: new Date().toISOString()
      });

      return { provider, model, source: credential.source, tried, response: content.slice(0, 120) };
    } catch {
      // A listed model may not support chat. Keep probing the next candidate.
    }
  }

  return null;
}

/** Probe the most promising models and activate the first one that answers. */
export async function autoSelectModel(provider: ProviderId): Promise<AutoSelectResult> {
  const credential = resolveProviderCredential(provider);

  if (!credential) {
    throw new Error("Save a provider key first.");
  }

  const primary = await probeCredential(provider, credential);

  if (primary) {
    return primary;
  }

  /*
   * Some keys can list models but reject chat requests. If Apex has a working
   * shared key, fall back to it instead of leaving the user without a model.
   */
  if (provider === "nvidia" && credential.source === "user") {
    const shared = resolveSharedCredential();

    if (shared) {
      const fallback = await probeCredential(provider, shared);

      if (fallback) {
        return fallback;
      }
    }
  }

  throw new Error("No responsive model found. Try another key or pull models again.");
}
