/**
 * @module harness-chat/ui/services/model-catalog
 * @description Flattens the provider catalogue into the selector model list.
 * @summary Shared by the chat composer, Prompt Studio and the Workspace page so every picker
 * offers the same models in the same order.
 */
import type { LlmProviderDescriptor } from '@decaf-ts/harness/shared';
import type { AgentChatModel, AgentChatModelReasoning } from '../../shared/types';

/** The reasoning row of the selector for the efforts a provider offers; "provider default" comes first. */
function reasoningOf(efforts: readonly string[] | undefined): AgentChatModelReasoning | undefined {
  if (!efforts?.length) return undefined;
  return { efforts: efforts.map((id) => ({ id, name: id.charAt(0).toUpperCase() + id.slice(1) })) };
}

/**
 * Flattens the provider catalogue into the selector model list.
 * @summary Stable-orders the active provider (`active === true`) first; inside a provider the order is
 * the order of preference. A model is identified by provider and id. Its efforts are its own, or the
 * ones of its provider.
 */
export function modelsOf(providers: LlmProviderDescriptor[]): AgentChatModel[] {
  const seen = new Set<string>();
  const models: AgentChatModel[] = [];
  const ordered = [...providers].sort(
    (left, right) => Number(right.active === true) - Number(left.active === true)
  );
  for (const provider of ordered) {
    const group = provider.label ?? provider.id;
    const fastModels = provider.fastModels ?? [];
    for (const model of provider.models ?? []) {
      const key = `${provider.id}/${model}`;
      if (!model || seen.has(key)) continue;
      seen.add(key);
      const own = provider.modelCapabilities?.[model];
      const reasoning = reasoningOf(own?.efforts ?? provider.efforts);
      models.push({
        id: model,
        name: model,
        provider: group,
        providerId: provider.id,
        ...(provider.baseUrl ? { baseUrl: provider.baseUrl } : {}),
        supportsFast: fastModels.includes(model),
        ...(provider.defaultModel === model ? { isDefault: true } : {}),
        ...(provider.description ? { description: provider.description } : {}),
        ...(reasoning ? { reasoning } : {}),
        ...(own?.vision !== undefined ? { vision: own.vision } : {}),
        ...(own?.contextWindow ? { contextWindow: own.contextWindow } : {}),
      });
    }
  }
  return models;
}
