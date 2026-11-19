import "reflect-metadata";
import { LlmSelector } from "../../../../src/core/llm/LlmSelector";
import { MockLlmService } from "../../../../src/core/llm/MockLlmService";
import { DeepSeekLlmService } from "../../../../src/core/llm/DeepSeekLlmService";
import {
  DEFAULT_LLM_BASE_URLS,
  DEFAULT_LLM_MODELS,
  DEFAULT_LLM_TIMEOUT_MS,
  resolveConfiguredLlmProvider,
  resolveLlmConfig,
  type LlmStreamChunk,
} from "../../../../src/core/llm/LlmService";

describe("LlmSelector", () => {
  let selector: LlmSelector;

  beforeEach(() => {
    selector = new LlmSelector();
  });

  it("selects the mock provider from explicit configuration", async () => {
    await selector.boot({
      provider: "mock",
      baseUrl: "mock://llm",
      model: "mock-model",
    });

    expect(selector.provider).toBe("mock");
    expect(selector.modelName).toBe("mock-model");
    expect(selector.providerService).toBeInstanceOf(MockLlmService);
    expect(selector.providerService).toBe(new MockLlmService());
  });

  it("selects the deepseek provider from explicit configuration", async () => {
    await selector.boot({
      provider: "deepseek",
      baseUrl: "http://127.0.0.1:1",
      apiKey: "test-key",
      model: "deepseek-chat",
    });

    expect(selector.provider).toBe("deepseek");
    expect(selector.modelName).toBe("deepseek-chat");
    expect(selector.providerService).toBeInstanceOf(DeepSeekLlmService);
  });

  it("delegates stream to the selected provider service", async () => {
    await selector.boot({
      provider: "mock",
      baseUrl: "mock://llm",
      model: "mock-model",
      responses: [{ text: "delegated", finishReason: "stop" }],
    });

    const chunks: LlmStreamChunk[] = [];
    const response = await selector.stream(
      { messages: [{ id: "user-1", role: "user", content: "hi" }] },
      (chunk) => {
        chunks.push(chunk);
      }
    );

    expect(chunks.map((chunk) => chunk.type)).toContain("text-delta");
    expect(chunks.map((chunk) => chunk.type)).toContain("finish");
    expect(response.message.content).toBe("delegated");
  });

  it("falls back to the environment provider when no configuration is supplied", async () => {
    const expectedProvider = resolveConfiguredLlmProvider();
    const expected = resolveLlmConfig(expectedProvider);

    await selector.boot();

    expect(selector.provider).toBe(expectedProvider);
    expect(selector.modelName).toBe(expected.model);
    expect(selector.providerService).toBeInstanceOf(
      expectedProvider === "mock" ? MockLlmService : DeepSeekLlmService
    );
  });

  it("resolves deterministic provider defaults when nothing overrides them", () => {
    expect(resolveLlmConfig("mock")).toMatchObject({
      provider: "mock",
      baseUrl: DEFAULT_LLM_BASE_URLS.mock,
      model: DEFAULT_LLM_MODELS.mock,
      timeoutMs: DEFAULT_LLM_TIMEOUT_MS,
      chatPath: "/chat/completions",
      fimPath: "/beta/completions",
    });
    expect(resolveLlmConfig("deepseek")).toMatchObject({
      provider: "deepseek",
      baseUrl: DEFAULT_LLM_BASE_URLS.deepseek,
      model: DEFAULT_LLM_MODELS.deepseek,
      timeoutMs: DEFAULT_LLM_TIMEOUT_MS,
    });
  });

  it("prefers explicit configuration over provider defaults", () => {
    const resolved = resolveLlmConfig("deepseek", {
      provider: "deepseek",
      baseUrl: "http://localhost:9999",
      apiKey: "explicit-key",
      model: "explicit-model",
      timeoutMs: 1234,
    });

    expect(resolved).toMatchObject({
      provider: "deepseek",
      baseUrl: "http://localhost:9999",
      apiKey: "explicit-key",
      model: "explicit-model",
      timeoutMs: 1234,
    });
  });
});
