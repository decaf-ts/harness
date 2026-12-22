/**
 * @module shared/llm/models
 * @description Framework-free catalog of the models the harness offers by default
 * @summary Shared by the core LLM selector, the server defaults, and the Angular
 * settings surface so provider model ids and display names are declared once.
 * Pure TypeScript only: no `node:*`, no `@nestjs/*`, no `@angular/*`.
 */

/**
 * @description One model offered by the default provider catalog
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
 * @description Default DeepSeek model catalog
 * @summary Mirrors the upstream `llm-deepseek` catalog verbatim: `deepseek-flash`
 * is the default agent model and `deepseek-v4-pro` the quality-critical route.
 * The catalog is frozen; deployments change the selected model through
 * configuration instead of mutating the list.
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
 * @description Default model id per first-class provider
 * @summary `deepseek` defaults to the flash model; `custom` is an arbitrary
 * OpenAI-compatible endpoint with no catalogue default and requires
 * `HARNESS__LLM__MODEL`; `mock` keeps its deterministic offline model in the
 * core service.
 * @const DEFAULT_MODEL_FOR
 * @category Llm
 */
export const DEFAULT_MODEL_FOR: Readonly<Record<string, string>> = Object.freeze(
  {
    deepseek: "deepseek-flash",
  }
);

/**
 * @description Reasoning efforts each provider accepts, by provider id
 * @summary The one list the server validates against and the composer offers
 * (`efforts` of `GET /ai/providers`). A provider not listed takes no effort.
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
