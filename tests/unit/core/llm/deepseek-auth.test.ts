import "reflect-metadata";
import { DeepSeekLlmService } from "../../../support/llm-adapters";
import { normalizeDeepSeekApiKey } from "../../../../plugins/providers/src/backend/adapters";
import { LlmServiceError } from "../../../../src/shared/errors";

const DEEPSEEK_API_KEY_ENV = "DEEPSEEK_API_KEY";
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

  it("fails closed without sending a request when only the vendor variable has a key", async () => {
    process.env[DEEPSEEK_API_KEY_ENV] = "sk-env-secret";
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
