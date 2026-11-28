import { APEX_GIT_ROUTES, type GitProviderId } from '~/lib/common/gitProviders';

/** Packaged Apex serves git credentials from Electron main. No token is kept in renderer state. */
export async function gitApiFetch(path: string, init?: RequestInit): Promise<Response> {
  return fetch(`/apex-api${path}`, { ...init, cache: 'no-store' });
}

export interface GitProviderStatus {
  provider: GitProviderId;
  label: string;
  host: string;
  configured: boolean;
  maskedToken: string | null;
  username: string | null;
  updatedAt: string | null;
  tokenScope: string;
  docsUrl: string;
}

export interface GitCloneResult {
  provider: GitProviderId;
  host: string;
  owner: string;
  repo: string;
  branch?: string;
  cloneUrl: string;
  webUrl: string;
  commit: string;
  files: Array<{ path: string; content: string }>;
  skipped: string[];
  credentialSource: 'user' | 'public';
}

async function readJson<T>(response: Response, fallbackMessage: string): Promise<T> {
  const payload = (await response.json().catch(() => ({}))) as T & { error?: string };

  if (!response.ok) {
    throw new Error(payload.error || fallbackMessage);
  }

  return payload;
}

export async function fetchGitStatuses(): Promise<GitProviderStatus[]> {
  const response = await gitApiFetch(APEX_GIT_ROUTES.status);
  const payload = await readJson<{ providers: GitProviderStatus[] }>(response, 'Git connector status is unavailable.');

  return payload.providers;
}

export async function saveGitCredential(
  provider: GitProviderId,
  token: string,
  username?: string,
): Promise<GitProviderStatus> {
  const response = await gitApiFetch(APEX_GIT_ROUTES.credentials, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ provider, token, ...(username ? { username } : {}) }),
  });

  const payload = await readJson<{ status: GitProviderStatus }>(response, 'Apex could not save that token.');

  return payload.status;
}

export async function deleteGitCredential(provider: GitProviderId): Promise<GitProviderStatus> {
  const response = await gitApiFetch(`${APEX_GIT_ROUTES.credentials}?provider=${encodeURIComponent(provider)}`, {
    method: 'DELETE',
  });

  const payload = await readJson<{ status: GitProviderStatus }>(response, 'Apex could not remove that token.');

  return payload.status;
}

export async function cloneGitRepository(input: { repoUrl: string; branch?: string }): Promise<GitCloneResult> {
  const response = await gitApiFetch(APEX_GIT_ROUTES.clone, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });

  return readJson<GitCloneResult>(response, 'Apex could not clone that repository.');
}
