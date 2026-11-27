import { describe, expect, it } from 'vitest';
import {
  capAgentEffortSteps,
  DEFAULT_AGENT_EFFORT,
  getAgentEffortTier,
  normalizeAgentEffort,
  withAgentEffortInstructions,
} from './agentEffort';

describe('agent effort', () => {
  it('normalizes untrusted values and keeps a balanced default', () => {
    expect(normalizeAgentEffort(undefined)).toBe(DEFAULT_AGENT_EFFORT);
    expect(normalizeAgentEffort('72')).toBe(72);
    expect(normalizeAgentEffort(500)).toBe(100);
    expect(normalizeAgentEffort(-12)).toBe(0);
    expect(normalizeAgentEffort(54.6)).toBe(55);
  });

  it('maps percentages to behavior tiers', () => {
    expect(getAgentEffortTier(0).id).toBe('eco');
    expect(getAgentEffortTier(40).id).toBe('balanced');
    expect(getAgentEffortTier(70).id).toBe('high');
    expect(getAgentEffortTier(100).id).toBe('max');
  });

  it('adds behavior guidance without changing model routing', () => {
    const prompt = withAgentEffortInstructions('Base prompt', 90);

    expect(prompt).toContain('Base prompt');
    expect(prompt).toContain('effort level="90"');
    expect(prompt).toContain('preset="max"');
    expect(prompt).toContain('keep the selected model');
    expect(prompt).not.toMatch(/nvapi-[A-Za-z0-9_-]{20,}/);
  });

  it('only narrows the configured step ceiling', () => {
    expect(capAgentEffortSteps(10, 12)).toBe(6);
    expect(capAgentEffortSteps(70, 12)).toBe(12);
    expect(capAgentEffortSteps(10, 1)).toBe(1);
  });
});
