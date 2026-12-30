/**
 * @module harness-workspaces/ui/helpers/model-choice
 * @description Which model a conversation starts with.
 */
import type { IModelRoute } from '@decaf-ts/harness/shared';
import type { AgentChatModel } from '@decaf-ts/harness-chat/shared';

/** The offered model of a provider and id, or `null`. */
export function findModel(
  models: readonly AgentChatModel[],
  route: IModelRoute | null | undefined
): AgentChatModel | null {
  if (!route) return null;
  return models.find((entry) => entry.providerId === route.provider && entry.id === route.model) ?? null;
}

/**
 * @description The model a provider change goes to
 * @param {AgentChatModel[]} models - the offered models, in the order of preference.
 * @param {string} providerId - the chosen provider.
 * @param {string} [last] - the last model used of that provider.
 * @return {AgentChatModel | null} the last one used when still offered, else the first of the provider.
 */
export function modelOfProvider(
  models: readonly AgentChatModel[],
  providerId: string,
  last?: string
): AgentChatModel | null {
  return (
    (last ? findModel(models, { provider: providerId, model: last }) : null) ??
    models.find((entry) => entry.providerId === providerId) ??
    null
  );
}

/** What is known about a conversation when its model is chosen. */
export interface IModelMemory {
  /** Route of the last run of an existing conversation. */
  used?: IModelRoute | null;
  /** Default of the project that holds the workspace folder. */
  project?: IModelRoute | null;
  /** Last route used in the workspace. */
  workspace?: IModelRoute | null;
  /** Default of Settings, Workspace. */
  saved?: IModelRoute | null;
}

/**
 * @description The model a conversation starts with
 * @summary The remembered route is the one of the conversation, else of the project, else of the workspace,
 * else the saved default. A project route that is not offered is ignored. When the remembered route is
 * not offered: the first model of its provider, then the saved default, then the first.
 * @param {AgentChatModel[]} models - the offered models, in the order of preference.
 * @param {IModelMemory} memory - what is remembered.
 * @return {AgentChatModel | null} the model, or `null` when none is offered.
 */
export function startingModel(
  models: readonly AgentChatModel[],
  memory: IModelMemory
): AgentChatModel | null {
  const { used, workspace, saved } = memory;
  const project = findModel(models, memory.project) ? memory.project : null;
  const remembered = used ?? project ?? workspace ?? saved;
  return (
    findModel(models, remembered) ??
    (remembered ? modelOfProvider(models, remembered.provider) : null) ??
    findModel(models, saved) ??
    models[0] ??
    null
  );
}
