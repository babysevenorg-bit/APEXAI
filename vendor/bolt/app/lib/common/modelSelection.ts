import type { ModelInfo } from '~/lib/modules/llm/types';

/**
 * A user's model choice is sticky. Only repair a selection that is no longer
 * available for the selected provider; the Apex-activated model is a fallback,
 * not an override. This keeps manual choices from snapping back to Laguna after
 * the live model list refreshes.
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

  if (model && available.some((entry) => entry.name === model)) {
    return undefined;
  }

  const active = available.find((entry) => entry.label.includes('Apex active'));

  return active?.name ?? available[0].name;
}
