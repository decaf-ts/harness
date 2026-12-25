/**
 * @module harness/llm
 * @description Public LLM core contract (`@decaf-ts/harness/llm`)
 * @summary What an LLM adapter is built from: the service base class, the chat
 * completions client, the configuration resolver, the credential-reference
 * helpers, the errors, the channel of the live chunks and the name of the field that keeps signed reasoning, plus the core helpers a plugin reuses
 * (`childEnvironment` and its allowlist for a command of the agent). A plugin
 * imports it with `import type` only and receives the module at runtime as
 * `BundleContext.llmCore`, so there is one credential resolver, one environment
 * state and one child environment builder.
 */
export {
  BaseLlmService,
  buildOpenAiRequestBody,
  ChatCompletionsClient,
  LLM_STREAM_CHANNEL,
  resolveLlmConfig,
  type LlmChunkHandler,
  type LlmClient,
  type LlmClientStreamOptions,
  type LlmProvider,
  type LlmRequest,
  type LlmResponse,
  type LlmServiceConfig,
  type LlmStreamChunk,
} from "./LlmService";
export {
  containsCredentialReference,
  extractCredentialReferences,
  LlmCredentialError,
  type LlmCredentialResolver,
  type LlmCredentialScope,
} from "../credentials";
export { LlmServiceError } from "../../../shared/errors";
export { realTarget } from "../tools/FileSystemService";
export { assertSandboxWrite, isSandboxData } from "../tools/sandboxWrite";
export { shownPath } from "../tools/shownPath";
export {
  childEnvironment,
  DEFAULT_SHELL_ENV_ALLOWLIST,
  isolatedEnvironment,
  type ChildEnvironmentOptions,
} from "../tools/childEnvironment";
export { PROVIDER_REPLAY_FIELD } from "../../../shared/session/models";

/**
 * @description Type of the module itself, as handed to plugins
 * @typedef LlmCore
 * @category Llm
 */
export type LlmCore = typeof import("./public");
