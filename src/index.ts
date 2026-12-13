/**
 * @module harness
 * @description Client-server AI harness built on decaf-ts
 * @summary Aggregates the framework-free core runtime, the for-nest server
 * surface, and the for-angular client so the package has a single documentation
 * entrypoint. Implementations live under `core/`, `server/`, `client/`, and
 * `plugins/`. The LLM provider decoration surface is re-exported here so plugin
 * packages can annotate provider services without importing harness internals.
 */
export {
  llmProvider,
  collectLlmProviderContributions,
  isLlmProviderDecorated,
  LLM_PROVIDER_CONTRIBUTION_KIND,
  type LlmProviderContribution,
  type LlmProviderDescriptor,
  type LlmProviderOptions,
  type LlmProviderServiceConstructor,
  type LlmProviderSettingField,
  type LlmProviderSettingFieldType,
  type LlmProviderSettingOption,
  type LlmProviderSettings,
} from "./core/llm/decorators";

export * from "./core/task/index";
export * from "./core/project/index";
export * from "./core/scoping/index";
export * from "./core/board/index";
export * from "./core/devops/index";
export * from "./core/ai/index";
export * from "./core/session/turnTracking";
export * from "./core/session/sessionData";
export * from "./core/cost/index";
export * from "./core/workflow/index";
export * from "./core/studio/index";
export * from "./core/hierarchy/index";
export * from "./core/agentic/index";
