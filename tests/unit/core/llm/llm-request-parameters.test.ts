import "reflect-metadata";
import { describe, expect, it } from "vitest";
import { buildOpenAiRequestBody } from "../../../../src/backend/core/llm/messages";
import { resolveLlmConfig } from "../../../../src/backend/core/llm/config";
import { type LlmRequest } from "../../../../src/backend/core/llm/interfaces";

const config = resolveLlmConfig("openai", { model: "gpt-test", apiKey: "key" });
const messages: LlmRequest["messages"] = [
  { id: "u1", role: "user", content: "hi" },
];

describe("LLM request parameters", () => {
  it("[C1] accepts responseFormat, webSearch, seed and both penalties and writes the openai-completions wire fields", () => {
    const request: LlmRequest = {
      messages,
      responseFormat: "json",
      webSearch: { contextSize: "high" },
      seed: 42,
      frequencyPenalty: 0.25,
      presencePenalty: -0.5,
    };

    const body = buildOpenAiRequestBody(config, request);

    expect(body).toMatchObject({
      response_format: { type: "json_object" },
      seed: 42,
      frequency_penalty: 0.25,
      presence_penalty: -0.5,
    });
  });

  it("[C1] omits response_format, seed and both penalties when absent", () => {
    const body = buildOpenAiRequestBody(config, { messages });

    expect(body).not.toHaveProperty("response_format");
    expect(body).not.toHaveProperty("seed");
    expect(body).not.toHaveProperty("frequency_penalty");
    expect(body).not.toHaveProperty("presence_penalty");
  });
});
