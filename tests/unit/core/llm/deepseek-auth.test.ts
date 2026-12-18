import "reflect-metadata";
import {
  DEEPSEEK_API_KEY_ENV,
  DeepSeekLlmService,
  normalizeDeepSeekApiKey,
  resolveDeepSeekApiKey,
} from "../../../../src/core/llm/DeepSeekLlmService";
import { LlmServiceError } from "../../../../src/shared/errors";

const savedEnv: Record<string, string | undefined> = {};

function clearKeyEnv(): void {
  delete process.env[DEEPSEEK_API_KEY_ENV];
  delete process.env.HARNESS__LLM__APIKEY;
  delete process.env.LLM__APIKEY;
}

function restoreEnv(): void {
  for (const [name, value] of Object.entries(savedEnv)) {
    if (value === undefined) delete process.env[name];
    else process.env[name] = value;
  }
}

function captureConsole(): { messages: string[]; restore: () => void } {
  const messages: string[] = [];
  const methods = ["log", "info", "warn", "error", "debug"] as const;
  const spies = methods.map((method) =>
    jest.spyOn(console, method).mockImplementation((...args: unknown[]) => {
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

describe("DeepSeek API-key sourcing", () => {
  beforeAll(() => {
    for (const name of [DEEPSEEK_API_KEY_ENV, "HARNESS__LLM__APIKEY", "LLM__APIKEY"]) {
      savedEnv[name] = process.env[name];
    }
  });

  beforeEach(() => {
    clearKeyEnv();
  });

  afterEach(() => {
    clearKeyEnv();
  });

  afterAll(() => {
    restoreEnv();
  });

  it("normalizes a valid token and rejects placeholders or whitespace", () => {
    expect(normalizeDeepSeekApiKey("  sk-abc  ")).toBe("sk-abc");
    expect(normalizeDeepSeekApiKey("sk-abc")).toBe("sk-abc");
    expect(normalizeDeepSeekApiKey("")).toBeUndefined();
    expect(normalizeDeepSeekApiKey("   ")).toBeUndefined();
    expect(normalizeDeepSeekApiKey("sk-abc def")).toBeUndefined();
    expect(normalizeDeepSeekApiKey("undefined")).toBeUndefined();
    expect(normalizeDeepSeekApiKey("changeme")).toBeUndefined();
    expect(normalizeDeepSeekApiKey(undefined)).toBeUndefined();
  });

  it("returns undefined when no key is configured", () => {
    expect(resolveDeepSeekApiKey(undefined, {})).toBeUndefined();
    expect(resolveDeepSeekApiKey("", {})).toBeUndefined();
    expect(resolveDeepSeekApiKey("   ", {})).toBeUndefined();
  });

  it("prefers an explicit key and normalizes it", () => {
    expect(resolveDeepSeekApiKey("  sk-explicit ", {})).toBe("sk-explicit");
  });

  it("falls back to the environment variable", () => {
    expect(
      resolveDeepSeekApiKey(undefined, { [DEEPSEEK_API_KEY_ENV]: "sk-env" })
    ).toBe("sk-env");
  });

  it("fails closed on an invalid explicit key instead of falling back", () => {
    expect(() =>
      resolveDeepSeekApiKey("sk-invalid key", {
        [DEEPSEEK_API_KEY_ENV]: "sk-env",
      })
    ).toThrow(LlmServiceError);
  });

  it("fails closed on an invalid environment key", () => {
    expect(() =>
      resolveDeepSeekApiKey(undefined, { [DEEPSEEK_API_KEY_ENV]: "changeme" })
    ).toThrow(LlmServiceError);
  });
});

describe("DeepSeekLlmService auth wiring", () => {
  beforeEach(() => {
    clearKeyEnv();
  });

  afterEach(() => {
    clearKeyEnv();
  });

  it("uses a valid explicit key as the bearer token", async () => {
    const requests: CapturedRequest[] = [];
    const service = new DeepSeekLlmService();
    await service.boot({
      provider: "deepseek",
      baseUrl: "https://api.deepseek.test",
      apiKey: "sk-explicit-secret",
      model: "deepseek-chat",
      fetch: recordingFetch(requests),
    });

    await service.stream(
      { messages: [{ id: "u1", role: "user", content: "hi" }] },
      () => undefined
    );

    expect(requests).toHaveLength(1);
    expect(requests[0].authorization).toBe("Bearer sk-explicit-secret");
  });

  it("sources the key from the environment when no explicit key is provided", async () => {
    process.env[DEEPSEEK_API_KEY_ENV] = "sk-env-secret";
    const requests: CapturedRequest[] = [];
    const service = new DeepSeekLlmService();
    await service.boot({
      provider: "deepseek",
      baseUrl: "https://api.deepseek.test",
      model: "deepseek-chat",
      fetch: recordingFetch(requests),
    });

    await service.stream(
      { messages: [{ id: "u1", role: "user", content: "hi" }] },
      () => undefined
    );

    expect(requests[0].authorization).toBe("Bearer sk-env-secret");
  });

  it("fails closed without sending a request when the key is missing", async () => {
    const requests: CapturedRequest[] = [];
    const service = new DeepSeekLlmService();
    await service.boot({
      provider: "deepseek",
      baseUrl: "https://api.deepseek.test",
      model: "deepseek-chat",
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

  it("fails closed at boot on an invalid key", async () => {
    const service = new DeepSeekLlmService();
    await expect(
      service.boot({
        provider: "deepseek",
        baseUrl: "https://api.deepseek.test",
        apiKey: "sk-invalid key",
        model: "deepseek-chat",
      })
    ).rejects.toBeInstanceOf(LlmServiceError);
  });

  it("never logs the API key while booting and streaming", async () => {
    const consoleCapture = captureConsole();
    try {
      const requests: CapturedRequest[] = [];
      const service = new DeepSeekLlmService();
      const apiKey = "sk-never-log-this-secret";
      await service.boot({
        provider: "deepseek",
        baseUrl: "https://api.deepseek.test",
        apiKey,
        model: "deepseek-chat",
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
