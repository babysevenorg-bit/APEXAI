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

  it('requires a truthful Supabase workflow and the dev bot token when nothing is connected', () => {
    const prompt = PromptLibrary.getPromptFromLibrary('default', { ...options, projectTools: true });

    expect(prompt).toContain('No cloud database is connected');
    expect(prompt).toContain('WebContainer cannot run the Supabase CLI, Docker, or a Postgres binary');
    expect(prompt).toContain('supabase/migrations/*.sql');
    expect(prompt).toContain('supabase/seed.sql');
    expect(prompt).toContain('@supabase/supabase-js');
    expect(prompt).toContain('SUPABASE_URL and SUPABASE_ANON_KEY');
    expect(prompt).toContain('http://localhost:54323');
    expect(prompt).toContain('apex_enable_local_database');
    expect(prompt).toContain('the kit is files only');
    expect(prompt).toContain('/api/bot/token');
    expect(prompt).toContain('swap the dev token');
    expect(prompt).toContain('Never expose a real nvapi- key');
    expect(prompt).not.toContain('install the Supabase CLI as a dev dependency');
  });

  it('retains the legacy prompt for builds without project tools', () => {
    expect(PromptLibrary.getPromptFromLibrary('default', options)).toContain('<boltArtifact');
  });
});
