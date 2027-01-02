import "reflect-metadata";
import { describe, it, expect } from "vitest";
import { buildOpenAiRequestBody } from "../../../../src/backend/core/llm/messages";
import { parseOpenAiFrame, responseFromStream } from "../../../../src/backend/core/llm/stream";
import { type LlmUsage } from "../../../../src/backend/core/llm/interfaces";
import { resolveLlmConfig } from "../../../../src/backend/core/llm/config";

const config = resolveLlmConfig("openai", { model: "gpt-5", apiKey: "key" });

function usageOf(frame: Record<string, unknown>): LlmUsage {
  const state: Parameters<typeof parseOpenAiFrame>[1] = {
    text: "",
    reasoning: "",
    toolCalls: new Map(),
    usage: { inputTokens: 0, outputTokens: 0 },
    finishReason: "stop",
    logprobs: [],
    settled: false,
  };
  parseOpenAiFrame(JSON.stringify(frame), state);
  parseOpenAiFrame(JSON.stringify(frame), state);
  return responseFromStream(state).usage;
}

describe("fast mode on the openai-completions wire", () => {
  it("sends service_tier priority only when fastMode is true", () => {
    const request = {
      messages: [{ id: "u1", role: "user" as const, content: "hi" }],
    };
    expect(buildOpenAiRequestBody(config, { ...request, fastMode: true })).toMatchObject({
      service_tier: "priority",
    });
    expect(buildOpenAiRequestBody(config, request)).not.toHaveProperty("service_tier");
    expect(buildOpenAiRequestBody(config, { ...request, fastMode: false })).not.toHaveProperty(
      "service_tier"
    );
  });

  it("keeps the service tier the provider reported, not the one requested", () => {
    expect(usageOf({ service_tier: "default", choices: [], usage: { prompt_tokens: 1 } })).toMatchObject({
      inputTokens: 1,
      serviceTier: "default",
    });
    expect(usageOf({ service_tier: "priority", choices: [] })).toMatchObject({
      serviceTier: "priority",
    });
  });
});
