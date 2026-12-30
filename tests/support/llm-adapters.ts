import * as llmCore from "../../src/backend/core/llm/public";
import type { LlmSelector } from "../../src/backend/core/llm/LlmSelector";
import { createChatCompletionsAdapter } from "../../plugins/providers/src/backend/adapters";

/** The adapter of the providers plugin, built on the core sources under test. */
export const ChatCompletionsLlmService = createChatCompletionsAdapter(llmCore);

/** Registers it as the plugin does; returns the disposer. */
export function registerAdapters(selector: LlmSelector): () => void {
  return selector.registerAdapter("*", ChatCompletionsLlmService);
}
