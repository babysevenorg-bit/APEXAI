export const MIN_AGENT_EFFORT = 0;
export const MAX_AGENT_EFFORT = 100;
export const DEFAULT_AGENT_EFFORT = 40;

export type AgentEffortTierId = 'eco' | 'balanced' | 'high' | 'max';

export interface AgentEffortTier {
  id: AgentEffortTierId;
  label: string;
  shortLabel: string;
  min: number;
  max: number;
  description: string;
  instruction: string;
  maxSteps: number;
}

export const AGENT_EFFORT_TIERS: readonly AgentEffortTier[] = [
  {
    id: 'eco',
    label: 'Eco',
    shortLabel: 'Low',
    min: 0,
    max: 19,
    description: 'Shortest safe path. Fewer optional reads and checks, brief replies.',
    instruction:
      'Use the shortest path that still satisfies the request. Skip optional exploration, broad searches and extra files. Make one focused verification of the change and keep the final report brief. Never skip required reads, approvals or checks that protect correctness.',
    maxSteps: 6,
  },
  {
    id: 'balanced',
    label: 'Balanced',
    shortLabel: 'Medium',
    min: 20,
    max: 59,
    description: 'Efficient default. Focused reading, targeted checks, clear results.',
    instruction:
      'Work efficiently: read only files relevant to the change, use a short plan when the task has several steps, and run the most relevant check after editing. Report the result clearly without unnecessary detail.',
    maxSteps: 10,
  },
  {
    id: 'high',
    label: 'High',
    shortLabel: 'High',
    min: 60,
    max: 84,
    description: 'More thorough. Edge cases, focused tests, stronger verification.',
    instruction:
      'Be thorough but purposeful. Inspect related files and edge cases, add focused tests when behavior changes, and run all checks relevant to the edit before reporting success. Call out any remaining risk.',
    maxSteps: 12,
  },
  {
    id: 'max',
    label: 'Max',
    shortLabel: 'Max',
    min: 85,
    max: 100,
    description: 'Deepest pass. Broad review, tests, full verification, detailed handoff.',
    instruction:
      'Use the deepest available pass. Plan explicitly, inspect surrounding code and likely integration points, cover edge cases with tests where useful, run every relevant check, and give a detailed handoff with verified results and remaining blockers. Respect the declared step and tool limits.',
    maxSteps: 12,
  },
];

/** Accepts values from cookies and JSON request bodies without trusting them. */
export function normalizeAgentEffort(value: unknown): number {
  const numeric = typeof value === 'number' ? value : typeof value === 'string' ? Number(value) : NaN;

  if (!Number.isFinite(numeric)) {
    return DEFAULT_AGENT_EFFORT;
  }

  return Math.min(MAX_AGENT_EFFORT, Math.max(MIN_AGENT_EFFORT, Math.round(numeric)));
}

export function getAgentEffortTier(value: number): AgentEffortTier {
  const effort = normalizeAgentEffort(value);

  return AGENT_EFFORT_TIERS.find((tier) => effort >= tier.min && effort <= tier.max) ?? AGENT_EFFORT_TIERS[1];
}

/** Adds behavioral guidance only; the user's selected model is never changed. */
export function withAgentEffortInstructions(prompt: string, value: number): string {
  const effort = normalizeAgentEffort(value);
  const tier = getAgentEffortTier(effort);

  return `${prompt}\n\n<apex_effort level="${effort}" preset="${tier.id}">\nThe user set Apex agent effort to ${effort}% (${tier.label}). This changes behavior only; keep the selected model.\n${tier.instruction}\n</apex_effort>`;
}

/** Effort narrows the existing step ceiling; it never raises the app's hard cap. */
export function capAgentEffortSteps(value: number, configuredSteps: number): number {
  const tier = getAgentEffortTier(value);

  return Math.max(1, Math.min(Math.floor(configuredSteps), tier.maxSteps));
}
