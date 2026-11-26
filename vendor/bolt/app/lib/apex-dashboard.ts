/*
 * Apex local patch: the workbench reaches Apex through the same-origin local
 * API served by Electron main. This removes the separate localhost:3001 origin
 * from the packaged app while keeping the internal OpenAILike provider name for
 * upstream compatibility.
 */
const apexEnv = import.meta.env as Record<string, string | undefined>;

function localApexOrigin(): string {
  if (typeof window !== 'undefined' && window.location?.origin) {
    return window.location.origin;
  }

  return 'http://localhost:5173';
}

const bridgeBaseUrl = (apexEnv.OPENAI_LIKE_API_BASE_URL || `${localApexOrigin()}/apex-api/nvidia/v1`).replace(
  /\/+$/,
  '',
);

export const APEX_BRIDGE_BASE_URL = bridgeBaseUrl;

export const APEX_DASHBOARD_URL = `${localApexOrigin()}/apex-api`;

export const APEX_BRIDGE_PROVIDER = 'OpenAILike';

/** Upstream keeps the provider key as OpenAILike; users see Apex. */
export function getProviderDisplayName(name?: string): string {
  return name === APEX_BRIDGE_PROVIDER ? 'Apex' : name || '';
}
