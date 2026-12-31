import "reflect-metadata";
import { describe, expect, it } from "vitest";
import { buildOpenAiRequestBody } from "../../../../src/backend/core/llm/public";
import { buildPrompt } from "../../src/backend/llm/prompt";
import type { ProviderProtocol } from "../../src/shared/models/CustomProvider";

const history = [
  { id: "u1", role: "user", content: "hello" },
  { id: "a1", role: "assistant", content: "Which color do you prefer?" },
  {
    id: "u2",
    role: "user",
    content: 'The user answered your question "Which color do you prefer?": blue',
  },
] as any[];

const tools = [
  {
    name: "ask_user",
    description: "Ask the user",
    parameters: { type: "object", properties: {}, additionalProperties: false },
  },
];

describe("the fallback question history in every API format", () => {
  it("is accepted by the chat completions request builder", () => {
    const body = buildOpenAiRequestBody(
      { provider: "custom", baseUrl: "https://provider.invalid", model: "m" },
      { model: "m", messages: history, tools }
    );
    const messages = body.messages as Array<Record<string, any>>;
    expect(messages.map((message) => message.role)).toEqual([
      "user",
      "assistant",
      "user",
    ]);
    expect(JSON.stringify(messages)).toContain("blue");
  });

  it.each<ProviderProtocol>([
    "openai-responses",
    "anthropic-messages",
    "google-generative-ai",
  ])("is accepted by the %s prompt builder", (format) => {
    const { prompt } = buildPrompt(
      { model: "m", messages: history, tools },
      { providerId: "row", format, model: "m" }
    );
    const roles = prompt.map((message) => message.role);
    expect(roles).toEqual(["user", "assistant", "user"]);
    expect(JSON.stringify(prompt)).toContain("blue");
  });
});
