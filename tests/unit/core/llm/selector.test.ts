import "reflect-metadata";
import { LlmSelector } from "../../../../src/core/llm/LlmSelector";
import { MockLlmService } from "../../../../src/core/llm/MockLlmService";
import { DeepSeekLlmService } from "../../../../src/core/llm/DeepSeekLlmService";
import { OpenAiCompatibleLlmService } from "../../../../src/core/llm/OpenAiCompatibleLlmService";
import {
  DEFAULT_LLM_BASE_URLS,
  DEFAULT_LLM_MODELS,
  DEFAULT_LLM_TIMEOUT_MS,
  resolveConfiguredLlmProvider,
  resolveLlmConfig,
  type LlmStreamChunk,
} from "../../../../src/core/llm/LlmService";
import { LlmServiceError } from "../../../../src/shared/errors";
import {
  DEFAULT_MODEL_FOR,
  LLM_MODEL_CATALOG,
} from "../../../../src/shared/llm/models";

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
      model: DEFAULT_LLM_MODELS.deepseek,
    });

    expect(selector.provider).toBe("deepseek");
    expect(selector.modelName).toBe("deepseek-flash");
    expect(selector.providerService).toBeInstanceOf(DeepSeekLlmService);
  });

  it("selects the first-class custom provider with the OpenAI-compatible service", async () => {
    await selector.boot({
      provider: "custom",
      baseUrl: "http://127.0.0.1:1/v1",
      apiKey: "test-key",
      model: "deepseek-flash",
    });

    expect(selector.provider).toBe("custom");
    expect(selector.modelName).toBe("deepseek-flash");
    expect(selector.providerService).toBeInstanceOf(OpenAiCompatibleLlmService);
  });

  it("falls back to the OpenAI-compatible service for an unknown provider with a base URL", async () => {
    await selector.boot({
      provider: "acme-router",
      baseUrl: "http://127.0.0.1:1/v1",
      apiKey: "test-key",
      model: "acme-model",
    });

    expect(selector.provider).toBe("acme-router");
    expect(selector.modelName).toBe("acme-model");
    expect(selector.providerService).toBeInstanceOf(OpenAiCompatibleLlmService);
  });

  it("fails at boot for an unknown provider without a base URL", async () => {
    const failure = await selector
      .boot({
        provider: "acme-router",
        baseUrl: "",
        model: "acme-model",
      })
      .catch((error) => error);

    expect(failure).toBeInstanceOf(LlmServiceError);
    expect(String(failure?.message ?? "")).toContain(
      'LLM provider "acme-router" has no service implementation'
    );
  });

  it("sources the deepseek and custom model lists from the shared catalog", () => {
    const catalogIds = LLM_MODEL_CATALOG.map((model) => model.id);

    expect(DEFAULT_LLM_MODELS.deepseek).toBe(DEFAULT_MODEL_FOR.deepseek);
    expect(DEFAULT_LLM_MODELS.custom).toBe(DEFAULT_MODEL_FOR.custom);
    expect(selector.models("deepseek")).toEqual(catalogIds);
    expect(selector.models("custom")).toEqual(catalogIds);
    expect(selector.providerDescriptor("custom")?.defaultModel).toBe(
      "deepseek-flash"
    );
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
