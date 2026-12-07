import "reflect-metadata";
import { itReportsOnFailure } from "@decaf-ts/for-testing";
import {
  installReporter,
  newReport,
  submitReport,
} from "../tools/support";
import { LlmSelector } from "../../../../src/core/llm/LlmSelector";
import {
  DEFAULT_LLM_MODELS,
  resolveConfiguredLlmProvider,
} from "../../../../src/core/llm/LlmService";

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
        { provider: "mock", model: DEFAULT_LLM_MODELS.mock },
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
        selector.defaultSelectionProblem("mock", DEFAULT_LLM_MODELS.mock),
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
        model: DEFAULT_LLM_MODELS.mock,
      });
      const toDefault = withDefault.resolveSelection({
        provider: "mock",
        model: "not-offered",
      });
      report.assertToBe("default", toDefault.source, "falls back to the default");
      report.assertToBe("mock", toDefault.provider, "default provider");
      report.assertToBe(
        DEFAULT_LLM_MODELS.mock,
        toDefault.model,
        "default model"
      );

      const noRequest = withDefault.resolveSelection();
      report.assertToBe("mock", noRequest.provider, "no request uses the provider");
      report.assertToBe(
        DEFAULT_LLM_MODELS.mock,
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
        DEFAULT_LLM_MODELS[configuredProvider],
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
        model: DEFAULT_LLM_MODELS.mock,
      });
      report.assertToBe(
        DEFAULT_LLM_MODELS.mock,
        selector.modelName,
        "matching default wins over the client model"
      );

      selector.setDefaultSelection({
        provider: "deepseek",
        model: DEFAULT_LLM_MODELS.deepseek,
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
        await jest.isolateModulesAsync(async () => {
          const { LlmSelector: IsolatedSelector } = await import(
            "../../../../src/core/llm/LlmSelector"
          );
          const { resolveConfiguredLlmProvider: isolatedResolve } = await import(
            "../../../../src/core/llm/LlmService"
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
});
