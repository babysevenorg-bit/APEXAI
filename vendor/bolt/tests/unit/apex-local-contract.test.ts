import { describe, expect, it } from 'vitest';
import {
  DEFAULT_APEX_MODEL,
  inferProfile,
  maskApiKey,
  rankAutoCandidates,
  redactSecret,
  resolveChatCompletionModel,
} from '../../electron/main/utils/apex-local-contract';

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
    const models = [{ id: 'openrouter/free' }, { id: 'vendor/paid-model' }];
    expect(rankAutoCandidates('openrouter', models, false)[0]).toBe('openrouter/free');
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
});
