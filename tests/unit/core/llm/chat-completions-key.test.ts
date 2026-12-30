import "reflect-metadata";
import { ChatCompletionsLlmService } from "../../../support/llm-adapters";
import { LlmServiceError } from "../../../../src/shared/errors";
import { describe, it, expect, afterEach, vi } from "vitest";

function captureConsole(): { messages: string[]; restore: () => void } {
  const messages: string[] = [];
  const methods = ["log", "info", "warn", "error", "debug"] as const;
  const spies = methods.map((method) =>
    vi.spyOn(console, method).mockImplementation((...args: unknown[]) => {
      messages.push(args.map((value) => String(value)).join(" "));
    })
  );
  return {
    messages,
    restore: () => spies.forEach((spy) => spy.mockRestore()),
  };
}

function sseResponse(): Response {
  return new Response("data: [DONE]\n\n", {
    status: 200,
    headers: { "content-type": "text/event-stream" },
  });
}

interface CapturedRequest {
  url: string;
  authorization?: string;
}

function recordingFetch(
  requests: CapturedRequest[]
): typeof fetch {
  return (async (input: any, init?: any) => {
    requests.push({
      url: String(input),
      authorization: init?.headers?.authorization,
    });
    return sseResponse();
  }) as unknown as typeof fetch;
}

describe("ChatCompletionsLlmService auth wiring", () => {
  const saved = process.env.DEEPSEEK_API_KEY;

  afterEach(() => {
    if (saved === undefined) delete process.env.DEEPSEEK_API_KEY;
    else process.env.DEEPSEEK_API_KEY = saved;
  });

  it("uses a valid explicit key as the bearer token", async () => {
    const requests: CapturedRequest[] = [];
    const service = new ChatCompletionsLlmService();
    await service.boot({
      provider: "deepseek",
      baseUrl: "https://api.acme.test",
      apiKey: "sk-explicit-secret",
      model: "alpha",
      fetch: recordingFetch(requests),
    });

    await service.stream(
      { messages: [{ id: "u1", role: "user", content: "hi" }] },
      () => undefined
    );

    expect(requests).toHaveLength(1);
    expect(requests[0].authorization).toBe("Bearer sk-explicit-secret");
  });

  it("fails closed without sending a request when only the vendor variable has a key", async () => {
    process.env.DEEPSEEK_API_KEY = "sk-env-secret";
    const requests: CapturedRequest[] = [];
    const service = new ChatCompletionsLlmService();
    await service.boot({
      provider: "deepseek",
      baseUrl: "https://api.acme.test",
      model: "alpha",
      fetch: recordingFetch(requests),
    });

    await expect(
      service.stream(
        { messages: [{ id: "u1", role: "user", content: "hi" }] },
        () => undefined
      )
    ).rejects.toBeInstanceOf(LlmServiceError);
    expect(requests).toHaveLength(0);
  });

  it.each(["   ", "sk-invalid key", "sk-a\nb"])(
    "[C36-send] refuses the key %j of any provider without sending a request",
    async (apiKey) => {
      for (const provider of ["acme", "deepseek", "openai"]) {
        const requests: CapturedRequest[] = [];
        const service = new ChatCompletionsLlmService();
        await service.boot({
          provider,
          baseUrl: "https://api.acme.test",
          apiKey,
          model: "alpha",
          fetch: recordingFetch(requests),
        } as any);
        await expect(
          service.stream(
            { messages: [{ id: "u1", role: "user", content: "hi" }] },
            () => undefined
          )
        ).rejects.toBeInstanceOf(LlmServiceError);
        expect(requests).toHaveLength(0);
      }
    }
  );

  it("never logs the API key while booting and streaming", async () => {
    const consoleCapture = captureConsole();
    try {
      const requests: CapturedRequest[] = [];
      const service = new ChatCompletionsLlmService();
      const apiKey = "sk-never-log-this-secret";
      await service.boot({
        provider: "deepseek",
        baseUrl: "https://api.acme.test",
        apiKey,
        model: "alpha",
        fetch: recordingFetch(requests),
      });
      await service.stream(
        { messages: [{ id: "u1", role: "user", content: "hi" }] },
        () => undefined
      );
      expect(consoleCapture.messages.join("\n")).not.toContain(apiKey);
    } finally {
      consoleCapture.restore();
    }
  });
});
