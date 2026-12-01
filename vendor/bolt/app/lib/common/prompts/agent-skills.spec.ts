import { describe, expect, it } from 'vitest';
import {
  APEX_WORKBENCH_SKILLS,
  explicitSkills,
  matchedSkills,
  renderWorkbenchSkills,
  selectWorkbenchSkills,
  withApexWorkbenchSkills,
} from '~/lib/common/prompts/agent-skills';

describe('Apex workbench skills', () => {
  it('keeps unique skill ids with a description and body', () => {
    const ids = APEX_WORKBENCH_SKILLS.map((skill) => skill.id);

    expect(new Set(ids).size).toBe(ids.length);

    for (const skill of APEX_WORKBENCH_SKILLS) {
      expect(skill.description.length).toBeGreaterThan(10);
      expect(skill.body.length).toBeGreaterThan(100);
      expect(skill.triggers.length).toBeGreaterThan(0);
    }
  });

  it('loads a skill only when the request matches a trigger', () => {
    expect(matchedSkills('Add a button that toggles the sidebar')).toEqual([]);
    expect(matchedSkills('Make the landing page hero feel less generic').map((skill) => skill.id)).toContain(
      'frontend-design',
    );
    expect(matchedSkills('The preview is broken, check the console').map((skill) => skill.id)).toContain(
      'webapp-verification',
    );
  });

  it('honors explicit @skill mentions even without a trigger word', () => {
    const selected = selectWorkbenchSkills('@document-export add a download button');

    expect(selected.map((skill) => skill.id)).toEqual(['document-export']);
    expect(explicitSkills('@nope')).toHaveLength(0);
    expect(explicitSkills('@document-export')).toHaveLength(1);
  });

  it('caps auto-loaded skills and never duplicates an explicit one', () => {
    const selected = selectWorkbenchSkills('@frontend-design redesign the dashboard with shadcn components and tests');

    expect(selected.filter((skill) => skill.id === 'frontend-design')).toHaveLength(1);
    expect(selected.length).toBeLessThanOrEqual(3);
  });

  it('renders nothing for an unmatched request', () => {
    expect(renderWorkbenchSkills([])).toBe('');
    expect(withApexWorkbenchSkills('base prompt', 'add a button')).toBe('base prompt');
  });

  it('appends a deterministic catalog and loaded body once', () => {
    const prompt = withApexWorkbenchSkills('base prompt', 'build a landing page');
    const twice = withApexWorkbenchSkills(prompt, 'build a landing page');

    expect(prompt).toContain('<apex_skills>');
    expect(prompt).toContain('@frontend-design');
    expect(prompt).toContain('<skill id="frontend-design"');
    expect(twice).toBe(prompt);
  });
});
