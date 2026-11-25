import { describe, expect, it } from 'vitest';
import OpenAILikeProvider from './openai-like';

describe('OpenAILikeProvider Apex model cache', () => {
  it('never reuses cached models because the activated model can change', () => {
    const provider = new OpenAILikeProvider();
    provider.storeDynamicModels({}, [
      {
        name: 'old/active-model',
        label: 'old/active-model (Apex active)',
        provider: 'OpenAILike',
        maxTokenAllowed: 8000,
      },
    ]);

    expect(provider.getModelsFromCache({})).toBeNull();
  });
});
