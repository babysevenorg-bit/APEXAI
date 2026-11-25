/*
 * Apex local patch: the workbench reaches the Apex bridge through the
 * OpenAI-compatible adapter. Derive the dashboard origin from the same env
 * value so settings surfaces can link to Apex API Keys without storing keys
 * in the browser.
 */
const apexEnv = import.meta.env as Record<string, string | undefined>;

const bridgeBaseUrl = (apexEnv.OPENAI_LIKE_API_BASE_URL || 'http://localhost:3001/api/nvidia/v1').replace(/\/+$/, '');

export const APEX_BRIDGE_BASE_URL = bridgeBaseUrl;

export const APEX_DASHBOARD_URL = bridgeBaseUrl.replace(/\/api\/nvidia\/v1$/, '') || 'http://localhost:3001';

export const APEX_BRIDGE_PROVIDER = 'OpenAILike';

/** Upstream keeps the provider key as OpenAILike; users see Apex. */
export function getProviderDisplayName(name?: string): string {
  return name === APEX_BRIDGE_PROVIDER ? 'Apex' : name || '';
}
