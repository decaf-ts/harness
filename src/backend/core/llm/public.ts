/**
 * @module harness/llm
 * @description Public LLM core contract (`@decaf-ts/harness/llm`)
 * @summary What an LLM adapter is built from: the service base class, the chat
 * completions client, the configuration resolver, the credential-reference
 * helpers, the errors, the channel of the live chunks and the name of the field that keeps signed reasoning. A plugin imports it with `import type` only and
 * receives the module at runtime as `BundleContext.llmCore`, so there is one
 * credential resolver and one environment state.
 */
export { BaseLlmService } from "./LlmService";
export { buildOpenAiRequestBody } from "./messages";
export { ChatCompletionsClient } from "./ChatCompletionsClient";
export { LLM_STREAM_CHANNEL } from "./constants";
export { resolveLlmConfig } from "./config";
export type {
  LlmChunkHandler,
  LlmProvider,
  LlmStreamChunk,
} from "./types";
export type {
  LlmClient,
  LlmClientStreamOptions,
  LlmRequest,
  LlmResponse,
  LlmServiceConfig,
} from "./interfaces";
export {
  LlmCallGate,
  type LlmCallCheck,
  type LlmCallInput,
  type LlmCallStop,
} from "./LlmCallGate";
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
export { PROVIDER_REPLAY_FIELD } from "../../../shared/session/models";

/**
 * @description Type of the module itself, as handed to plugins
 * @typedef LlmCore
 * @category Llm
 */
export type LlmCore = typeof import("./public");
