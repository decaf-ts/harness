import "reflect-metadata";
import { LlmSelector } from "../../../../src/backend/core/llm/LlmSelector";
import { MockLlmService } from "../../../../src/backend/core/llm/MockLlmService";
import { ChatCompletionsLlmService, registerAdapters } from "../../../support/llm-adapters";
import { DEFAULT_LLM_TIMEOUT_MS, MOCK_LLM_BASE_URL, MOCK_LLM_MODEL } from "../../../../src/backend/core/llm/constants";
import { resolveConfiguredLlmProvider, resolveLlmConfig } from "../../../../src/backend/core/llm/config";
import { type LlmStreamChunk } from "../../../../src/backend/core/llm/types";
import { LlmServiceError } from "../../../../src/shared/errors";
import { LLM_MODEL_CATALOG } from "../../../../src/shared/llm/models";
import { LLM_PROVIDER_CONTRIBUTION_KIND } from "../../../../src/shared/llm/decorators";
import { Injectables } from "@decaf-ts/injectable-decorators";
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";

async function withIsolatedModules<T>(fn: () => Promise<T>): Promise<T> {
  const registry = Injectables.getRegistry();
  Injectables.reset();
  vi.resetModules();
  try {
    return await fn();
  } finally {
    Injectables.setRegistry(registry);
  }
}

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
  let disposeAdapters: () => void;

  beforeEach(() => {
    selector = new LlmSelector();
    disposeAdapters = registerAdapters(selector);
  });

  afterEach(() => disposeAdapters());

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

  it("runs a provider with the id deepseek as any other", async () => {
    await selector.boot({
      provider: "deepseek",
      baseUrl: "http://127.0.0.1:1",
      apiKey: "test-key",
      model: "deepseek-flash",
    });

    expect(selector.provider).toBe("deepseek");
    expect(selector.modelName).toBe("deepseek-flash");
    expect(selector.providerService).toBeInstanceOf(ChatCompletionsLlmService);
  });

  it("selects the first-class custom provider with the chat completions adapter", async () => {
    await selector.boot({
      provider: "custom",
      baseUrl: "http://127.0.0.1:1/v1",
      apiKey: "test-key",
      model: "deepseek-flash",
    });

    expect(selector.provider).toBe("custom");
    expect(selector.modelName).toBe("deepseek-flash");
    expect(selector.providerService).toBeInstanceOf(ChatCompletionsLlmService);
  });

  it("runs an unregistered provider that has a base URL", async () => {
    await selector.boot({
      provider: "acme-router",
      baseUrl: "http://127.0.0.1:1/v1",
      apiKey: "test-key",
      model: "acme-model",
    });

    expect(selector.provider).toBe("acme-router");
    expect(selector.modelName).toBe("acme-model");
    expect(selector.providerService).toBeInstanceOf(ChatCompletionsLlmService);
  });

  it("boots an unknown provider without a base URL, and fails its turns", async () => {
    await selector.boot({
      provider: "acme-router",
      baseUrl: "",
      model: "acme-model",
    });

    expect(selector.bound).toBe(false);
    const failure = await selector
      .stream({ messages: [] }, () => undefined)
      .catch((error) => error);
    expect(failure).toBeInstanceOf(LlmServiceError);
    expect(String(failure?.message ?? "")).toContain("@decaf-ts/harness-providers");
  });

  it("custom provider lists the configured model with active true and no catalogue models", async () => {
    const previous = saveEnv();
    process.env.HARNESS__LLM__PROVIDER = "custom";
    process.env.HARNESS__LLM__MODEL = "pdm";
    try {
      await withIsolatedModules(async () => {
        const { LlmSelector: Fresh } = await import(
          "../../../../src/backend/core/llm/LlmSelector"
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
      await withIsolatedModules(async () => {
        const { LlmSelector: Fresh } = await import(
          "../../../../src/backend/core/llm/LlmSelector"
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
      await withIsolatedModules(async () => {
        const { LlmSelector: Fresh } = await import(
          "../../../../src/backend/core/llm/LlmSelector"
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
      await withIsolatedModules(async () => {
        const { LlmSelector: Fresh } = await import(
          "../../../../src/backend/core/llm/LlmSelector"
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
      await withIsolatedModules(async () => {
        const { LlmSelector: Fresh } = await import(
          "../../../../src/backend/core/llm/LlmSelector"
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
  });

  it("gives defaults to mock only", () => {
    expect(resolveLlmConfig("mock")).toMatchObject({
      provider: "mock",
      baseUrl: MOCK_LLM_BASE_URL,
      model: MOCK_LLM_MODEL,
      timeoutMs: DEFAULT_LLM_TIMEOUT_MS,
      chatPath: "/chat/completions",
      fimPath: "/beta/completions",
    });
    expect(resolveLlmConfig("deepseek")).toMatchObject({
      provider: "deepseek",
      baseUrl: "",
      apiKey: undefined,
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
