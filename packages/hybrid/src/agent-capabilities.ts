/**
 * OpenCode-inspired capability profiles, rewritten for Apex.
 *
 * Only the generic pattern is adapted: named agent modes, ordered permission
 * rules, and last-match-wins authorization. No OpenCode source, config, or
 * branding is copied, and there is no dependency on the OpenCode runtime.
 */

export type ApexAgentMode = "build" | "plan" | "review";
export type CapabilityEffect = "allow" | "ask" | "deny";

export interface CapabilityRule {
  action: string;
  resource?: string;
  effect: CapabilityEffect;
  reason?: string;
}

export interface ApexAgentProfile {
  id: ApexAgentMode;
  label: string;
  description: string;
  guidance: string[];
  permissions: CapabilityRule[];
}

export interface CapabilityDecision {
  effect: CapabilityEffect;
  allowed: boolean;
  reason: string;
}

const WRITE_TOOL_REASON = "This mode is read-only.";

export const APEX_AGENT_PROFILES: readonly ApexAgentProfile[] = [
  {
    id: "build",
    label: "Build",
    description: "Full local tool loop: inspect, edit, install, document, verify, and prepare deployment.",
    guidance: [
      "Use the full view → edit → verify loop.",
      "Keep changes scoped to the generated project and verify before reporting success."
    ],
    permissions: [{ action: "*", resource: "*", effect: "allow" }]
  },
  {
    id: "plan",
    label: "Plan",
    description: "Explore and plan without changing project files or dependencies.",
    guidance: [
      "Inspect files and docs, then return an implementation plan.",
      "Do not edit, install, set environment variables, or prepare deployment."
    ],
    permissions: [
      { action: "*", resource: "*", effect: "deny", reason: "Plan mode cannot change project state." },
      { action: "view_project", resource: "*", effect: "allow" },
      { action: "verify_project", resource: "*", effect: "allow" },
      { action: "lookup_docs", resource: "*", effect: "allow" },
      { action: "skill", resource: "*", effect: "allow" },
      { action: "command", resource: "*", effect: "allow" },
      { action: "snapshot", resource: "*", effect: "allow" }
    ]
  },
  {
    id: "review",
    label: "Review",
    description: "Read-only review with verification and docs access.",
    guidance: [
      "Review the current project and report findings in severity order.",
      "Include file and line references and the checks that should be run."
    ],
    permissions: [
      { action: "*", resource: "*", effect: "deny", reason: WRITE_TOOL_REASON },
      { action: "view_project", resource: "*", effect: "allow" },
      { action: "verify_project", resource: "*", effect: "allow" },
      { action: "lookup_docs", resource: "*", effect: "allow" },
      { action: "skill", resource: "*", effect: "allow" },
      { action: "command", resource: "*", effect: "allow" },
      { action: "snapshot", resource: "*", effect: "allow" }
    ]
  }
];

export function isApexAgentMode(value: unknown): value is ApexAgentMode {
  return value === "build" || value === "plan" || value === "review";
}

export function getApexAgentProfile(mode: ApexAgentMode = "build"): ApexAgentProfile {
  return APEX_AGENT_PROFILES.find((profile) => profile.id === mode) ?? APEX_AGENT_PROFILES[0];
}

/** Whole-value wildcard matching, case-insensitive for portable path rules. */
export function matchesCapabilityPattern(pattern: string, value: string): boolean {
  if (pattern === "*") return true;
  const source = pattern
    .split("*")
    .map((part) => part.replace(/[|\\{}()[\]^$+?.]/g, "\\$&"))
    .join(".*");
  return new RegExp(`^${source}$`, "i").test(value);
}

/** Resolve one capability check. Later matching rules override earlier ones. */
export function resolveCapability(
  profile: ApexAgentProfile,
  action: string,
  resource = "*",
): CapabilityDecision {
  const matches = profile.permissions.filter(
    (rule) =>
      matchesCapabilityPattern(rule.action, action) &&
      matchesCapabilityPattern(rule.resource ?? "*", resource),
  );
  const winner = matches.at(-1);

  if (!winner) {
    return {
      effect: "ask",
      allowed: false,
      reason: `No ${profile.label} mode rule covers '${action}'.`
    };
  }

  const allowed = winner.effect === "allow";
  return {
    effect: winner.effect,
    allowed,
    reason:
      winner.reason ??
      (allowed
        ? `Allowed in ${profile.label} mode.`
        : winner.effect === "ask"
          ? `'${action}' needs approval before it can run.`
          : `'${action}' is blocked in ${profile.label} mode.`)
  };
}

export function toolsAllowedInProfile<T extends { name: string }>(
  tools: readonly T[],
  profile: ApexAgentProfile,
): T[] {
  return tools.filter((tool) => resolveCapability(profile, tool.name).allowed);
}

export function describeApexProfiles() {
  return APEX_AGENT_PROFILES.map((profile) => ({
    id: profile.id,
    label: profile.label,
    description: profile.description,
    guidance: [...profile.guidance]
  }));
}
