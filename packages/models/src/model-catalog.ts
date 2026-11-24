import type { AgentRole, ModelProfile, ModelTier, ProviderCredentials } from "@apex/core";
import { DEFAULT_NVIDIA_BASE_URL, NvidiaClient, type RawModel } from "./nvidia-client";

/**
 * Models verified to answer /v1/chat/completions with the shared Apex NVIDIA key.
 * Catalog listing alone is not enough: some listed models return 404 or time out.
 */
export const KNOWN_NVIDIA_CHAT_MODELS = [
  "meta/muse-glimmer-30b",
  "mistralai/mistral-large-4-1t-a52b",
  "nvidia/ising-calibration-1.5-31b",
  "nvidia/nemotron-3-nano-omni-30b-a3b-reasoning",
  "nvidia/nemotron-3-ultra-550b-a55b",
  "nvidia/nemotron-3.5-bolt-e4b",
  "nvidia/nemotron-3.5-lightning-30b-a3b",
  "poolside/laguna-xs-2.1"
] as const;

/** Conservative role routing for the shared free key, based on live probes. */
export const APEX_FREE_ROLE_MODELS: Partial<Record<AgentRole, string>> = {
  classifier: "nvidia/nemotron-3.5-bolt-e4b",
  planner: "nvidia/nemotron-3-nano-omni-30b-a3b-reasoning",
  coder: "nvidia/nemotron-3.5-lightning-30b-a3b",
  repair: "nvidia/nemotron-3.5-lightning-30b-a3b",
  summarizer: "nvidia/nemotron-3.5-bolt-e4b",
  vision: "nvidia/nemotron-3.5-lightning-30b-a3b"
};

const BLOCKED_PATTERNS = [
  "guard",
  "safety",
  "jailbreak",
  "pii",
  "gliner",
  "rerank",
  "embed",
  "asr",
  "tts",
  "translate"
];

function parseParameters(id: string): number | null {
  const match = /(?:^|[^0-9])(\d+(?:\.\d+)?)\s*b(?:[^a-z]|$)/i.exec(id);
  if (!match) return null;
  const value = Number(match[1]);
  return Number.isFinite(value) ? value : null;
}

function inferTier(id: string, parameters: number | null): ModelTier {
  if (parameters !== null) {
    if (parameters <= 9) return "small";
    if (parameters <= 40) return "medium";
    return "large";
  }
  if (/nano|mini|small|flash|8b|7b|4b|3b|2b|1b/i.test(id)) return "small";
  if (/30b|32b|49b|70b|80b|120b|253b|550b|ultra|super|pro/i.test(id)) return "large";
  return "unknown";
}

export function inferProfile(raw: RawModel): ModelProfile {
  const id = raw.id;
  const lower = id.toLowerCase();
  const vendor = id.includes("/") ? id.slice(0, id.indexOf("/")) : raw.owned_by ?? "unknown";
  const family = lower.includes("nemotron")
    ? "nemotron"
    : lower.includes("llama")
      ? "llama"
      : lower.includes("qwen")
        ? "qwen"
        : lower.includes("deepseek")
          ? "deepseek"
          : lower.includes("gemma")
            ? "gemma"
            : lower.includes("phi")
              ? "phi"
              : lower.includes("mistral") || lower.includes("mixtral")
                ? "mistral"
                : lower.includes("gpt-oss")
                  ? "gpt-oss"
                  : "other";

  const blocked = BLOCKED_PATTERNS.find((pattern) => lower.includes(pattern));
  const parameters = parseParameters(id);
  const tier = inferTier(id, parameters);
  const code = /coder|code|usdcode/i.test(id);
  const vision = /vl|vision|multimodal|super-vl/i.test(id);
  const reasoning = /reason|thinking|qwq|r1/i.test(id);

  return {
    id,
    vendor,
    family,
    tier,
    parameterEstimate: parameters,
    usable: !blocked,
    rejectReason: blocked ? `Reserved for ${blocked} workloads.` : undefined,
    capabilities: {
      jsonMode: tier !== "unknown" && !blocked,
      tools: (tier === "medium" || tier === "large") && !blocked,
      vision,
      code,
      reasoning
    }
  };
}

export interface DiscoverModelsOptions {
  /** When provided, only these model IDs are treated as chat-usable. */
  verifiedChatModelIds?: Iterable<string>;
}

export async function discoverModels(
  credentials: Pick<ProviderCredentials, "apiKey" | "baseUrl">,
  options: DiscoverModelsOptions = {}
): Promise<ModelProfile[]> {
  const client = new NvidiaClient({
    apiKey: credentials.apiKey,
    baseUrl: credentials.baseUrl ?? DEFAULT_NVIDIA_BASE_URL
  });
  const rawModels = await client.listModels();
  const profiles = rawModels.map(inferProfile);

  if (options.verifiedChatModelIds) {
    const verified = new Set(options.verifiedChatModelIds);
    for (const profile of profiles) {
      if (!verified.has(profile.id)) {
        profile.usable = false;
        profile.rejectReason = "Chat endpoint unavailable for this key.";
      }
    }
  }

  return profiles.sort((a, b) => a.id.localeCompare(b.id));
}

export function usableModels(profiles: ModelProfile[]): ModelProfile[] {
  return profiles.filter((profile) => profile.usable);
}
