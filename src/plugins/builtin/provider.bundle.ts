import "reflect-metadata";
import { collectLlmProviderContributions } from "../../shared/llm/decorators";
import { OpenAiLlmService } from "../../core/llm/OpenAiLlmService";
import type { BundleContext, HarnessBundle } from "../types";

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
