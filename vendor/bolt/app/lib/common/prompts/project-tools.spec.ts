import { describe, expect, it } from 'vitest';
import { PromptLibrary } from '~/lib/common/prompt-library';

describe('native tool prompt', () => {
  const options = { cwd: '/home/project', allowedHtmlElements: [], modificationTagName: 'modifications' };

  it.each(PromptLibrary.getList().map(({ id }) => id))('uses native tool instructions for %s builds', (id) => {
    const prompt = PromptLibrary.getPromptFromLibrary(id, {
      ...options,
      projectTools: true,
      supabase: { isConnected: true, hasSelectedProject: true },
    });
    expect(prompt).toContain('Use the supplied native tools interface');
    expect(prompt).toContain('never the two characters backslash-n');
    expect(prompt).toContain('never print tool-call XML or JSON in chat');
    expect(prompt).toContain('Start each targeted edit with project_read_file and numbered: true');
    expect(prompt).toContain('Use project_replace_lines with path, numeric startLine and endLine');
    expect(prompt).toContain('Use project_patch_file with oldText only as a fallback');
    expect(prompt).toContain('A simple or minimal page should stay simple');
    expect(prompt).toContain('For production, full-stack, SaaS, business or deployment requests');
    expect(prompt).toContain('focused tests for critical paths');
    expect(prompt).toContain('OpenCode-style read, glob, grep and shell requests map');
    expect(prompt).toContain('Apex has no child subagent or task tool');
    expect(prompt).toContain('include questions about visual direction, dark/light appearance, and finish/typography');
    expect(prompt).toContain('short attribution comment');
    expect(prompt).toContain('Apex pre-creates the starter project files before a web-app build begins');
    expect(prompt).not.toContain('<boltArtifact');
    expect(prompt).not.toContain('<boltAction');
    expect(prompt).not.toContain('bespoke masterpieces');
    expect(prompt).toContain('row-level security');
  });

  it('requires the Apex local database kit when no cloud database is connected', () => {
    const prompt = PromptLibrary.getPromptFromLibrary('default', { ...options, projectTools: true });

    expect(prompt).toContain('No cloud database is connected');
    expect(prompt).toContain('apex_enable_local_database');
    expect(prompt).toContain('before writing any persistence code');
    expect(prompt).toContain('db/migrations/*.sql');
    expect(prompt).toContain('npm run apex:db');
    expect(prompt).toContain('apex_open_database_viewer');
    expect(prompt).toContain('apex_database_schema');
    expect(prompt).toContain('apex_database_query');
    expect(prompt).toContain('port 5544 preview is ready');
    expect(prompt).toContain('port 5173 is the app dev server');
    expect(prompt).toContain('are not a conflict');
    expect(prompt).toContain('poll it at most 6 times until it exits');
    expect(prompt).toContain('Poll the database process at most 10 times for readiness');
    expect(prompt).toContain('If either database tool fails, report the exact error once');
    expect(prompt).toContain('Do not build, sketch, or describe a separate SQL console');
    expect(prompt).toContain('configured connection and selected project are still required');
    expect(prompt).not.toContain('row-level security');
  });

  it('retains the legacy prompt for builds without project tools', () => {
    expect(PromptLibrary.getPromptFromLibrary('default', options)).toContain('<boltArtifact');
  });
});
