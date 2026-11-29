import { describe, expect, it } from 'vitest';
import {
  DEFAULT_APEX_MODEL,
  PROVIDER_DEFINITIONS,
  PROVIDER_IDS,
  inferProfile,
  isAllowedApexOrigin,
  isProviderId,
  maskApiKey,
  rankAutoCandidates,
  redactSecret,
  resolveChatCompletionModel,
  validateAgentRunInput,
  validateAgentWorkspaceInput,
  validateProviderCredentialInput,
  withApexCors,
} from '../../electron/main/utils/apex-local-contract';
import { APEX_SECRET_ENV_KEYS, isLocalAgentId, LOCAL_AGENT_IDS } from '../../app/lib/common/apexLocalAgents';

describe('Apex local API contracts', () => {
  it('masks keys without exposing the full value', () => {
    expect(maskApiKey('abc')).toBe('ab••••');
    expect(maskApiKey('nvapi-1234567890')).toBe('nvapi-1••••7890');
  });

  it('redacts secrets from upstream errors', () => {
    const secret = 'nvapi-secret-value';
    expect(redactSecret(`failed for ${secret}`, [secret])).toBe('failed for [redacted]');
  });

  it('marks non-chat models as unusable', () => {
    const profile = inferProfile({ id: 'nvidia/embed-gemma-3b', owned_by: 'nvidia' });

    expect(profile.usable).toBe(false);
    expect(profile.rejectReason).toContain('embed');
  });

  it('prefers the known working model for the shared NVIDIA key', () => {
    const models = [{ id: 'z-vendor/model-1b' }, { id: DEFAULT_APEX_MODEL }, { id: 'meta/muse-glimmer-30b' }];
    const candidates = rankAutoCandidates('nvidia', models, true);

    expect(candidates[0]).toBe(DEFAULT_APEX_MODEL);
    expect(candidates).toContain('meta/muse-glimmer-30b');
  });

  it('prefers free OpenRouter models', () => {
    const models = [
      { id: 'vendor/paid-model' },
      { id: 'vendor/model:free' },
      { id: 'openrouter/free' },
    ];
    expect(rankAutoCandidates('openrouter', models, false)).toEqual([
      'openrouter/free',
      'vendor/model:free',
      'vendor/paid-model',
    ]);
  });

  it('honors a user-chosen model while keeping the shared NVIDIA allowlist', () => {
    const verified = ['poolside/laguna-xs-2.1', 'nvidia/nemotron-3-ultra-550b-a55b'];

    expect(
      resolveChatCompletionModel({
        activeProvider: 'nvidia',
        activeSource: 'apex',
        activeModel: 'poolside/laguna-xs-2.1',
        requestedModel: 'nvidia/nemotron-3-ultra-550b-a55b',
        verifiedModelIds: verified,
      }),
    ).toBe('nvidia/nemotron-3-ultra-550b-a55b');

    expect(
      resolveChatCompletionModel({
        activeProvider: 'nvidia',
        activeSource: 'apex',
        activeModel: 'poolside/laguna-xs-2.1',
        requestedModel: 'unverified/model',
        verifiedModelIds: verified,
      }),
    ).toBe('poolside/laguna-xs-2.1');
  });

  it('honors a model chosen against a user-owned active credential', () => {
    expect(
      resolveChatCompletionModel({
        activeProvider: 'openrouter',
        activeSource: 'user',
        activeModel: 'openrouter/active',
        requestedModel: 'openrouter/chosen',
        verifiedModelIds: [],
      }),
    ).toBe('openrouter/chosen');
  });

  it('accepts every requested provider and keeps Bedrock on AWS credentials', () => {
    const expected = [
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
      'openrouter',
      'perplexity',
      'together',
      'xai',
      'amazonbedrock',
    ];

    for (const provider of expected) {
      expect(isProviderId(provider)).toBe(true);
      expect(PROVIDER_IDS).toContain(provider);
    }

    expect(PROVIDER_DEFINITIONS.amazonbedrock.credentialKind).toBe('aws');
    expect(PROVIDER_DEFINITIONS.amazonbedrock.apiStyle).toBe('bedrock');
    expect(isProviderId('unknown-provider')).toBe(false);
  });

  it('ranks known chat families ahead of unrelated catalog models', () => {
    const models = [{ id: 'vendor/random-model' }, { id: 'claude-3-5-sonnet-latest' }];
    expect(rankAutoCandidates('anthropic', models, false)[0]).toBe('claude-3-5-sonnet-latest');
  });

  it('rejects unapproved browser origins for the local API', () => {
    expect(isAllowedApexOrigin('http://localhost:5173')).toBe(true);
    expect(isAllowedApexOrigin('file://')).toBe(true);
    expect(isAllowedApexOrigin('https://evil.example')).toBe(false);
    expect(isAllowedApexOrigin('https://trusted.example', 'https://trusted.example')).toBe(true);
  });

  it('overrides permissive adapter CORS headers without consuming response bodies', async () => {
    const sse = 'data: {"choices":[]}\n\ndata: [DONE]\n\n';
    const wrapped = withApexCors(
      new Response(sse, {
        status: 200,
        headers: { 'access-control-allow-origin': '*', 'content-type': 'text/event-stream' },
      }),
      'http://localhost:5173',
    );

    expect(wrapped.headers.get('access-control-allow-origin')).toBe('http://localhost:5173');
    expect(wrapped.headers.get('vary')).toBe('Origin');
    expect(wrapped.headers.get('content-type')).toBe('text/event-stream');
    await expect(wrapped.text()).resolves.toBe(sse);

    const options = withApexCors(
      new Response(null, { status: 204, headers: { 'access-control-allow-origin': '*' } }),
      'file://',
    );
    expect(options.status).toBe(204);
    expect(options.body).toBeNull();
    expect(options.headers.get('access-control-allow-origin')).toBe('file://');
  });

  it('only allows fixed local coding-agent adapters', () => {
    expect(LOCAL_AGENT_IDS).toEqual(['codex', 'claude-code', 'gemini-cli']);
    expect(isLocalAgentId('claude-code')).toBe(true);
    expect(isLocalAgentId('rm -rf /')).toBe(false);

    for (const key of [
      'NVIDIA_API_KEY',
      'OPENAI_API_KEY',
      'ANTHROPIC_API_KEY',
      'AWS_ACCESS_KEY_ID',
      'AWS_SECRET_ACCESS_KEY',
      'AWS_SESSION_TOKEN',
      'GITHUB_ACCESS_TOKEN',
      'VITE_SUPABASE_ACCESS_TOKEN',
      'NETLIFY_TOKEN',
      'APP_KEY_SECRET',
    ]) {
      expect(APEX_SECRET_ENV_KEYS).toContain(key);
    }
  });

  it('validates provider credentials without accepting unknown providers', () => {
    expect(validateProviderCredentialInput({ provider: 'unknown', apiKey: 'test-key' }).ok).toBe(false);
    expect(validateProviderCredentialInput({ provider: 'openrouter' }).ok).toBe(false);

    const custom = validateProviderCredentialInput({ provider: 'openai-compatible', apiKey: 'test-key' });
    expect(custom.ok).toBe(false);
    if (!custom.ok) expect(custom.error).toContain('base URL');

    const accepted = validateProviderCredentialInput({
      provider: 'openrouter',
      apiKey: 'test-openrouter-key',
      baseUrl: 'https://openrouter.ai/api/v1/',
    });

    expect(accepted.ok).toBe(true);
    if (accepted.ok) {
      expect(accepted.value.baseUrl).toBe('https://openrouter.ai/api/v1');
      expect(accepted.value.maskedApiKey).not.toContain('test-openrouter-key');
    }
  });

  it('requires full AWS credentials for Amazon Bedrock and masks the access key', () => {
    const missing = validateProviderCredentialInput({
      provider: 'amazonbedrock',
      region: 'us-east-1',
      accessKeyId: 'AKIATESTVALUE',
    });
    expect(missing.ok).toBe(false);

    const accepted = validateProviderCredentialInput({
      provider: 'amazonbedrock',
      region: 'us-east-1',
      accessKeyId: 'AKIATESTVALUE',
      secretAccessKey: 'bedrock-secret-value',
      sessionToken: 'optional-session-token',
    });

    expect(accepted.ok).toBe(true);
    if (accepted.ok) {
      expect(accepted.value.credentialKind).toBe('aws');
      expect(accepted.value.secrets).toContain('bedrock-secret-value');
      expect(accepted.value.maskedApiKey).not.toContain('AKIATESTVALUE');
    }
  });

  it('gates local agent runs behind explicit approval and a fixed adapter', () => {
    expect(validateAgentRunInput({ agent: 'rm -rf /', prompt: 'go', confirmed: true }).ok).toBe(false);
    expect(validateAgentRunInput({ agent: 'codex', prompt: 'go' }).ok).toBe(false);

    const missingApproval = validateAgentRunInput({ agent: 'codex', prompt: 'go', confirmed: false });
    expect(missingApproval.ok).toBe(false);
    if (!missingApproval.ok) expect(missingApproval.status).toBe(403);

    expect(validateAgentRunInput({ agent: 'gemini-cli', prompt: 'go', confirmed: true })).toEqual({
      ok: true,
      agent: 'gemini-cli',
      prompt: 'go',
      allowCommands: false,
    });
    expect(
      validateAgentRunInput({ agent: 'codex', prompt: 'go', confirmed: true, allowCommands: true }),
    ).toMatchObject({ ok: true, allowCommands: true });
    expect(
      validateAgentRunInput({ agent: 'claude-code', prompt: 'go', confirmed: true, allowCommands: true }),
    ).toMatchObject({ ok: true, allowCommands: false });
  });

  it('accepts only text files when sharing the Apex workspace with an agent', () => {
    expect(validateAgentWorkspaceInput({}).ok).toBe(false);
    expect(validateAgentWorkspaceInput({ files: [] }).ok).toBe(false);
    expect(validateAgentWorkspaceInput({ files: {} })).toEqual({ ok: true, files: {} });

    const accepted = validateAgentWorkspaceInput({
      files: { 'src/App.tsx': 'export default null;', 'README.md': null },
    });

    expect(accepted.ok).toBe(true);
    if (accepted.ok) {
      expect(accepted.files).toEqual({ 'src/App.tsx': 'export default null;' });
    }
  });
});
