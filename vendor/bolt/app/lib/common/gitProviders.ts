/*
 * Apex git provider contracts. This module is intentionally free of Node,
 * Electron, React, and `~` imports so the renderer, Electron main, and tests
 * use the same host allowlist and URL rules. It never contains a token.
 */

export const GIT_PROVIDER_IDS = ['github', 'gitlab', 'bitbucket'] as const;
export type GitProviderId = (typeof GIT_PROVIDER_IDS)[number];

export interface GitProviderDefinition {
  id: GitProviderId;
  label: string;
  host: string;
  apiBaseUrl: string;
  docsUrl: string;
  tokenScope: string;
  tokenHint: string;
}

export const GIT_PROVIDERS: Record<GitProviderId, GitProviderDefinition> = {
  github: {
    id: 'github',
    label: 'GitHub',
    host: 'github.com',
    apiBaseUrl: 'https://api.github.com',
    docsUrl:
      'https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/managing-your-personal-access-tokens',
    tokenScope: 'repo',
    tokenHint: 'Personal access token with repo access',
  },
  gitlab: {
    id: 'gitlab',
    label: 'GitLab',
    host: 'gitlab.com',
    apiBaseUrl: 'https://gitlab.com/api/v4',
    docsUrl: 'https://docs.gitlab.com/ee/user/profile/personal_access_tokens.html',
    tokenScope: 'read_repository',
    tokenHint: 'Personal access token with read_repository scope',
  },
  bitbucket: {
    id: 'bitbucket',
    label: 'Bitbucket',
    host: 'bitbucket.org',
    apiBaseUrl: 'https://api.bitbucket.org/2.0',
    docsUrl: 'https://support.atlassian.com/bitbucket-cloud/docs/access-tokens/',
    tokenScope: 'repository',
    tokenHint: 'Repository access token, or app password with username',
  },
};

export const APEX_GIT_ROUTES = {
  status: '/git/status',
  credentials: '/git/credentials',
  clone: '/git/clone',
} as const;

export const GIT_FILE_LIMITS = {
  maxFileBytes: 100 * 1024,
  maxTotalBytes: 500 * 1024,
} as const;

export interface GitRepoRef {
  provider: GitProviderId;
  host: string;
  owner: string;
  repo: string;
  branch?: string;
  cloneUrl: string;
  webUrl: string;
}

export function isGitProviderId(value: unknown): value is GitProviderId {
  return typeof value === 'string' && (GIT_PROVIDER_IDS as readonly string[]).includes(value);
}

function hostProvider(host: string): GitProviderId | null {
  for (const id of GIT_PROVIDER_IDS) {
    if (GIT_PROVIDERS[id].host === host) {
      return id;
    }
  }

  return null;
}

/** Parse an HTTPS repository URL from an allowlisted cloud provider. */
export function parseGitRepoUrl(input: string, expectedProvider?: GitProviderId): GitRepoRef | null {
  const value = input.trim();

  if (!value || value.includes('@') || /\s/.test(value)) {
    return null;
  }

  const withoutBranch = value.replace(/#.*$/, '');
  const branchMatch = /#([^?#]+)$/.exec(value);
  const branch = branchMatch?.[1]?.trim() || undefined;

  let parsed: URL;

  try {
    parsed = new URL(withoutBranch);
  } catch {
    return null;
  }

  if (parsed.protocol !== 'https:' || parsed.username || parsed.password || parsed.port) {
    return null;
  }

  const host = parsed.hostname.toLowerCase();
  const provider = hostProvider(host);

  if (!provider || (expectedProvider && provider !== expectedProvider)) {
    return null;
  }

  const segments = parsed.pathname
    .split('/')
    .filter(Boolean)
    .map((segment) => decodeURIComponent(segment))
    .map((segment) => segment.replace(/\.git$/i, ''));

  const minSegments = provider === 'gitlab' ? 2 : 2;
  const maxSegments = provider === 'gitlab' ? 32 : 2;

  if (segments.length < minSegments || segments.length > maxSegments) {
    return null;
  }

  if (!segments.every((segment) => /^[A-Za-z0-9][A-Za-z0-9._~-]*$/.test(segment))) {
    return null;
  }

  const owner = provider === 'gitlab' ? segments.slice(0, -1).join('/') : segments[0];
  const repo = segments[segments.length - 1];
  const cloneUrl = `https://${host}/${owner}/${repo}.git`;
  const webUrl = `https://${host}/${owner}/${repo}`;

  return { provider, host, owner, repo, ...(branch ? { branch } : {}), cloneUrl, webUrl };
}

/** Accepted file extensions for the review-first imported file artifact. */
export const GIT_TEXT_FILE_PATTERN =
  /\.(txt|md|mdx|astro|mjs|cjs|js|jsx|mts|cts|ts|tsx|json|html|htm|css|scss|less|yml|yaml|xml|svg|vue|svelte|graphql|sql|example|gitignore)$/i;

const GIT_EXTENSIONLESS_TEXT_FILE =
  /^(readme|license|licence|changelog|changes|authors|contributors|notice|dockerfile|makefile|gemfile|rakefile|procfile|jenkinsfile)$/i;

export function isImportableGitFile(filePath: string): boolean {
  const normalized = filePath.split('/').pop() ?? filePath;

  if (/^\.env(?:\..+)?$/i.test(normalized) && !/\.example$/i.test(normalized)) {
    return false;
  }

  return GIT_TEXT_FILE_PATTERN.test(normalized) || GIT_EXTENSIONLESS_TEXT_FILE.test(normalized);
}
