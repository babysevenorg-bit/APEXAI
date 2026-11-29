import type { LanguageModel } from 'ai';
import { APEX_BRIDGE_BASE_URL } from '~/lib/apex-dashboard';
import { BaseProvider, getOpenAILikeModel } from '~/lib/modules/llm/base-provider';
import type { ModelInfo } from '~/lib/modules/llm/types';
import type { IProviderSetting } from '~/types/model';
import { logger } from '~/utils/logger';

/*
 * APEX LOCAL BRIDGE PATCH
 * -----------------------
 * This is still Apex by Spyro Companies's MIT OpenAILike provider, with a small local-only
 * adapter: it points at Apex's same-origin local API served by Electron main. The API uses
 * the model activated in Apex API Keys (NVIDIA or OpenRouter). Real provider keys never
 * enter this repo, the browser, or this process — Apex injects them in the main process.
 */
const apexEnv = import.meta.env as Record<string, string | undefined>;

/*
 * The local bridge is same-origin and adds shared credentials in Electron main.
 * Keeping this a fixed sentinel prevents Vite from inlining a real provider key.
 */
const APEX_BRIDGE_KEY = 'apex-local-bridge';

interface OpenAIModelsResponse {
  data: Array<{ id: string }>;
}

interface ActiveBridgeModelResponse {
  active: boolean;
  model: string | null;
  label?: string | null;
}

export default class OpenAILikeProvider extends BaseProvider {
  name = 'OpenAILike';
  getApiKeyLink = undefined;

  config = {
    baseUrlKey: 'OPENAI_LIKE_API_BASE_URL',
    apiTokenKey: 'OPENAI_LIKE_API_KEY',
    modelsKey: 'OPENAI_LIKE_API_MODELS',
  };

  staticModels: ModelInfo[] = [];

  async getDynamicModels(
    apiKeys?: Record<string, string>,
    settings?: IProviderSetting,
    serverEnv: Record<string, string> = {},
  ): Promise<ModelInfo[]> {
    const { baseUrl, apiKey } = this.getProviderBaseUrlAndKey({
      apiKeys,
      providerSettings: settings,
      serverEnv,
      defaultBaseUrlKey: 'OPENAI_LIKE_API_BASE_URL',
      defaultApiTokenKey: 'OPENAI_LIKE_API_KEY',
    });

    const resolvedBaseUrl = APEX_BRIDGE_BASE_URL || baseUrl;
    const resolvedApiKey = APEX_BRIDGE_KEY || apiKey;

    /*
     * Apex: an explicit model list is faster and more reliable than a live
     * /models round trip, and it is already filtered to verified chat models.
     */
    const modelsEnv =
      apexEnv.OPENAI_LIKE_API_MODELS || serverEnv.OPENAI_LIKE_API_MODELS || settings?.OPENAI_LIKE_API_MODELS;

    const activeModel = await this._fetchActiveBridgeModel();

    if (modelsEnv) {
      return this._withActiveModel(this._parseModelsFromEnv(modelsEnv), activeModel);
    }

    if (!resolvedBaseUrl || !resolvedApiKey) {
      return this._withActiveModel([], activeModel);
    }

    try {
      const response = await fetch(`${resolvedBaseUrl}/models`, {
        headers: {
          Authorization: `Bearer ${resolvedApiKey}`,
        },
        signal: this.createTimeoutSignal(),
      });

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}: ${response.statusText}`);
      }

      const res = (await response.json()) as OpenAIModelsResponse;

      return this._withActiveModel(
        res.data.map((model) => ({
          name: model.id,
          label: model.id,
          provider: this.name,
          maxTokenAllowed: 8000,
        })),
        activeModel,
      );
    } catch (error) {
      logger.info(`${this.name}: Could not fetch /models endpoint, checking fallback env`, error);

      if (modelsEnv) {
        logger.info(`${this.name}: Using OPENAI_LIKE_API_MODELS fallback`);
        return this._withActiveModel(this._parseModelsFromEnv(modelsEnv), activeModel);
      }

      return this._withActiveModel([], activeModel);
    }
  }

  /** Ask the Apex bridge which model was activated in the dashboard. */
  private async _fetchActiveBridgeModel(): Promise<string | null> {
    try {
      const response = await fetch(`${APEX_BRIDGE_BASE_URL}/active`, {
        signal: this.createTimeoutSignal(5000),
        cache: 'no-store',
      });

      if (!response.ok) {
        return null;
      }

      const payload = (await response.json()) as ActiveBridgeModelResponse;

      return payload.active && typeof payload.model === 'string' && payload.model.trim() ? payload.model : null;
    } catch {
      return null;
    }
  }

  /*
   * Apex activation can change independently of provider settings and env vars.
   * Serving the base provider's cached list would leave the old activated model
   * in the picker after a user activates a different NVIDIA/OpenRouter model.
   */
  getModelsFromCache(options: {
    apiKeys?: Record<string, string>;
    providerSettings?: Record<string, IProviderSetting>;
    serverEnv?: Record<string, string>;
  }): ModelInfo[] | null {
    void options;

    return null;
  }

  /** Put the activated model first so it is visible and selected by default in the picker. */
  private _withActiveModel(models: ModelInfo[], activeModel: string | null): ModelInfo[] {
    if (!activeModel) {
      return models;
    }

    const existing = models.find((model) => model.name === activeModel);

    if (existing) {
      const labelled = existing.label.includes('Apex active')
        ? existing
        : { ...existing, label: `${existing.label} (Apex active)` };

      return [labelled, ...models.filter((model) => model.name !== activeModel)];
    }

    return [
      {
        name: activeModel,
        label: `${activeModel} (Apex active)`,
        provider: this.name,
        maxTokenAllowed: 8000,
      },
      ...models,
    ];
  }

  /**
   * Parse OPENAI_LIKE_API_MODELS environment variable
   * Format: path/to/model1:limit;path/to/model2:limit;path/to/model3:limit
   */
  private _parseModelsFromEnv(modelsEnv: string): ModelInfo[] {
    if (!modelsEnv) {
      return [];
    }

    try {
      const models: ModelInfo[] = [];
      const modelEntries = modelsEnv.split(';');

      for (const entry of modelEntries) {
        const trimmedEntry = entry.trim();

        if (!trimmedEntry) {
          continue;
        }

        const separator = trimmedEntry.lastIndexOf(':');
        const tail = separator === -1 ? '' : trimmedEntry.slice(separator + 1).trim();
        const hasNumericLimit = tail.length > 0 && /^\d+$/.test(tail);
        const modelPath = hasNumericLimit ? trimmedEntry.slice(0, separator) : trimmedEntry;
        const limit = hasNumericLimit ? parseInt(tail, 10) : 8000;
        const modelName = modelPath.trim();

        if (!modelName) {
          continue;
        }

        // Generate a readable label from the model path
        const label = this._generateModelLabel(modelName);

        models.push({
          name: modelName,
          label,
          provider: this.name,
          maxTokenAllowed: limit,
        });
      }

      logger.info(`${this.name}: Parsed ${models.length} models from env`);

      return models;
    } catch (error) {
      logger.error(`${this.name}: Error parsing OPENAI_LIKE_API_MODELS:`, error);
      return [];
    }
  }

  /**
   * Generate a readable label from a model path
   */
  private _generateModelLabel(modelPath: string): string {
    // Extract the last part of the path and clean it up
    const parts = modelPath.split('/');
    const lastPart = parts[parts.length - 1];

    // Remove common prefixes and clean up the name
    let label = lastPart
      .replace(/^accounts\//, '')
      .replace(/^fireworks\/models\//, '')
      .replace(/^models\//, '')
      // Capitalize first letter of each word
      .replace(/\b\w/g, (l) => l.toUpperCase())
      // Replace spaces with hyphens for a cleaner look
      .replace(/\s+/g, '-');

    // Add provider suffix if not already present
    if (!label.includes('Fireworks') && !label.includes('OpenAI')) {
      label += ' (OpenAI Compatible)';
    }

    return label;
  }

  getModelInstance(options: {
    model: string;
    serverEnv: Env;
    apiKeys?: Record<string, string>;
    providerSettings?: Record<string, IProviderSetting>;
  }): LanguageModel {
    const { model, serverEnv, apiKeys, providerSettings } = options;
    const envRecord = this.convertEnvToRecord(serverEnv);

    const { baseUrl, apiKey } = this.getProviderBaseUrlAndKey({
      apiKeys,
      providerSettings: providerSettings?.[this.name],
      serverEnv: envRecord,
      defaultBaseUrlKey: 'OPENAI_LIKE_API_BASE_URL',
      defaultApiTokenKey: 'OPENAI_LIKE_API_KEY',
    });

    if (!baseUrl && !APEX_BRIDGE_BASE_URL) {
      throw new Error(`Missing configuration for ${this.name} provider`);
    }

    return getOpenAILikeModel(APEX_BRIDGE_BASE_URL || baseUrl!, APEX_BRIDGE_KEY || apiKey, model);
  }
}
