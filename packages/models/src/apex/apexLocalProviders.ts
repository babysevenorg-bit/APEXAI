/*
 * Shared desktop-provider contract. Electron main and the renderer both import
 * this module so the Apex API Keys panel and the local proxy agree on IDs,
 * endpoints, and which credentials are allowed to leave the renderer.
 */

export type ApexProviderId =
  | 'nvidia'
  | 'openrouter'
  | 'anthropic'
  | 'cerebras'
  | 'cohere'
  | 'deepseek'
  | 'fireworks'
  | 'github'
  | 'google'
  | 'groq'
  | 'huggingface'
  | 'hyperbolic'
  | 'mistral'
  | 'moonshot'
  | 'openai'
  | 'perplexity'
  | 'together'
  | 'xai'
  | 'amazonbedrock'
  | 'openai-compatible';

export type ApexCredentialKind = 'apiKey' | 'aws';

export type ApexApiStyle = 'openai' | 'anthropic' | 'cohere' | 'bedrock';

export interface ApexProviderDefinition {
  id: ApexProviderId;
  label: string;
  shortLabel: string;
  defaultBaseUrl: string;
  keyPlaceholder: string;
  docsUrl: string;
  credentialKind: ApexCredentialKind;
  apiStyle: ApexApiStyle;

  /** Requires the user to supply an endpoint; used by the generic adapter. */
  baseUrlRequired?: boolean;
}

export const APEX_PROVIDER_IDS: readonly ApexProviderId[] = [
  'nvidia',
  'openrouter',
  'anthropic',
  'cerebras',
  'cohere',
  'deepseek',
  'fireworks',
  'github',
  'google',
  'groq',
  'huggingface',
  'hyperbolic',
  'mistral',
  'moonshot',
  'openai',
  'perplexity',
  'together',
  'xai',
  'amazonbedrock',
  'openai-compatible',
];

export const APEX_PROVIDER_DEFINITIONS: Record<ApexProviderId, ApexProviderDefinition> = {
  nvidia: {
    id: 'nvidia',
    label: 'NVIDIA NIM',
    shortLabel: 'NVIDIA',
    defaultBaseUrl: 'https://integrate.api.nvidia.com/v1',
    keyPlaceholder: 'nvapi-...',
    docsUrl: 'https://build.nvidia.com/settings/api-keys',
    credentialKind: 'apiKey',
    apiStyle: 'openai',
  },
  openrouter: {
    id: 'openrouter',
    label: 'OpenRouter',
    shortLabel: 'OpenRouter',
    defaultBaseUrl: 'https://openrouter.ai/api/v1',
    keyPlaceholder: 'sk-or-...',
    docsUrl: 'https://openrouter.ai/keys',
    credentialKind: 'apiKey',
    apiStyle: 'openai',
  },
  anthropic: {
    id: 'anthropic',
    label: 'Anthropic Claude',
    shortLabel: 'Anthropic',
    defaultBaseUrl: 'https://api.anthropic.com/v1',
    keyPlaceholder: 'sk-ant-...',
    docsUrl: 'https://console.anthropic.com/settings/keys',
    credentialKind: 'apiKey',
    apiStyle: 'anthropic',
  },
  cerebras: {
    id: 'cerebras',
    label: 'Cerebras',
    shortLabel: 'Cerebras',
    defaultBaseUrl: 'https://api.cerebras.ai/v1',
    keyPlaceholder: 'Cerebras API key',
    docsUrl: 'https://cloud.cerebras.ai/settings',
    credentialKind: 'apiKey',
    apiStyle: 'openai',
  },
  cohere: {
    id: 'cohere',
    label: 'Cohere',
    shortLabel: 'Cohere',
    defaultBaseUrl: 'https://api.cohere.com/v2',
    keyPlaceholder: 'Cohere API key',
    docsUrl: 'https://dashboard.cohere.com/api-keys',
    credentialKind: 'apiKey',
    apiStyle: 'cohere',
  },
  deepseek: {
    id: 'deepseek',
    label: 'DeepSeek',
    shortLabel: 'Deepseek',
    defaultBaseUrl: 'https://api.deepseek.com',
    keyPlaceholder: 'sk-...',
    docsUrl: 'https://platform.deepseek.com/api_keys',
    credentialKind: 'apiKey',
    apiStyle: 'openai',
  },
  fireworks: {
    id: 'fireworks',
    label: 'Fireworks AI',
    shortLabel: 'Fireworks',
    defaultBaseUrl: 'https://api.fireworks.ai/inference/v1',
    keyPlaceholder: 'Fireworks API key',
    docsUrl: 'https://fireworks.ai/account/api-keys',
    credentialKind: 'apiKey',
    apiStyle: 'openai',
  },
  github: {
    id: 'github',
    label: 'GitHub Models',
    shortLabel: 'GitHub',
    defaultBaseUrl: 'https://models.github.ai/inference',
    keyPlaceholder: 'github_pat_...',
    docsUrl: 'https://github.com/settings/tokens',
    credentialKind: 'apiKey',
    apiStyle: 'openai',
  },
  google: {
    id: 'google',
    label: 'Google Gemini',
    shortLabel: 'Google',
    defaultBaseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
    keyPlaceholder: 'Google AI Studio key',
    docsUrl: 'https://aistudio.google.com/app/apikey',
    credentialKind: 'apiKey',
    apiStyle: 'openai',
  },
  groq: {
    id: 'groq',
    label: 'Groq',
    shortLabel: 'Groq',
    defaultBaseUrl: 'https://api.groq.com/openai/v1',
    keyPlaceholder: 'gsk_...',
    docsUrl: 'https://console.groq.com/keys',
    credentialKind: 'apiKey',
    apiStyle: 'openai',
  },
  huggingface: {
    id: 'huggingface',
    label: 'Hugging Face Router',
    shortLabel: 'HuggingFace',
    defaultBaseUrl: 'https://router.huggingface.co/v1',
    keyPlaceholder: 'hf_...',
    docsUrl: 'https://huggingface.co/settings/tokens',
    credentialKind: 'apiKey',
    apiStyle: 'openai',
  },
  hyperbolic: {
    id: 'hyperbolic',
    label: 'Hyperbolic',
    shortLabel: 'Hyperbolic',
    defaultBaseUrl: 'https://api.hyperbolic.xyz/v1',
    keyPlaceholder: 'Hyperbolic API key',
    docsUrl: 'https://app.hyperbolic.xyz/settings/api-keys',
    credentialKind: 'apiKey',
    apiStyle: 'openai',
  },
  mistral: {
    id: 'mistral',
    label: 'Mistral AI',
    shortLabel: 'Mistral',
    defaultBaseUrl: 'https://api.mistral.ai/v1',
    keyPlaceholder: 'Mistral API key',
    docsUrl: 'https://console.mistral.ai/api-keys',
    credentialKind: 'apiKey',
    apiStyle: 'openai',
  },
  moonshot: {
    id: 'moonshot',
    label: 'Moonshot AI',
    shortLabel: 'Moonshot',
    defaultBaseUrl: 'https://api.moonshot.ai/v1',
    keyPlaceholder: 'sk-...',
    docsUrl: 'https://platform.moonshot.ai/console/api-keys',
    credentialKind: 'apiKey',
    apiStyle: 'openai',
  },
  openai: {
    id: 'openai',
    label: 'OpenAI',
    shortLabel: 'OpenAI',
    defaultBaseUrl: 'https://api.openai.com/v1',
    keyPlaceholder: 'sk-...',
    docsUrl: 'https://platform.openai.com/api-keys',
    credentialKind: 'apiKey',
    apiStyle: 'openai',
  },
  perplexity: {
    id: 'perplexity',
    label: 'Perplexity',
    shortLabel: 'Perplexity',
    defaultBaseUrl: 'https://api.perplexity.ai',
    keyPlaceholder: 'pplx-...',
    docsUrl: 'https://www.perplexity.ai/settings/api',
    credentialKind: 'apiKey',
    apiStyle: 'openai',
  },
  together: {
    id: 'together',
    label: 'Together AI',
    shortLabel: 'Together',
    defaultBaseUrl: 'https://api.together.xyz/v1',
    keyPlaceholder: 'Together API key',
    docsUrl: 'https://api.together.ai/settings/api-keys',
    credentialKind: 'apiKey',
    apiStyle: 'openai',
  },
  xai: {
    id: 'xai',
    label: 'xAI',
    shortLabel: 'xAI',
    defaultBaseUrl: 'https://api.x.ai/v1',
    keyPlaceholder: 'xai-...',
    docsUrl: 'https://console.x.ai/',
    credentialKind: 'apiKey',
    apiStyle: 'openai',
  },
  amazonbedrock: {
    id: 'amazonbedrock',
    label: 'Amazon Bedrock',
    shortLabel: 'AmazonBedrock',
    defaultBaseUrl: '',
    keyPlaceholder: 'AWS secret access key',
    docsUrl: 'https://docs.aws.amazon.com/bedrock/latest/userguide/security-iam.html',
    credentialKind: 'aws',
    apiStyle: 'bedrock',
  },
  'openai-compatible': {
    id: 'openai-compatible',
    label: 'OpenAI-compatible endpoint',
    shortLabel: 'Custom',
    defaultBaseUrl: 'https://api.openai.com/v1',
    keyPlaceholder: 'API key',
    docsUrl: 'https://platform.openai.com/docs/api-reference',
    credentialKind: 'apiKey',
    apiStyle: 'openai',
    baseUrlRequired: true,
  },
};

export function isApexProviderId(value: unknown): value is ApexProviderId {
  return typeof value === 'string' && (APEX_PROVIDER_IDS as readonly string[]).includes(value);
}
