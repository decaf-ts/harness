import type { AgentChatModel } from './types.js';

/** Identity of a model in a list: two providers may offer the same model id. */
export function modelKey(model: Pick<AgentChatModel, 'id' | 'providerId' | 'provider'>): string {
  return `${model.providerId ?? model.provider ?? ''}/${model.id}`;
}
