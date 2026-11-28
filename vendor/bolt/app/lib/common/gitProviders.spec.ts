import { describe, expect, it } from 'vitest';
import { APEX_GIT_ROUTES, isImportableGitFile, parseGitRepoUrl } from './gitProviders';

describe('git provider contracts', () => {
  it('parses public HTTPS URLs for all three providers', () => {
    expect(parseGitRepoUrl('https://github.com/spyro-companies/apex.git')).toMatchObject({
      provider: 'github',
      host: 'github.com',
      owner: 'spyro-companies',
      repo: 'apex',
      cloneUrl: 'https://github.com/spyro-companies/apex.git',
    });
    expect(parseGitRepoUrl('https://gitlab.com/group/subgroup/project')).toMatchObject({
      provider: 'gitlab',
      owner: 'group/subgroup',
      repo: 'project',
    });
    expect(parseGitRepoUrl('https://bitbucket.org/team/app#main')).toMatchObject({
      provider: 'bitbucket',
      repo: 'app',
      branch: 'main',
    });
  });

  it('rejects non-HTTPS, credential-bearing, and unlisted hosts', () => {
    expect(parseGitRepoUrl('http://github.com/owner/repo')).toBeNull();
    expect(parseGitRepoUrl('https://user@github.com/owner/repo')).toBeNull();
    expect(parseGitRepoUrl('https://evil.example/owner/repo')).toBeNull();
    expect(parseGitRepoUrl('https://github.com/owner/repo', 'gitlab')).toBeNull();
  });

  it('keeps only reviewable text files out of imported artifacts', () => {
    expect(isImportableGitFile('src/app.tsx')).toBe(true);
    expect(isImportableGitFile('README.md')).toBe(true);
    expect(isImportableGitFile('README')).toBe(true);
    expect(isImportableGitFile('LICENSE')).toBe(true);
    expect(isImportableGitFile('.env.example')).toBe(true);
    expect(isImportableGitFile('.env.local')).toBe(false);
    expect(isImportableGitFile('assets/logo.png')).toBe(false);
  });

  it('exposes only Apex API paths', () => {
    expect(Object.values(APEX_GIT_ROUTES).every((route) => route.startsWith('/git/'))).toBe(true);
  });
});
