/*
 * Shared Apex provider contract for the web dashboard. The desktop workbench
 * keeps an equivalent copy under vendor/bolt; `provider-contract.spec.ts`
 * checks that both expose the same provider IDs and ranking behavior.
 *
 * These modules are server-safe: credentials are only handled by Next.js route
 * handlers, never serialized back to the browser except as masked previews.
 */

export {
  APEX_PROVIDER_DEFINITIONS,
  APEX_PROVIDER_IDS,
  isApexProviderId
} from "./apexLocalProviders";
export type {
  ApexApiStyle,
  ApexCredentialKind,
  ApexProviderDefinition,
  ApexProviderId
} from "./apexLocalProviders";

export { APEX_SECRET_ENV_KEYS, LOCAL_AGENT_IDS, isLocalAgentId } from "./apexLocalAgents";
export type {
  LocalAgentId,
  LocalAgentLoginResult,
  LocalAgentStatus,
  LocalAgentRunResult
} from "./apexLocalAgents";

export {
  apexCorsHeaders,
  DEFAULT_APEX_MODEL,
  isAllowedApexOrigin,
  rankAutoCandidates,
  resolveChatCompletionModel,
  validateAgentLoginInput,
  validateAgentRunInput,
  validateProviderCredentialInput,
  withApexCors
} from "./apexContract";
export {
  maskApiKey as maskApexApiKey,
  redactSecret as redactApexSecret
} from "./apexContract";
export type {
  AgentLoginValidation,
  AgentRunValidation,
  ModelProfileView as ApexModelProfileView,
  ProviderCredentialValidation,
  RawModel as ApexRawModel,
  ValidatedProviderCredential
} from "./apexContract";

export {
  chatWithProvider,
  fetchProviderModels,
  providerProbeText
} from "./apexProviderAdapters";
export type { ProviderCredential, ProviderCredential as ApexProviderCredential } from "./apexProviderAdapters";
