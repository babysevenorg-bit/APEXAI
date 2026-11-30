import { describe, expect, it } from 'vitest';
import { APEX_DESIGN_MD, apexRulebookPrompt } from './apexRulebook';
import { PromptLibrary } from './prompt-library';
import { discussPrompt } from './prompts/discuss-prompt';
import { getSystemPrompt } from './prompts/prompts';

const promptOptions = {
  cwd: '/home/project',
  allowedHtmlElements: [] as string[],
  modificationTagName: 'modifications',
};

describe('Apex Design + Engineering Rulebook', () => {
  it('ships an Apex-owned DESIGN.md contract', () => {
    expect(APEX_DESIGN_MD).toContain('# DESIGN.md — Apex Design Contract');
    expect(APEX_DESIGN_MD).toContain('Apex-authored');
    expect(APEX_DESIGN_MD).toContain('Anti-slop checklist');
    expect(APEX_DESIGN_MD).toContain('4.5:1 contrast');
    expect(APEX_DESIGN_MD).toContain('Expo Go compatibility');
    expect(APEX_DESIGN_MD).not.toMatch(/nvapi-[A-Za-z0-9_-]{8,}|sk-[A-Za-z0-9_-]{12,}/);
  });

  it('keeps the full rulebook for generation and native project tools', () => {
    const generation = apexRulebookPrompt('generation');
    const projectTools = apexRulebookPrompt('project-tools');

    expect(generation).toContain('<apex_rulebook>');
    expect(generation).toContain('DESIGN.md');
    expect(generation).toContain('Data safety');
    expect(generation).toContain('Write DESIGN.md as a plain-text file');

    expect(projectTools).toContain('project_read_file');
    expect(projectTools).toContain('project_write_file');
    expect(projectTools).toContain('Read DESIGN.md');
  });

  it('adapts the rulebook for file-only and Apex-tools local agents', () => {
    const fileOnly = apexRulebookPrompt('local-file-only');
    const apexTools = apexRulebookPrompt('local-apex-tools');

    expect(fileOnly).toContain('file-editing tool');
    expect(fileOnly).not.toContain('project_read_file');

    expect(apexTools).toContain('project_read_file');
    expect(apexTools).toContain('project_write_file');
    expect(apexTools).toContain('Only Apex tool changes');
  });

  it('uses a compact rulebook for small-model prompts', () => {
    const compact = apexRulebookPrompt('compact');

    expect(compact).toContain('DESIGN.md');
    expect(compact).toContain('additive and RLS-safe');
    expect(compact.length).toBeLessThan(apexRulebookPrompt('generation').length / 2);
  });

  it('is present in every prompt-library template and the server fallback', () => {
    for (const { id } of PromptLibrary.getList()) {
      expect(PromptLibrary.getPromptFromLibrary(id, promptOptions), id).toContain('<apex_rulebook>');
    }

    expect(PromptLibrary.getPromptFromLibrary('default', { ...promptOptions, projectTools: true })).toContain(
      'project_read_file',
    );
    expect(getSystemPrompt()).toContain('<apex_rulebook>');
    expect(discussPrompt()).toContain('<apex_rulebook>');
  });
});
