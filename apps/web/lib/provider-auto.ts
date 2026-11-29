import {
  fetchProviderModels,
  providerProbeText,
  rankAutoCandidates,
  type ProviderId
} from "@apex/models";
import {
  activeProviderStore,
  providerAdapterCredential,
  resolveProviderCredential,
  resolveSharedCredential,
  type ProviderCredentialView
} from "./provider-config";

const MAX_CANDIDATES = 6;
const PROBE_TIMEOUT_MS = 12_000;

type ProbeCredential = ProviderCredentialView & { source: "user" | "apex" };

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
  const adapterCredential = providerAdapterCredential(provider, credential);
  const rawModels = await fetchProviderModels(adapterCredential, 30_000);
  const candidates = rankAutoCandidates(
    provider,
    rawModels,
    provider === "nvidia" && credential.source === "apex"
  ).slice(0, MAX_CANDIDATES);
  const tried: string[] = [];

  for (const model of candidates) {
    tried.push(model);

    try {
      const content = await providerProbeText(adapterCredential, model, PROBE_TIMEOUT_MS);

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
