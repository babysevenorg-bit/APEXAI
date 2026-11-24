import type { AgentRole, ModelProfile } from "@apex/core";

export const AGENT_ROLES: AgentRole[] = [
  "classifier",
  "planner",
  "coder",
  "repair",
  "summarizer",
  "vision"
];

const TIER_SCORE: Record<AgentRole, Record<ModelProfile["tier"], number>> = {
  classifier: { small: 5, medium: 3, large: 1, unknown: 0 },
  planner: { small: 1, medium: 3, large: 5, unknown: 0 },
  coder: { small: 2, medium: 4, large: 5, unknown: 0 },
  repair: { small: 3, medium: 5, large: 4, unknown: 0 },
  summarizer: { small: 5, medium: 3, large: 1, unknown: 0 },
  vision: { small: 3, medium: 4, large: 5, unknown: 0 }
};

function score(profile: ModelProfile, role: AgentRole): number {
  let total = TIER_SCORE[role][profile.tier];
  if (role === "coder" || role === "repair") {
    total += profile.capabilities.code ? 4 : 0;
    total += profile.capabilities.reasoning ? 1 : 0;
  }
  if (role === "planner") {
    total += profile.capabilities.reasoning ? 3 : 0;
    total += profile.capabilities.tools ? 1 : 0;
  }
  if (role === "vision") {
    total += profile.capabilities.vision ? 8 : -8;
  }
  if (role === "classifier" || role === "summarizer") {
    total += profile.capabilities.reasoning ? -1 : 0;
  }
  return total;
}

export class ModelRouter {
  private readonly profiles: ModelProfile[];
  private readonly preferences: Partial<Record<AgentRole, string>>;
  private readonly fallbackId?: string;

  constructor(
    profiles: ModelProfile[],
    preferences: Partial<Record<AgentRole, string>> = {},
    fallbackId?: string
  ) {
    this.profiles = profiles.filter((profile) => profile.usable);
    this.preferences = preferences;
    this.fallbackId = fallbackId;
  }

  pick(role: AgentRole): ModelProfile {
    const preferredId = this.preferences[role];
    if (preferredId) {
      const preferred = this.profiles.find((profile) => profile.id === preferredId);
      if (preferred) return preferred;
    }

    const ranked = [...this.profiles].sort((a, b) => score(b, role) - score(a, role));
    if (ranked[0]) return ranked[0];

    return {
      id: this.fallbackId ?? "meta/llama-3.3-70b-instruct",
      vendor: "meta",
      family: "llama",
      tier: "large",
      usable: true,
      capabilities: {
        jsonMode: true,
        tools: true,
        vision: false,
        code: true,
        reasoning: false
      },
      parameterEstimate: 70
    };
  }

  recommendations(): Record<AgentRole, string> {
    return Object.fromEntries(
      AGENT_ROLES.map((role) => [role, this.pick(role).id])
    ) as Record<AgentRole, string>;
  }
}
