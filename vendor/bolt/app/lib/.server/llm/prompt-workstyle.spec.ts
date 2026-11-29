import { describe, expect, it } from 'vitest';
import { withDevelopmentCommentaryWorkstyle } from './prompt-workstyle';

describe('withDevelopmentCommentaryWorkstyle', () => {
  it('teaches short-prompt expansion and small complete file writes', () => {
    const prompt = withDevelopmentCommentaryWorkstyle('base prompt');

    expect(prompt).toContain('For a very short prompt');
    expect(prompt).toContain('one focused file per call');
    expect(prompt).toContain('Never collapse code to one line');
    expect(prompt).toContain('Never print <tool_call>');
  });

  it('teaches a public landing page and a separate admin area for portal apps', () => {
    const prompt = withDevelopmentCommentaryWorkstyle('base prompt');

    expect(prompt).toContain('route / to a designed public landing page');
    expect(prompt).toContain('navigation never exposes admin pages');
    expect(prompt).toContain('distinct layout with its own navigation and a role guard');
  });

  it('does not duplicate injected sections', () => {
    const once = withDevelopmentCommentaryWorkstyle('base prompt');
    const twice = withDevelopmentCommentaryWorkstyle(once);

    expect(twice).toBe(once);
  });
});
