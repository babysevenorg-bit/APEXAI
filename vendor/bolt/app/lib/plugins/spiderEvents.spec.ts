import { describe, expect, it } from 'vitest';
import { APEX_SPIDER_TRY_PROMPT, APEX_SPIDER_INTRO_SEEN_KEY } from './spiderEvents';

describe('Spider introduction handoff', () => {
  it('prepares a safe first prompt that asks Spider to scan and report', () => {
    expect(APEX_SPIDER_TRY_PROMPT).toContain('Apex Spider');
    expect(APEX_SPIDER_TRY_PROMPT).toContain('SPIDER_REPORT.md');
    expect(APEX_SPIDER_TRY_PROMPT).toContain('redacted');
    expect(APEX_SPIDER_TRY_PROMPT).not.toContain('localhost');
    expect(APEX_SPIDER_TRY_PROMPT).not.toMatch(/nvapi-[A-Za-z0-9_-]{12,}/u);
  });

  it('uses a namespaced one-time storage key', () => {
    expect(APEX_SPIDER_INTRO_SEEN_KEY).toBe('apex:spider-intro-seen');
  });
});
