import * as llmCore from "../../src/core/llm/public";
import type { LlmSelector } from "../../src/core/llm/LlmSelector";
import { createProviderAdapters } from "../../plugins/providers/src/backend/adapters";

/** The adapters of the providers plugin, built on the core sources under test. */
export const { DeepSeekLlmService, OpenAiCompatibleLlmService } =
  createProviderAdapters(llmCore);

/** Registers them as the plugin does; returns the disposer. */
export function registerAdapters(selector: LlmSelector): () => void {
  const disposers = [
    selector.registerAdapter("*", OpenAiCompatibleLlmService),
    selector.registerAdapter("deepseek", DeepSeekLlmService),
  ];
  return () => disposers.forEach((dispose) => dispose());
}
