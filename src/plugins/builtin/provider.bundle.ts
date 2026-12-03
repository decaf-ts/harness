import "reflect-metadata";
import { collectLlmProviderContributions } from "../../core/llm/decorators.js";
import { OpenAiLlmService } from "../../core/llm/OpenAiLlmService.js";
import type { BundleContext, HarnessBundle } from "../types.js";

const openaiContribution = (): ReturnType<
  typeof collectLlmProviderContributions
>[number] => {
  const [contribution] = collectLlmProviderContributions(OpenAiLlmService);
  if (!contribution) {
    throw new Error(
      "OpenAiLlmService is missing its @llmProvider contribution metadata"
    );
  }
  return contribution;
};

export const providerBundle: HarnessBundle = {
  name: "llm-provider",
  register(ctx: BundleContext): void {
    if (!ctx.registerLlmProvider) {
      throw new Error(
        "The harness server surface does not support LLM provider contributions"
      );
    }
    ctx.effect(ctx.registerLlmProvider(openaiContribution()));
  },
};
