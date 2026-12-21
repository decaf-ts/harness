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
import { LLM_PROVIDER_CONTRIBUTION_KIND } from "../../../../src/shared/llm/decorators";

const ENV_KEYS = [
  "HARNESS__LLM__PROVIDER",
  "HARNESS__LLM__MODEL",
  "LLM__MODEL",
] as const;

function saveEnv(): Record<string, string | undefined> {
  return Object.fromEntries(
    ENV_KEYS.map((key) => [key, process.env[key]])
  );
}

function restoreEnv(previous: Record<string, string | undefined>): void {
  for (const key of ENV_KEYS) {
    const value = previous[key];
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
}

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

  it("sources the deepseek model list from the shared catalog and custom from configuration", async () => {
    const previous = saveEnv();
    delete process.env.HARNESS__LLM__PROVIDER;
    delete process.env.HARNESS__LLM__MODEL;
    delete process.env.LLM__MODEL;
    try {
      await jest.isolateModulesAsync(async () => {
        const { LlmSelector: Fresh } = await import(
          "../../../../src/core/llm/LlmSelector"
        );
        const catalogIds = LLM_MODEL_CATALOG.map((model) => model.id);
        const fresh = new Fresh();
        expect(DEFAULT_LLM_MODELS.deepseek).toBe(DEFAULT_MODEL_FOR.deepseek);
        expect(DEFAULT_MODEL_FOR.custom).toBeUndefined();
        expect(DEFAULT_LLM_MODELS.custom).toBeUndefined();
        expect(fresh.models("deepseek")).toEqual(catalogIds);
        expect(fresh.models("custom")).toEqual([]);
        expect(fresh.providerDescriptor("custom")?.defaultModel).toBeUndefined();
      });
    } finally {
      restoreEnv(previous);
    }
  });

  it("custom provider lists the configured model with active true and no catalogue models", async () => {
    const previous = saveEnv();
    process.env.HARNESS__LLM__PROVIDER = "custom";
    process.env.HARNESS__LLM__MODEL = "pdm";
    try {
      await jest.isolateModulesAsync(async () => {
        const { LlmSelector: Fresh } = await import(
          "../../../../src/core/llm/LlmSelector"
        );
        const configured = new Fresh();
        const descriptors = configured.providers();
        const custom = descriptors.find((entry) => entry.id === "custom");
        expect(custom?.models).toEqual(["pdm"]);
        expect(custom?.defaultModel).toBe("pdm");
        expect(custom?.active).toBe(true);
        for (const other of descriptors.filter((entry) => entry.id !== "custom")) {
          expect("active" in other).toBe(false);
        }
        expect(configured.models("custom")).toEqual(["pdm"]);
        const catalogIds = LLM_MODEL_CATALOG.map((model) => model.id);
        for (const id of catalogIds) {
          expect(custom?.models).not.toContain(id);
        }

        process.env.HARNESS__LLM__MODEL = "";
        const unconfigured = new Fresh();
        const empty = unconfigured
          .providers()
          .find((entry) => entry.id === "custom");
        expect(empty?.models).toEqual([]);
        expect(empty?.defaultModel).toBeUndefined();
        expect(empty?.active).toBe(true);
      });
    } finally {
      restoreEnv(previous);
    }
  });

  it("refreshCustomProvider orders configured, override, default selection and environment models without duplicates", async () => {
    const previous = saveEnv();
    process.env.HARNESS__LLM__PROVIDER = "custom";
    process.env.HARNESS__LLM__MODEL = "selection-model";
    try {
      await jest.isolateModulesAsync(async () => {
        const { LlmSelector: Fresh } = await import(
          "../../../../src/core/llm/LlmSelector"
        );
        const ordering = new Fresh();
        ordering.setDefaultSelection({
          provider: "custom",
          model: "selection-model",
        });
        process.env.HARNESS__LLM__MODEL = " env-model ";
        ordering.setProviderOverride("custom", {
          defaultModel: "override-model",
        });
        await ordering.boot({
          provider: "custom",
          baseUrl: "http://127.0.0.1:1/v1",
          apiKey: "test-key",
          model: "pdm",
        });
        expect(ordering.providerDescriptor("custom")?.models).toEqual([
          "pdm",
          "override-model",
          "selection-model",
          "env-model",
        ]);

        process.env.HARNESS__LLM__MODEL = "pdm";
        expect(ordering.providerDescriptor("custom")?.models).toEqual([
          "pdm",
          "override-model",
          "selection-model",
        ]);
      });
    } finally {
      restoreEnv(previous);
    }
  });

  it("refreshCustomProvider leaves a plugin-replaced custom provider untouched", async () => {
    const previous = saveEnv();
    process.env.HARNESS__LLM__PROVIDER = "custom";
    process.env.HARNESS__LLM__MODEL = "pdm";
    try {
      await jest.isolateModulesAsync(async () => {
        const { LlmSelector: Fresh } = await import(
          "../../../../src/core/llm/LlmSelector"
        );
        const selectorWithPlugin = new Fresh();
        selectorWithPlugin.registerProvider({
          kind: LLM_PROVIDER_CONTRIBUTION_KIND,
          id: "custom",
          label: "Custom Plugin",
          models: ["plugin-model"],
          defaultModel: "plugin-model",
        });
        await selectorWithPlugin.boot({
          provider: "custom",
          baseUrl: "http://127.0.0.1:1/v1",
          apiKey: "test-key",
          model: "pdm",
        });
        expect(selectorWithPlugin.models("custom")).toEqual(["plugin-model"]);
        expect(
          selectorWithPlugin.providerDescriptor("custom")?.defaultModel
        ).toBe("plugin-model");
        expect(
          selectorWithPlugin
            .providers()
            .find((entry) => entry.id === "custom")?.models
        ).toEqual(["plugin-model"]);
      });
    } finally {
      restoreEnv(previous);
    }
  });

  it("defaultSelectionProblem rejects a stale custom model and resolves the configured one", async () => {
    const previous = saveEnv();
    process.env.HARNESS__LLM__PROVIDER = "custom";
    process.env.HARNESS__LLM__MODEL = "pdm";
    try {
      await jest.isolateModulesAsync(async () => {
        const { LlmSelector: Fresh } = await import(
          "../../../../src/core/llm/LlmSelector"
        );
        const stale = new Fresh();
        stale.setDefaultSelectionStore({
          load: async () => ({ provider: "custom", model: "stale-model" }),
          save: async () => undefined,
        });
        expect(await stale.loadDefaultSelection()).toBeUndefined();
        expect(
          String(stale.defaultSelectionProblem("custom", "stale-model") ?? "")
        ).toContain("not offered");
        const resolved = stale.resolveSelection();
        expect(resolved.provider).toBe("custom");
        expect(resolved.model).toBe("pdm");
      });
    } finally {
      restoreEnv(previous);
    }
  });

  it("custom provider has no catalogue default and keeps an empty model permissive", async () => {
    const previous = saveEnv();
    process.env.HARNESS__LLM__PROVIDER = "custom";
    delete process.env.HARNESS__LLM__MODEL;
    delete process.env.LLM__MODEL;
    try {
      expect(DEFAULT_MODEL_FOR.custom).toBeUndefined();
      expect(DEFAULT_LLM_MODELS.custom).toBeUndefined();
      await jest.isolateModulesAsync(async () => {
        const { LlmSelector: Fresh } = await import(
          "../../../../src/core/llm/LlmSelector"
        );
        const empty = new Fresh();
        expect(empty.models("custom")).toEqual([]);
        expect(empty.providerDescriptor("custom")?.models).toEqual([]);
        expect(empty.providerDescriptor("custom")?.defaultModel).toBeUndefined();
        expect(empty.defaultSelectionProblem("custom", "anything")).toBeUndefined();
        await empty.boot({
          provider: "custom",
          baseUrl: "http://127.0.0.1:1/v1",
          apiKey: "test-key",
        });
        expect(empty.provider).toBe("custom");
        expect(empty.modelName).toBe("");
      });
    } finally {
      restoreEnv(previous);
    }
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
