import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { Adapter, Context, Service } from "@decaf-ts/core";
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
import { LlmRoutingService } from "../../../src/backend/core/ai/routing/LlmRoutingService";
import { aiBundle } from "../../../src/backend/plugins/builtin/ai.bundle";
import type { BundleContext } from "../../../src/backend/plugins/types";
import { afterEach, beforeEach, describe } from "vitest";

const MODEL = "mock-model";

describe("Cost plugin disabled at run level (integration)", () => {
  const reporter = installReporter("integration-ai-cost-disable");
  const workspaceRoot = process.cwd();
  const cleanups: Array<() => void> = [];
  const ORIGINAL_COST_ENV = process.env.HARNESS__AI__COST;

  let bus: EventBus;
  let sessions: SessionLogService;
  let tools: ToolRegistry;
  let loop: AgentLoopService;
  let mock: MockLlmService;
  let sessionId: string;
  let adapterAlias: string;

  const track = <T extends () => void>(dispose: T): T => {
    cleanups.push(dispose);
    return dispose;
  };

  beforeEach(async () => {
    bus = new EventBus();
    bus.clear();
    sessions = new SessionLogService();
    adapterAlias = `harness-ai-cost-disable-${randomUUID()}`;
    await sessions.initialize({ adapter: "ram", alias: adapterAlias });
    tools = new ToolRegistry();
    tools.configure({
      guardMode: "auto",
      workspaceRoot,
      approvalHandler: undefined,
      maxConcurrent: 1,
    });
    loop = new AgentLoopService();
    mock = new MockLlmService();
    await mock.boot({
      provider: "mock",
      baseUrl: "mock://llm",
      model: MODEL,
      responses: [
        {
          text: "cost disabled",
          finishReason: "stop",
          usage: { inputTokens: 40, outputTokens: 8, totalTokens: 48 },
        },
      ] as any,
    });
    const session = await sessions.createSession({ title: "cost disable", model: MODEL });
    sessionId = session.sessionId;
  });

  afterEach(() => {
    if (ORIGINAL_COST_ENV === undefined) delete process.env.HARNESS__AI__COST;
    else process.env.HARNESS__AI__COST = ORIGINAL_COST_ENV;
    while (cleanups.length) {
      const dispose = cleanups.pop();
      if (dispose) dispose();
    }
    bus.clear();
    Adapter.unregister(adapterAlias);
  });

  void itReportsOnFailure(
    "runs a real turn with HARNESS__AI__COST=false and records no cost rows",
    async () => {
      process.env.HARNESS__AI__COST = "false";

      const cost = Service.get<CostService>("harness-cost");
      cost.dispose();
      cost.clear();

      const effects: Array<() => void> = [];
      aiBundle.register({
        bus,
        sessions,
        context: new Context(),
        llm: { providers: () => [] },
        effect: (disposer: () => void) => {
          effects.push(disposer);
          track(disposer);
        },
      } as unknown as BundleContext);

      const result = await loop.runTurn(sessionId, "hello", {
        llm: mock,
        model: { provider: "mock", model: MODEL },
      });

      const report = newReport();

      // The AI bundle did run (routing was mounted) and only skipped cost.
      report.assertToBeGreaterThan(
        0,
        effects.length,
        "ai bundle registered effects (routing mounted)"
      );
      const routing = Service.get<LlmRoutingService>("harness-ai-routing");
      report.assertToBe(
        "function",
        typeof routing.resolve,
        "routing service is live when cost is disabled"
      );

      // The turn completed end to end despite cost being disabled.
      const types = result.events.map((event) => event.type);
      report.assertToBe(true, types.includes("turn/end"), "durable turn/end present");
      report.assertToBe(
        true,
        types.includes("assistant/message"),
        "durable assistant/message present"
      );
      report.assertToBe(1, result.steps, "turn executed one step");
      report.assertToBe(false, result.cancelled, "turn completed, not cancelled");
      const turnEnd = result.events.find((event) => event.type === "turn/end");
      report.assertToBe("done", turnEnd?.payload.status, "turn/end status");

      // The real assistant/message emitter fired on the session log, but no
      // cost subscriber folded it.
      const history = await sessions.history(sessionId);
      report.assertToBe(
        1,
        history.filter((event) => event.type === "assistant/message").length,
        "assistant/message was really emitted"
      );
      report.assertToBe(0, cost.rows().length, "no cost rows recorded");

      await submitReport(reporter, report, {
        status: 200,
        data: { events: types, rows: cost.rows().length },
      });
    }
  );
});
