import "reflect-metadata";
import { itReportsOnFailure } from "@decaf-ts/for-testing";
import {
  installReporter,
  newReport,
  submitReport,
} from "../tools/support";
import { LlmSelector } from "../../../../src/backend/core/llm/LlmSelector";
import { MOCK_LLM_MODEL } from "../../../../src/backend/core/llm/constants";
import { resolveConfiguredLlmProvider } from "../../../../src/backend/core/llm/config";
import { Injectables } from "@decaf-ts/injectable-decorators";
import { describe, beforeAll, afterAll, vi } from "vitest";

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

interface Failure {
  code?: number;
  message?: string;
}

function capture(action: () => unknown): Failure | undefined {
  try {
    action();
  } catch (error) {
    return error as Failure;
  }
  return undefined;
}

describe("LlmSelector: default model selection and fallback", () => {
  const configured = process.env.HARNESS__LLM__PROVIDER;
  beforeAll(() => {
    process.env.HARNESS__LLM__PROVIDER = "mock";
  });
  afterAll(() => {
    if (configured === undefined) delete process.env.HARNESS__LLM__PROVIDER;
    else process.env.HARNESS__LLM__PROVIDER = configured;
  });
  const reporter = installReporter("unit-llm-default-selection");

  void itReportsOnFailure(
    "STEP 1 - setDefaultSelection fails loud on an unknown provider or undeclared model",
    async () => {
      const report = newReport();
      const selector = new LlmSelector();

      const unknownProvider = capture(() =>
        selector.setDefaultSelection({ provider: "nope", model: "m" })
      );
      report.assertToBeDefined(unknownProvider, "unknown provider throws");
      report.assertToBe(400, unknownProvider?.code, "unknown provider status");
      report.assertToContain(
        String(unknownProvider?.message ?? ""),
        "ConfigurationError",
        "unknown provider error name"
      );

      const unknownModel = capture(() =>
        selector.setDefaultSelection({ provider: "mock", model: "not-offered" })
      );
      report.assertToBeDefined(unknownModel, "undeclared model throws");
      report.assertToBe(400, unknownModel?.code, "undeclared model status");
      report.assertToContain(
        String(unknownModel?.message ?? ""),
        "ConfigurationError",
        "undeclared model error name"
      );

      report.assertToBe(
        undefined,
        selector.defaultSelectionSnapshot,
        "failed selection did not mutate the default"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: { unknownProvider, unknownModel },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 2 - a valid default is snapshotted, is detached, and can be cleared",
    async () => {
      const report = newReport();
      const selector = new LlmSelector();

      selector.setDefaultSelection({ provider: "mock", model: "mock-model" });
      report.assertToEqual(
        { provider: "mock", model: "mock-model" },
        selector.defaultSelectionSnapshot,
        "valid default stored"
      );

      const detached = selector.defaultSelectionSnapshot!;
      detached.model = "mutated";
      report.assertToBe(
        "mock-model",
        selector.defaultSelectionSnapshot?.model,
        "snapshot is a detached copy"
      );

      selector.setDefaultSelection({ provider: "mock" });
      report.assertToEqual(
        { provider: "mock", model: MOCK_LLM_MODEL },
        selector.defaultSelectionSnapshot,
        "provider-only selection uses the provider default model"
      );

      selector.setDefaultSelection();
      report.assertToBe(
        undefined,
        selector.defaultSelectionSnapshot,
        "empty selection clears the default"
      );

      await submitReport(reporter, report, { status: 200, data: {} });
    }
  );

  void itReportsOnFailure(
    "STEP 3 - defaultSelectionProblem names unknown providers and undeclared models",
    async () => {
      const report = newReport();
      const selector = new LlmSelector();

      report.assertToContain(
        String(selector.defaultSelectionProblem("nope", "m") ?? ""),
        "unknown LLM provider",
        "unknown provider problem"
      );
      report.assertToContain(
        String(selector.defaultSelectionProblem("mock", "not-offered") ?? ""),
        "not offered",
        "undeclared model problem"
      );
      report.assertToBe(
        undefined,
        selector.defaultSelectionProblem("mock", MOCK_LLM_MODEL),
        "declared model is valid"
      );

      await submitReport(reporter, report, { status: 200, data: {} });
    }
  );

  void itReportsOnFailure(
    "STEP 4 - resolveSelection falls back from an invalid explicit request to the default, then to the provider default",
    async () => {
      const report = newReport();

      const withDefault = new LlmSelector();
      withDefault.setDefaultSelection({
        provider: "mock",
        model: MOCK_LLM_MODEL,
      });
      const toDefault = withDefault.resolveSelection({
        provider: "mock",
        model: "not-offered",
      });
      report.assertToBe("default", toDefault.source, "falls back to the default");
      report.assertToBe("mock", toDefault.provider, "default provider");
      report.assertToBe(
        MOCK_LLM_MODEL,
        toDefault.model,
        "default model"
      );

      const noRequest = withDefault.resolveSelection();
      report.assertToBe("mock", noRequest.provider, "no request uses the provider");
      report.assertToBe(
        MOCK_LLM_MODEL,
        noRequest.model,
        "no request uses the provider default model"
      );

      // `LlmSelector` is a process singleton, so clearing the default here is
      // what makes the next assertion observe a selector with no default.
      withDefault.setDefaultSelection();
      const toProviderDefault = withDefault.resolveSelection({
        provider: "nope",
        model: "whatever",
      });
      const configuredProvider = resolveConfiguredLlmProvider();
      report.assertToBe(
        "default",
        toProviderDefault.source,
        "falls back to the configured provider's default model"
      );
      report.assertToBe(
        configuredProvider,
        toProviderDefault.provider,
        "configured provider"
      );
      report.assertToBe(
        MOCK_LLM_MODEL,
        toProviderDefault.model,
        "provider default model"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: { toDefault, toProviderDefault, noRequest },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 5 - modelName prefers a default bound to the active provider over the client model",
    async () => {
      const report = newReport();
      const selector = new LlmSelector();
      await selector.boot({
        provider: "mock",
        baseUrl: "mock://llm",
        model: "custom-client-model",
      });

      report.assertToBe(
        "custom-client-model",
        selector.providerService.modelName,
        "client model before the default is set"
      );

      selector.setDefaultSelection({
        provider: "mock",
        model: MOCK_LLM_MODEL,
      });
      report.assertToBe(
        MOCK_LLM_MODEL,
        selector.modelName,
        "matching default wins over the client model"
      );

      selector.setDefaultSelection({
        provider: "custom",
        model: "some-model",
      });
      report.assertToBe(
        "custom-client-model",
        selector.modelName,
        "a default for another provider does not override the active one"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: { modelName: selector.modelName },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 6 - an unregistered configured provider still yields the provider-default source",
    async () => {
      const report = newReport();
      const previous = process.env.HARNESS__LLM__PROVIDER;
      process.env.HARNESS__LLM__PROVIDER = "ghost-provider";
      try {
        await withIsolatedModules(async () => {
          const { LlmSelector: IsolatedSelector } = await import(
            "../../../../src/backend/core/llm/LlmSelector"
          );
          const { resolveConfiguredLlmProvider: isolatedResolve } = await import(
            "../../../../src/backend/core/llm/config"
          );
          const selector = new IsolatedSelector();
          report.assertToBe(
            "ghost-provider",
            isolatedResolve(),
            "isolated configured provider"
          );
          const resolved = selector.resolveSelection();
          report.assertToBe(
            "provider-default",
            resolved.source,
            "falls all the way through to provider-default"
          );
          report.assertToBe(
            "ghost-provider",
            resolved.provider,
            "unregistered provider returned unchanged"
          );
        });
      } finally {
        if (previous === undefined) delete process.env.HARNESS__LLM__PROVIDER;
        else process.env.HARNESS__LLM__PROVIDER = previous;
      }

      await submitReport(reporter, report, { status: 200, data: {} });
    }
  );

  void itReportsOnFailure(
    "STEP 7 - SAA-4601: resolveSelection uses the configured active model instead of the catalog default",
    async () => {
      const report = newReport();
      const previousProvider = process.env.HARNESS__LLM__PROVIDER;
      const previousModel = process.env.HARNESS__LLM__MODEL;
      process.env.HARNESS__LLM__PROVIDER = "mock";
      process.env.HARNESS__LLM__MODEL = "custom-env-model";
      try {
        const envSelector = new LlmSelector();
        envSelector.setDefaultSelection();
        await envSelector.boot();
        report.assertToBe("mock", envSelector.provider, "env provider booted");
        report.assertToBe(
          "custom-env-model",
          envSelector.modelName,
          "modelName reports the env-configured model"
        );
        const envResolved = envSelector.resolveSelection();
        report.assertToBe("mock", envResolved.provider, "env resolved provider");
        report.assertToBe(
          "custom-env-model",
          envResolved.model,
          "env resolved model is the configured model, not mock-model"
        );
        report.assertToBe(
          "default",
          envResolved.source,
          "active configured model wins through the default attempt"
        );
        report.assertToBe(
          "mock-model",
          MOCK_LLM_MODEL,
          "catalog default remains mock-model"
        );

        const explicitSelector = new LlmSelector();
        explicitSelector.setDefaultSelection();
        await explicitSelector.boot({
          provider: "mock",
          baseUrl: "mock://llm",
          model: "custom-env-model",
        });
        const explicitResolved = explicitSelector.resolveSelection();
        report.assertToBe(
          "custom-env-model",
          explicitSelector.modelName,
          "explicit boot config model is reported"
        );
        report.assertToBe(
          "custom-env-model",
          explicitResolved.model,
          "explicit boot config model resolves"
        );
        report.assertToBe(
          "mock",
          explicitResolved.provider,
          "explicit boot config provider resolves"
        );
        report.assertToContain(
          String(
            explicitSelector.defaultSelectionProblem(
              "mock",
              "custom-env-model"
            ) ?? ""
          ),
          "not offered",
          "custom-env-model is outside the registered mock catalog"
        );
      } finally {
        if (previousProvider === undefined)
          delete process.env.HARNESS__LLM__PROVIDER;
        else process.env.HARNESS__LLM__PROVIDER = previousProvider;
        if (previousModel === undefined) delete process.env.HARNESS__LLM__MODEL;
        else process.env.HARNESS__LLM__MODEL = previousModel;
        new LlmSelector().setDefaultSelection();
      }

      await submitReport(reporter, report, { status: 200, data: {} });
    }
  );

  void itReportsOnFailure(
    "STEP 8 - SAA-4601: a deepseek-like custom model outside the catalog resolves to the active booted model",
    async () => {
      const report = newReport();
      const selector = new LlmSelector();
      selector.setDefaultSelection();
      await selector.boot({
        provider: "deepseek",
        baseUrl: "http://127.0.0.1:1",
        apiKey: "test-key",
        model: "DeepSeek-V4.1-Flash",
      });

      report.assertToBe(
        "deepseek",
        selector.provider,
        "deepseek provider booted without a network call"
      );
      report.assertToBe(
        "DeepSeek-V4.1-Flash",
        selector.modelName,
        "custom deepseek model is the active model"
      );
      const problem = selector.defaultSelectionProblem(
        "deepseek",
        "DeepSeek-V4.1-Flash"
      );
      report.assertToContain(
        String(problem ?? ""),
        "unknown LLM provider",
        "a provider that was only booted is not registered"
      );
      const resolved = selector.resolveSelection();
      report.assertToBe("deepseek", resolved.provider, "resolved provider");
      report.assertToBe(
        "DeepSeek-V4.1-Flash",
        resolved.model,
        "resolved model is the active custom model"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: { resolved, problem },
      });
    }
  );
});
