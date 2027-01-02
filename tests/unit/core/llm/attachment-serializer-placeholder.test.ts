import "reflect-metadata";
import { describe, it, expect } from "vitest";
import { buildOpenAiRequestBody } from "../../../../src/backend/core/llm/messages";
import { resolveLlmConfig } from "../../../../src/backend/core/llm/config";

const config = resolveLlmConfig("openai", { model: "gpt-5", apiKey: "key" });

describe("chat-completions serializer unresolved attachment placeholders", () => {
  it("turns an unresolved durable file block into its unreadable-file placeholder", () => {
    const body = buildOpenAiRequestBody(config, {
      messages: [
        {
          id: "u1",
          role: "user",
          content: [
            {
              type: "file",
              attachment: {
                id: "att-file",
                filename: "paper.pdf",
                contentType: "application/pdf",
                size: 8,
                sha256: "abcdef0123456789",
              },
            },
          ],
        } as never,
      ],
    });
    const content = JSON.stringify(body["messages"]);
    expect(content).toContain("paper.pdf");
    expect(content).toContain("was uploaded, but its contents cannot be read");
    expect(content).toContain("do not claim to have read it");
  });

  it("turns an unresolved durable image block into its not-attached placeholder", () => {
    const body = buildOpenAiRequestBody(config, {
      messages: [
        {
          id: "u1",
          role: "user",
          content: [
            {
              type: "image",
              attachment: {
                id: "att-image",
                filename: "photo.png",
                contentType: "image/png",
                size: 70,
                sha256: "abcdef0123456789",
              },
            },
          ],
        } as never,
      ],
    });
    const content = JSON.stringify(body["messages"]);
    expect(content).toContain("photo.png");
    expect(content).toContain("was not attached to this request");
  });
});
