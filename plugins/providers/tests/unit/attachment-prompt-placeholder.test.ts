import "reflect-metadata";
import { describe, it, expect } from "vitest";
import { buildPrompt } from "../../src/backend/llm/prompt";

const route = {
  providerId: "p",
  format: "openai-completions" as const,
  model: "m",
};

describe("SDK prompt builder unresolved attachment placeholders", () => {
  it("keeps an unresolved durable file block as its unreadable-file text part", () => {
    const { prompt } = buildPrompt(
      {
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
      },
      route
    );
    const content = JSON.stringify(prompt);
    expect(content).toContain("paper.pdf");
    expect(content).toContain("was uploaded, but its contents cannot be read");
    expect(content).toContain("do not claim to have read it");
  });

  it("keeps an unresolved durable image block as its not-attached text part", () => {
    const { prompt } = buildPrompt(
      {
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
      },
      route
    );
    const content = JSON.stringify(prompt);
    expect(content).toContain("photo.png");
    expect(content).toContain("was not attached to this request");
  });
});
