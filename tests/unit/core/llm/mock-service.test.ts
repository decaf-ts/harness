import "reflect-metadata";
import { MockLlmService } from "../../../../src/backend/core/llm/MockLlmService";
import type { LlmStreamChunk } from "../../../../src/backend/core/llm/LlmService";
import { LlmServiceError } from "../../../../src/shared/errors";
import { captureRejection } from "../helpers";
import { describe, it, expect } from "vitest";

describe("MockLlmService (real implementation, no stubs)", () => {
  let service: MockLlmService;

  const boot = async (
    responses: Array<Record<string, any>> = []
  ): Promise<void> => {
    service = new MockLlmService();
    await service.boot({
      provider: "mock",
      baseUrl: "mock://llm",
      model: "mock-model",
      responses: responses as any,
    });
  };

  it("streams scripted reasoning, text and tool calls through the OpenAI contract", async () => {
    await boot([
      {
        reasoning: "thinking",
        text: "hello",
        toolCalls: [
          { id: "call-1", name: "echo", arguments: '{"text":"hi"}' },
        ],
        finishReason: "tool-calls",
        usage: {
          inputTokens: 10,
          outputTokens: 4,
          totalTokens: 14,
          cacheReadTokens: 2,
        },
      },
    ]);

    const chunks: LlmStreamChunk[] = [];
    const response = await service.stream(
      { messages: [{ id: "user-1", role: "user", content: "hi" }] },
      (chunk) => {
        chunks.push(chunk);
      }
    );

    expect(chunks.map((chunk) => chunk.type)).toEqual([
      "reasoning-delta",
      "text-delta",
      "tool-call-delta",
      "tool-call",
      "usage",
      "finish",
    ]);
    expect(chunks[chunks.length - 1]).toEqual({
      type: "finish",
      reason: "tool-calls",
    });
    expect(
      chunks.find((chunk) => chunk.type === "usage")
    ).toMatchObject({
      usage: {
        inputTokens: 10,
        outputTokens: 4,
        totalTokens: 14,
        cacheReadTokens: 2,
      },
    });

    expect(response.finishReason).toBe("tool-calls");
    expect(response.message.reasoningContent).toBe("thinking");
    expect(response.message.content).toBe("hello");
    expect(response.message.toolCalls).toEqual([
      { id: "call-1", name: "echo", arguments: '{"text":"hi"}' },
    ]);
    expect(response.usage).toMatchObject({
      inputTokens: 10,
      outputTokens: 4,
      totalTokens: 14,
      cacheReadTokens: 2,
    });
  });

  it("enqueue appends a response after the boot-time script", async () => {
    await boot([{ text: "first", finishReason: "stop" }]);
    expect(service.pendingResponses).toBe(1);

    service.enqueue({ text: "second", finishReason: "stop" });
    expect(service.pendingResponses).toBe(2);

    const first = await service.stream(
      { messages: [{ id: "user-1", role: "user", content: "one" }] },
      () => undefined
    );
    const second = await service.stream(
      { messages: [{ id: "user-2", role: "user", content: "two" }] },
      () => undefined
    );

    expect(first.message.content).toBe("first");
    expect(second.message.content).toBe("second");
    expect(service.pendingResponses).toBe(0);
  });

  it("rejects a scripted error with LlmServiceError", async () => {
    await boot([{ error: "mock exploded" }]);

    const error = await captureRejection(
      service.stream(
        { messages: [{ id: "user-1", role: "user", content: "hi" }] },
        () => undefined
      )
    );

    expect(error).toBeInstanceOf(LlmServiceError);
    expect((error as Error).message).toContain("mock exploded");
  });

  it("returns a deterministic default response that echoes the last user message", async () => {
    await boot([]);

    const request = {
      messages: [
        { id: "user-1", role: "user", content: "first" },
        { id: "assistant-1", role: "assistant", content: "reply" },
        { id: "user-2", role: "user", content: "second" },
      ],
    };
    const first = await service.stream(request, () => undefined);
    const second = await service.stream(request, () => undefined);

    expect(first.message.content).toBe("Mock response: second");
    expect(second.message.content).toBe("Mock response: second");
    expect(first.finishReason).toBe("stop");
    expect(second.finishReason).toBe("stop");
  });

  it("rejects when the request signal is already aborted", async () => {
    await boot([{ text: "never", finishReason: "stop" }]);
    const controller = new AbortController();
    controller.abort();

    const error = await captureRejection(
      service.stream(
        {
          messages: [{ id: "user-1", role: "user", content: "hi" }],
          signal: controller.signal,
        },
        () => undefined
      )
    );

    expect(error).toBeInstanceOf(LlmServiceError);
    expect((error as Error).message).toMatch(/abort/i);
  });

  it("rejects when the request signal aborts mid-stream", async () => {
    await boot([{ text: "never", finishReason: "stop", delayMs: 200 }]);
    const controller = new AbortController();

    const pending = service.stream(
      {
        messages: [{ id: "user-1", role: "user", content: "hi" }],
        signal: controller.signal,
      },
      () => undefined
    );
    const timer = setTimeout(() => controller.abort(), 20);
    try {
      const error = await captureRejection(pending);
      expect(error).toBeInstanceOf(LlmServiceError);
      expect((error as Error).message).toMatch(/abort/i);
    } finally {
      clearTimeout(timer);
    }
  });
});
