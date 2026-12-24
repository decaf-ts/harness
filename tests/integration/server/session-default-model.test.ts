import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { Adapter } from "@decaf-ts/core";
import { RamAdapter } from "@decaf-ts/core/ram";
import { itReportsOnFailure } from "@decaf-ts/for-testing";
import {
  installReporter,
  newReport,
  submitReport,
} from "../../unit/core/tools/support";
import { LlmSelector } from "../../../src/backend/core/llm/LlmSelector";
import { SessionLogService } from "../../../src/backend/core/session/SessionLogService";
import { SessionGraphInvolvementService } from "../../../src/backend/core/session/graphInvolvement";
import { SessionsApiService } from "../../../src/backend/server/services/SessionsApiService";
import { describe } from "vitest";

describe("SAA-4601 integration: session creation persists the active configured model", () => {
  const reporter = installReporter("integration-server-session-default-model");

  void itReportsOnFailure(
    "STEP 1 - SessionsApiService.create({}) persists the booted model and provider",
    async () => {
      const report = newReport();
      const previousProvider = process.env.HARNESS__LLM__PROVIDER;
      const previousModel = process.env.HARNESS__LLM__MODEL;
      process.env.HARNESS__LLM__PROVIDER = "mock";
      process.env.HARNESS__LLM__MODEL = "custom-env-model";
      const alias = `harness-session-default-model-${randomUUID()}`;
      let sessionId: string | undefined;
      try {
        const adapter = new RamAdapter({ user: "harness" }, alias);
        await adapter.initialize();
        Adapter.setCurrent(alias);
        const sessions = new SessionLogService();
        await sessions.initialize({ adapter: "ram", alias });
        const graph = new SessionGraphInvolvementService();
        (graph as unknown as { sessions: SessionLogService }).sessions = sessions;
        const llm = new LlmSelector();
        await llm.boot();
        report.assertToBe("mock", llm.provider, "active provider is mock");
        report.assertToBe(
          "custom-env-model",
          llm.modelName,
          "active model is the env-configured model"
        );

        const api = new SessionsApiService();
        const injected = api as unknown as {
          sessions: SessionLogService;
          graphSignalService: SessionGraphInvolvementService;
          llm: LlmSelector;
          agents: unknown;
        };
        injected.sessions = sessions;
        injected.graphSignalService = graph;
        injected.llm = llm;
        injected.agents = {};

        const created = await api.create({});
        sessionId = created.sessionId;
        report.assertToBe("custom-env-model", created.model, "created model");
        report.assertToBe("mock", created.provider, "created provider");

        const persisted = await sessions.getSession(created.sessionId);
        report.assertToBe(
          "custom-env-model",
          persisted.model,
          "persisted model"
        );
        report.assertToBe("mock", persisted.provider, "persisted provider");
      } finally {
        if (previousProvider === undefined)
          delete process.env.HARNESS__LLM__PROVIDER;
        else process.env.HARNESS__LLM__PROVIDER = previousProvider;
        if (previousModel === undefined) delete process.env.HARNESS__LLM__MODEL;
        else process.env.HARNESS__LLM__MODEL = previousModel;
        try {
          Adapter.unregister(alias);
        } catch {
          // the adapter was never registered
        }
      }

      await submitReport(reporter, report, {
        status: 200,
        data: { sessionId },
      });
    }
  );
});
