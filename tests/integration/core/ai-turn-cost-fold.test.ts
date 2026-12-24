import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { Adapter } from "@decaf-ts/core";
import { itReportsOnFailure } from "@decaf-ts/for-testing";
import {
  installReporter,
  newReport,
  submitReport,
} from "../../unit/core/tools/support";
import { EventBus } from "../../../src/backend/core/events/EventBus";
import { SessionLogService } from "../../../src/backend/core/session/SessionLogService";
import { ToolRegistry } from "../../../src/backend/core/tools/ToolRegistry";
import { AgentLoopService } from "../../../src/backend/core/agent/AgentLoopService";
import { MockLlmService } from "../../../src/backend/core/llm/MockLlmService";
import { CostService } from "../../../src/backend/core/cost/CostService";
import type { LlmModelProviderDescriptor } from "../../../src/backend/core/ai/models";
import { EchoTool } from "./fixtures/echo.tool";
import { afterEach, beforeEach, describe } from "vitest";

// A custom provider/model with a non-zero rate card, so the assertion proves
// the cost was actually computed from the rate card (the built-in mock rate is
// zero and would make a `totalCost` check vacuously pass).
const PROVIDER = "acme";
const MODEL = "acme-chat";
const PRICE = {
  inputPerMillion: 2,
  outputPerMillion: 4,
  currency: "USD",
} as const;

const PROJECT_ID = "project-c0ffee";
const TASK_ID = "task-c0ffee";

function providerCatalog(): LlmModelProviderDescriptor[] {
  return [
    {
      id: PROVIDER,
      models: [{ provider: PROVIDER, model: MODEL, pricing: { ...PRICE } }],
    },
  ];
}

function costOf(inputTokens: number, outputTokens: number): number {
  return (
    (inputTokens * PRICE.inputPerMillion) / 1_000_000 +
    (outputTokens * PRICE.outputPerMillion) / 1_000_000
  );
}

function close(actual: number, expected: number, epsilon = 1e-12): boolean {
  return Math.abs(actual - expected) <= epsilon;
}

describe("Agent turn -> one cost row per model call (integration)", () => {
  const reporter = installReporter("integration-ai-turn-cost-fold");
  const workspaceRoot = process.cwd();
  const cleanups: Array<() => void> = [];

  let bus: EventBus;
  let sessions: SessionLogService;
  let tools: ToolRegistry;
  let loop: AgentLoopService;
  let mock: MockLlmService;
  let cost: CostService;
  let echo: EchoTool;
  let sessionId: string;
  let adapterAlias: string;

  const track = <T extends () => void>(dispose: T): T => {
    cleanups.push(dispose);
    return dispose;
  };

  const bootMock = async (
    responses: Array<Record<string, any>>
  ): Promise<MockLlmService> => {
    mock = new MockLlmService();
    await mock.boot({
      provider: "mock",
      baseUrl: "mock://llm",
      model: "mock-model",
      responses: responses as any,
    });
    return mock;
  };

  beforeEach(async () => {
    bus = new EventBus();
    bus.clear();
    sessions = new SessionLogService();
    adapterAlias = `harness-ai-cost-fold-${randomUUID()}`;
    await sessions.initialize({ adapter: "ram", alias: adapterAlias });
    tools = new ToolRegistry();
    tools.configure({
      guardMode: "auto",
      workspaceRoot,
      approvalHandler: undefined,
      maxConcurrent: 1,
    });
    loop = new AgentLoopService();
    // `new` resolves the registered `harness-cost` singleton; using the class
    // as a value also loads its decorator side effect in this test module.
    cost = new CostService();
    cost.initialize({ bus, sessions, providers: providerCatalog() });
    echo = new EchoTool();
    track(tools.register(echo));
    const session = await sessions.createSession({
      title: "cost fold",
      model: MODEL,
    });
    sessionId = session.sessionId;
  });

  afterEach(() => {
    cost.dispose();
    while (cleanups.length) {
      const dispose = cleanups.pop();
      if (dispose) dispose();
    }
    bus.clear();
    Adapter.unregister(adapterAlias);
  });

  void itReportsOnFailure(
    "folds exactly one priced cost row per real assistant message",
    async () => {
      const firstUsage = { inputTokens: 1000, outputTokens: 200, totalTokens: 1200 };
      const secondUsage = { inputTokens: 300, outputTokens: 100, totalTokens: 400 };
      await bootMock([
        {
          toolCalls: [
            {
              id: "call-1",
              name: "echo",
              arguments: JSON.stringify({ text: "hi" }),
            },
          ],
          finishReason: "tool-calls",
          usage: firstUsage,
        },
        {
          text: "done",
          finishReason: "stop",
          usage: secondUsage,
        },
      ]);

      const result = await loop.runTurn(sessionId, "hello agent", {
        llm: mock,
        model: { provider: PROVIDER, model: MODEL },
        projectId: PROJECT_ID,
        taskId: TASK_ID,
      });

      const report = newReport();
      const assistantEvents = result.events.filter(
        (event) => event.type === "assistant/message"
      );
      const rows = cost.rows(sessionId);

      report.assertToBe(2, result.steps, "turn executed two model calls");
      report.assertToBe(2, assistantEvents.length, "durable assistant messages");
      report.assertToBe(
        assistantEvents.length,
        rows.length,
        "exactly one cost row per assistant message"
      );
      report.assertToBe(0, cost.errorsSeen().length, "no cost ingest errors");

      // The real assistant/message emitter (not a hand-dispatched fixture)
      // must have supplied the provider/model attribution that the cost fold
      // reads. Assert it on the durable event itself before trusting the row.
      report.assertToEqual(
        [PROVIDER, PROVIDER],
        assistantEvents.map((event) => event.payload.provider),
        "assistant events carry the routed provider"
      );
      report.assertToEqual(
        [MODEL, MODEL],
        assistantEvents.map((event) => event.payload.model),
        "assistant events carry the routed model"
      );

      const expectedStepIds = ["0", "1"].map(
        (step) => `${result.turnId}:${step}`
      );
      report.assertToEqual(
        expectedStepIds,
        rows.map((row) => row.stepId),
        "one row attributed to each step"
      );

      for (let index = 0; index < rows.length; index += 1) {
        const row = rows[index];
        const usage = index === 0 ? firstUsage : secondUsage;
        const label = `row ${index}`;
        report.assertToBe(PROVIDER, row.provider, `${label} provider`);
        report.assertToBe(MODEL, row.model, `${label} model`);
        report.assertToBe(result.agent.id, row.agentId, `${label} agent id`);
        report.assertToBe(result.turnId, row.runId, `${label} run id defaults to turn id`);
        report.assertToBe(sessionId, row.sessionId, `${label} session id`);
        report.assertToBe(PROJECT_ID, row.projectId, `${label} project id`);
        report.assertToBe(TASK_ID, row.taskId, `${label} task id`);
        report.assertToBe(usage.inputTokens, row.inputTokens, `${label} input tokens`);
        report.assertToBe(usage.outputTokens, row.outputTokens, `${label} output tokens`);
        report.assertToBe(true, row.priceKnown, `${label} price known`);
        report.assertToBe("USD", row.currency, `${label} currency`);
        report.assertToBe(
          true,
          close(
            row.totalCost,
            costOf(usage.inputTokens, usage.outputTokens)
          ),
          `${label} totalCost uses the rate card`
        );
        report.assertToBe(
          true,
          close(row.inputCost, (usage.inputTokens * PRICE.inputPerMillion) / 1_000_000),
          `${label} inputCost uses the rate card`
        );
        report.assertToBe(
          true,
          close(row.outputCost, (usage.outputTokens * PRICE.outputPerMillion) / 1_000_000),
          `${label} outputCost uses the rate card`
        );
        report.assertToEqual(
          ["currency", "inputPerMillion", "outputPerMillion"],
          Object.keys(row.priceSnapshot ?? {}).sort(),
          `${label} priceSnapshot carries only rate fields and currency`
        );
        report.assertToEqual(
          {
            inputPerMillion: PRICE.inputPerMillion,
            outputPerMillion: PRICE.outputPerMillion,
            currency: PRICE.currency,
          },
          row.priceSnapshot,
          `${label} priceSnapshot values`
        );
      }

      const totals = cost.totals(sessionId);
      report.assertToBe(2, totals.calls, "totals count two calls");
      report.assertToBe(
        true,
        close(
          totals.totalCost,
          costOf(firstUsage.inputTokens, firstUsage.outputTokens) +
            costOf(secondUsage.inputTokens, secondUsage.outputTokens)
        ),
        "aggregate totalCost sums the per-call rate-card costs"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: {
          turnId: result.turnId,
          rows: rows.map((row) => ({
            stepId: row.stepId,
            provider: row.provider,
            model: row.model,
            totalCost: row.totalCost,
          })),
        },
      });
    }
  );
});
