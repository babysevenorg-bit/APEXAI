import { describe, expect, it } from 'vitest';
import { getStaleModelReplacement } from './modelSelection';
import type { ModelInfo } from '~/lib/modules/llm/types';

const model = (name: string, label = name): ModelInfo => ({
  name,
  label,
  provider: 'OpenAILike',
  maxTokenAllowed: 8000,
});

describe('getStaleModelReplacement', () => {
  it('keeps a model that is still available', () => {
    expect(
      getStaleModelReplacement({
        model: 'poolside/laguna-xs-2.1',
        providerName: 'OpenAILike',
        modelList: [model('poolside/laguna-xs-2.1')],
      }),
    ).toBeUndefined();
  });

  it('keeps a manual choice even when another model is Apex active', () => {
    expect(
      getStaleModelReplacement({
        model: 'nvidia/nemotron-3-ultra-550b-a55b',
        providerName: 'OpenAILike',
        modelList: [
          model('nvidia/nemotron-3-ultra-550b-a55b', 'Nemotron-3-Ultra-550b-A55b (OpenAI Compatible)'),
          model('poolside/laguna-xs-2.1', 'Laguna-Xs-2.1 (OpenAI Compatible) (Apex active)'),
        ],
      }),
    ).toBeUndefined();
  });

  it('prefers the Apex active entry when the saved model is stale', () => {
    expect(
      getStaleModelReplacement({
        model: 'Nemotron-3-Ultra-550b-A55b (OpenAI Compatible)',
        providerName: 'OpenAILike',
        modelList: [model('other-model'), model('poolside/laguna-xs-2.1', 'poolside/laguna-xs-2.1 (Apex active)')],
      }),
    ).toBe('poolside/laguna-xs-2.1');
  });

  it('falls back to the first available model when no active entry is listed', () => {
    expect(
      getStaleModelReplacement({
        model: 'retired-model',
        providerName: 'OpenAILike',
        modelList: [model('fresh-one'), model('fresh-two')],
      }),
    ).toBe('fresh-one');
  });

  it('waits for a populated list and ignores other providers', () => {
    expect(
      getStaleModelReplacement({ model: 'stale', providerName: undefined, modelList: [model('fresh')] }),
    ).toBeUndefined();
    expect(
      getStaleModelReplacement({
        model: 'stale',
        providerName: 'OpenAILike',
        modelList: [{ ...model('fresh'), provider: 'Anthropic' }],
      }),
    ).toBeUndefined();
  });
});
