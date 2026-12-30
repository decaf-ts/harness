import "reflect-metadata";
import { itReportsOnFailure } from "@decaf-ts/for-testing";
import {
  installReporter,
  newReport,
  submitReport,
} from "../tools/support";
import { describe } from "vitest";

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

const MOCK_MODELS = [
  "explicit-model",
  "agent-model",
  "session-model",
  "per-agent-default-model",
  "default-model",
  "provider-default-model",
  "string-model",
];

function catalog(): {
  providers: () => Array<{
    id: string;
    models: readonly string[];
    defaultModel: string;
  }>;
} {
  return {
    providers: () => [
      { id: "mock", models: MOCK_MODELS, defaultModel: "default-model" },
    ],
  };
}

describe("agent default model: normalization and documented precedence", () => {
  const reporter = installReporter("unit-agent-default-model");

  void itReportsOnFailure(
    "STEP 1 - normalize, compare and validate model selections",
    async () => {
      const report = newReport();
      const {
        normalizeAgentModelSelection,
        sameAgentModelSelection,
        agentModelSelectionProblem,
        assertValidAgentModelSelection,
      } = await import("../../../../src/backend/core/agent/agent-default-model");

      report.assertToEqual(
        { model: "trimmed" },
        normalizeAgentModelSelection("  trimmed  "),
        "string selection"
      );
      report.assertToEqual(
        { provider: "mock", model: "m" },
        normalizeAgentModelSelection({ provider: " mock ", model: " m " }),
        "object selection"
      );
      report.assertToBe(
        undefined,
        normalizeAgentModelSelection("   "),
        "blank model drops"
      );
      report.assertToBe(
        undefined,
        normalizeAgentModelSelection(undefined),
        "undefined drops"
      );

      report.assertToBe(
        true,
        sameAgentModelSelection(undefined, undefined),
        "both undefined equal"
      );
      report.assertToBe(
        true,
        sameAgentModelSelection({ provider: "mock", model: "m" }, {
          provider: "mock",
          model: "m",
        }),
        "same selection"
      );
      report.assertToBe(
        false,
        sameAgentModelSelection({ provider: "mock", model: "m" }, {
          provider: "mock",
          model: "other",
        }),
        "different model"
      );
      report.assertToBe(
        false,
        sameAgentModelSelection({ provider: "mock", model: "m" }, {
          model: "m",
        }),
        "provider presence differs"
      );

      report.assertToBe(
        undefined,
        agentModelSelectionProblem({ model: "m" }),
        "no catalog accepts"
      );
      report.assertToBe(
        undefined,
        agentModelSelectionProblem({ model: "anything" }, catalog()),
        "selection without provider accepts"
      );
      report.assertToContain(
        String(
          agentModelSelectionProblem(
            { provider: "nope", model: "m" },
            catalog()
          ) ?? ""
        ),
        "unknown LLM provider",
        "unknown provider rejected"
      );
      report.assertToContain(
        String(
          agentModelSelectionProblem(
            { provider: "mock", model: "not-offered" },
            catalog()
          ) ?? ""
        ),
        "not offered",
        "undeclared model rejected"
      );
      report.assertToBe(
        undefined,
        agentModelSelectionProblem({ provider: "mock", model: "explicit-model" }, catalog()),
        "declared model accepts"
      );

      const invalid = capture(() =>
        assertValidAgentModelSelection(
          { provider: "mock", model: "nope" },
          catalog()
        )
      );
      report.assertToBeDefined(invalid, "invalid selection asserts");
      report.assertToBe(400, invalid?.code, "assert error status");
      report.assertToContain(
        String(invalid?.message ?? ""),
        "ConfigurationError",
        "assert error name"
      );

      const valid = capture(() =>
        assertValidAgentModelSelection(
          { provider: "mock", model: "explicit-model" },
          catalog()
        )
      );
      report.assertToBe(undefined, valid, "valid selection does not throw");

      await submitReport(reporter, report, { status: 200, data: {} });
    }
  );

  void itReportsOnFailure(
    "STEP 2 - the registry follows explicit > agent > session > per-agent > default > provider",
    async () => {
      const report = newReport();
      const { AgentDefaultModelRegistry } = await import(
        "../../../../src/backend/core/agent/agent-default-model"
      );

      const registry = new AgentDefaultModelRegistry({
        default: { provider: "mock", model: "default-model" },
        byAgent: {
          "agent-1": { provider: "mock", model: "per-agent-default-model" },
        },
      });
      const cat = catalog();

      const explicit = registry.resolve(
        "agent-1",
        {
          explicit: { provider: "mock", model: "explicit-model" },
          agent: { provider: "mock", model: "agent-model" },
          session: { provider: "mock", model: "session-model" },
          providerDefault: { provider: "mock", model: "provider-default-model" },
        },
        cat
      );
      report.assertToBe("explicit", explicit.selection?.source, "explicit wins");
      report.assertToBe(
        "explicit-model",
        explicit.selection?.model,
        "explicit model"
      );

      const agent = registry.resolve(
        "agent-1",
        {
          agent: { provider: "mock", model: "agent-model" },
          session: { provider: "mock", model: "session-model" },
          providerDefault: { provider: "mock", model: "provider-default-model" },
        },
        cat
      );
      report.assertToBe("agent", agent.selection?.source, "agent wins next");
      report.assertToBe("agent-model", agent.selection?.model, "agent model");

      const session = registry.resolve(
        "agent-1",
        {
          session: { provider: "mock", model: "session-model" },
          providerDefault: { provider: "mock", model: "provider-default-model" },
        },
        cat
      );
      report.assertToBe("session", session.selection?.source, "session wins next");

      const perAgent = registry.resolve(
        "agent-1",
        { providerDefault: { provider: "mock", model: "provider-default-model" } },
        cat
      );
      report.assertToBe(
        "per-agent-default",
        perAgent.selection?.source,
        "per-agent default wins next"
      );
      report.assertToBe(
        "per-agent-default-model",
        perAgent.selection?.model,
        "per-agent default model"
      );

      const defaultSelection = registry.resolve(
        "other-agent",
        { providerDefault: { provider: "mock", model: "provider-default-model" } },
        cat
      );
      report.assertToBe(
        "default",
        defaultSelection.selection?.source,
        "global default wins next"
      );
      report.assertToBe(
        "default-model",
        defaultSelection.selection?.model,
        "global default model"
      );

      const bare = new AgentDefaultModelRegistry();
      const providerDefault = bare.resolve(
        "agent-1",
        { providerDefault: { provider: "mock", model: "provider-default-model" } },
        cat
      );
      report.assertToBe(
        "provider-default",
        providerDefault.selection?.source,
        "provider default last"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: { explicit, agent, session, perAgent, defaultSelection, providerDefault },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 3 - a catalog-invalid candidate is skipped and resolution falls through",
    async () => {
      const report = newReport();
      const { AgentDefaultModelRegistry } = await import(
        "../../../../src/backend/core/agent/agent-default-model"
      );

      const registry = new AgentDefaultModelRegistry({
        default: { provider: "mock", model: "default-model" },
        byAgent: { "agent-1": { provider: "mock", model: "per-agent-default-model" } },
      });
      const cat = catalog();

      const fallToSession = registry.resolve(
        "agent-1",
        {
          explicit: { provider: "mock", model: "not-offered" },
          agent: { provider: "unknown", model: "agent-model" },
          session: { provider: "mock", model: "session-model" },
        },
        cat
      );
      report.assertToBe(
        "session",
        fallToSession.selection?.source,
        "falls through to the next valid layer"
      );
      report.assertToBe(
        "session-model",
        fallToSession.selection?.model,
        "session model selected"
      );
      report.assertToBe(2, fallToSession.skipped.length, "two candidates skipped");
      report.assertToBe(
        "explicit",
        fallToSession.skipped[0]?.source,
        "first skipped is explicit"
      );
      report.assertToContain(
        fallToSession.skipped[0]?.reason,
        "not offered",
        "explicit skip reason"
      );
      report.assertToBe(
        "agent",
        fallToSession.skipped[1]?.source,
        "second skipped is agent"
      );
      report.assertToContain(
        fallToSession.skipped[1]?.reason,
        "unknown LLM provider",
        "agent skip reason"
      );

      const fallToDefault = registry.resolve(
        "agent-1",
        {
          explicit: { provider: "mock", model: "not-offered" },
          agent: { provider: "mock", model: "not-offered-either" },
          session: { provider: "mock", model: "also-not-offered" },
        },
        cat
      );
      report.assertToBe(
        "per-agent-default",
        fallToDefault.selection?.source,
        "invalid explicit/agent/session fall back to the per-agent default"
      );
      report.assertToBe(3, fallToDefault.skipped.length, "three skipped");

      await submitReport(reporter, report, {
        status: 200,
        data: { fallToSession, fallToDefault },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 4 - resolveAgentModelPrecedence handles string selections and empty candidates",
    async () => {
      const report = newReport();
      const { resolveAgentModelPrecedence } = await import(
        "../../../../src/backend/core/agent/agent-default-model"
      );

      const stringResult = resolveAgentModelPrecedence(
        [
          { selection: undefined, source: "explicit" },
          { selection: "  string-model  ", source: "session" },
        ],
        catalog()
      );
      report.assertToBe("session", stringResult.selection?.source, "string wins");
      report.assertToBe(
        "string-model",
        stringResult.selection?.model,
        "string trimmed"
      );
      report.assertToBe(
        undefined,
        stringResult.selection?.provider,
        "string has no provider"
      );
      report.assertToEqual([], stringResult.skipped, "nothing skipped");

      const empty = resolveAgentModelPrecedence([], catalog());
      report.assertToBe(undefined, empty.selection, "no candidates, no selection");
      report.assertToEqual([], empty.skipped, "no candidates, no skips");

      await submitReport(reporter, report, {
        status: 200,
        data: { stringResult, empty },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 5 - Agent.effectiveModel prefers the explicit model then the per-agent default",
    async () => {
      const report = newReport();
      const { Agent } = await import("../../../../src/backend/core/agent/Agent");

      const explicit = new Agent({
        sessionId: "s1",
        model: { provider: "mock", model: "explicit-model" },
        defaultModel: { provider: "mock", model: "default-model" },
      });
      report.assertToEqual(
        { provider: "mock", model: "explicit-model" },
        explicit.effectiveModel,
        "explicit model wins"
      );

      const fallback = new Agent({
        sessionId: "s2",
        defaultModel: { provider: "mock", model: "default-model" },
      });
      report.assertToEqual(
        { provider: "mock", model: "default-model" },
        fallback.effectiveModel,
        "default model used when explicit absent"
      );

      const bare = new Agent({ sessionId: "s3" });
      report.assertToBe(undefined, bare.effectiveModel, "no selection at all");

      await submitReport(reporter, report, {
        status: 200,
        data: {
          explicit: explicit.effectiveModel,
          fallback: fallback.effectiveModel,
        },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 6 - registry config round-trips and returns detached selections",
    async () => {
      const report = newReport();
      const { AgentDefaultModelRegistry } = await import(
        "../../../../src/backend/core/agent/agent-default-model"
      );

      const registry = new AgentDefaultModelRegistry();
      registry.applyConfig({
        provider: " mock ",
        model: " default-model ",
        agents: { " agent-1 ": { provider: " mock ", model: " string-model " } },
      });

      report.assertToEqual(
        { provider: "mock", model: "default-model" },
        registry.defaultSelection,
        "default selection normalized"
      );
      report.assertToEqual(
        { provider: "mock", model: "string-model" },
        registry.agentSelection("agent-1"),
        "per-agent selection normalized"
      );
      report.assertToEqual(
        {
          provider: "mock",
          model: "default-model",
          agents: { "agent-1": { provider: "mock", model: "string-model" } },
        },
        registry.toConfig(),
        "config round-trip"
      );

      const detached = registry.defaultSelection!;
      detached.model = "mutated";
      report.assertToBe(
        "default-model",
        registry.defaultSelection?.model,
        "default selection is a detached copy"
      );

      registry.setDefault(undefined);
      report.assertToBe(
        undefined,
        registry.defaultSelection,
        "setDefault(undefined) clears"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: { config: registry.toConfig() },
      });
    }
  );
});
