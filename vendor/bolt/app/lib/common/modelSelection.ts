import type { ModelInfo } from '~/lib/modules/llm/types';

/**
 * A saved model can outlive the model currently activated in Apex. Once the
 * live list is available, pick the active entry (or the first available one)
 * so the picker does not advertise a model the bridge will not use.
 */
export function getStaleModelReplacement({
  model,
  providerName,
  modelList,
}: {
  model: string | undefined;
  providerName: string | undefined;
  modelList: ModelInfo[];
}): string | undefined {
  if (!providerName || modelList.length === 0) {
    return undefined;
  }

  const available = modelList.filter((entry) => entry.provider === providerName && entry.name);

  if (available.length === 0) {
    return undefined;
  }

  const active = available.find((entry) => entry.label.includes('Apex active'));

  if (!active || active.name === model) {
    return undefined;
  }

  return active.name;
}
