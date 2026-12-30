/**
 * @module shared/llm/models
 * @description Framework-free metadata of known models
 * @summary Context windows and reasoning efforts by id. It describes models; it
 * never registers a provider nor offers a model.
 * Pure TypeScript only: no `node:*`, no `@nestjs/*`, no `@angular/*`.
 */

/**
 * @description What is known of one model
 * @summary `contextWindow` is the model's advertised context size, used by the
 * token projections when a session reports one of these model ids.
 * @interface LlmCatalogModel
 * @category Llm
 */
export interface LlmCatalogModel {
  id: string;
  name: string;
  contextWindow: number;
}

/** Context window of both official models, as the official `/models` listing declares it. */
const OFFICIAL_CONTEXT_WINDOW = 1_048_576;

/**
 * @description Context windows of known models
 * @summary Read by the token projections when a session runs one of these ids on
 * a provider that declares no window. The list is frozen and feeds no provider.
 * @const LLM_MODEL_CATALOG
 * @category Llm
 */
export const LLM_MODEL_CATALOG: readonly LlmCatalogModel[] = Object.freeze([
  Object.freeze({
    id: "deepseek-flash",
    name: "DeepSeek-V4.1-Flash",
    contextWindow: OFFICIAL_CONTEXT_WINDOW,
  }),
  Object.freeze({
    id: "deepseek-v4-pro",
    name: "DeepSeek-V4-Pro",
    contextWindow: OFFICIAL_CONTEXT_WINDOW,
  }),
]);

/**
 * @description Reasoning efforts each provider accepts, by provider id
 * @summary Used only by a provider whose models bring no levels of their own: the server
 * validates against it and `GET /ai/providers` publishes it as `efforts`. Levels declared by
 * model replace it; a provider with neither takes no effort.
 * @const REASONING_EFFORTS
 * @category Llm
 */
export const REASONING_EFFORTS: Readonly<Record<string, readonly string[]>> =
  Object.freeze({
    deepseek: Object.freeze(["high", "max"]),
    openai: Object.freeze(["minimal", "low", "medium", "high"]),
  });

/**
 * @description Look up a catalog entry by model id
 * @param {string} [id] - the model identifier to find.
 * @returns {LlmCatalogModel | undefined} the catalog entry, or undefined when
 * the id is not part of the default catalog.
 * @function findCatalogModel
 * @category Llm
 */
export function findCatalogModel(
  id: string | null | undefined
): LlmCatalogModel | undefined {
  if (!id) return undefined;
  return LLM_MODEL_CATALOG.find((model) => model.id === id);
}
