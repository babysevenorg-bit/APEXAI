import { afterEach, describe, expect, it, vi } from 'vitest';
import OpenAILikeProvider from './openai-like';

afterEach(() => {
  vi.unstubAllGlobals();
});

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

  it('marks an already-listed activated model as Apex active', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      if (String(input).endsWith('/active')) {
        return new Response(JSON.stringify({ active: true, model: 'poolside/laguna-xs-2.1' }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }

      throw new Error('Unexpected model fetch');
    });

    vi.stubGlobal('fetch', fetchMock);

    const provider = new OpenAILikeProvider();

    const models = await provider.getDynamicModels(
      {},
      {},
      {
        OPENAI_LIKE_API_MODELS: 'poolside/laguna-xs-2.1:8000;nvidia/nemotron-3-ultra-550b-a55b:8000',
      },
    );

    expect(models[0]).toMatchObject({ name: 'poolside/laguna-xs-2.1' });
    expect(models[0].label).toContain('(Apex active)');
  });
});
