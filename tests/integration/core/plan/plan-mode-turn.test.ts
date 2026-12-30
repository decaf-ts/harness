import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { Adapter } from "@decaf-ts/core";
import { itReportsOnFailure } from "@decaf-ts/for-testing";
import { EventBus } from "../../../../src/backend/core/events/EventBus";
import { SessionLogService } from "../../../../src/backend/core/session/SessionLogService";
import { SystemPromptService } from "../../../../src/backend/core/prompt/SystemPromptService";
import { ToolRegistry } from "../../../../src/backend/core/tools/ToolRegistry";
import { AgentLoopService } from "../../../../src/backend/core/agent/AgentLoopService";
import { MockLlmService } from "../../../../src/backend/core/llm/MockLlmService";
import { InteractionService } from "../../../../src/backend/core/interaction/InteractionService";
import { PlanModeService } from "../../../../src/backend/core/plan/PlanModeService";
import { registerPlanModeTools } from "../../../../src/backend/core/plan/tools";
import {
  DEFAULT_PLAN_MODE_SECTION,
  PLAN_APPROVE_LABEL,
  PLAN_KEEP_PLANNING_LABEL,
  PLAN_POLICY_SECTION,
  PLAN_REVIEW_ID,
} from "../../../../src/backend/core/plan/types";
import type { SessionEvent } from "../../../../src/shared/session/models";
import {
  installReporter,
  newReport,
  submitReport,
  waitFor,
} from "../../../unit/core/tools/support";
import { afterEach, beforeEach, describe } from "vitest";

describe("integration: planned turn end-to-end (AgentLoopService + MockLlmService)", () => {
  const reporter = installReporter("integration-plan-turn");
  const cleanups: Array<() => void> = [];

  let bus: EventBus;
  let sessions: SessionLogService;
  let prompts: SystemPromptService;
  let tools: ToolRegistry;
  let interactions: InteractionService;
  let planMode: PlanModeService;
  let loop: AgentLoopService;
  let mock: MockLlmService;
  let sessionsAlias: string;
  let interactionsAlias: string;
  let sessionId: string;

  const track = <T extends () => void>(dispose: T): T => {
    cleanups.push(dispose);
    return dispose;
  };

  const bootMock = async (): Promise<void> => {
    mock = new MockLlmService();
    await mock.boot({
      provider: "mock",
      baseUrl: "mock://llm",
      model: "mock-model",
      responses: [
        {
          toolCalls: [
            {
              id: "call-exit-plan",
              name: "exit_plan_mode",
              arguments: JSON.stringify({
                plan: "# Plan\n\n1. Inspect the workspace.\n2. Apply the change.",
              }),
            },
          ],
          finishReason: "tool-calls",
        },
        {
          text: "Plan carried out.",
          finishReason: "stop",
        },
      ],
    });
  };

  const nextPlanEvent = (events: SessionEvent[]): SessionEvent =>
    events.filter((event) => event.type === "tool/result").slice(-1)[0];

  beforeEach(async () => {
    bus = new EventBus();
    bus.clear();
    sessions = new SessionLogService();
    sessionsAlias = `harness-plan-it-sessions-${randomUUID()}`;
    await sessions.initialize({ adapter: "ram", alias: sessionsAlias });
    prompts = new SystemPromptService();
    tools = new ToolRegistry();
    tools.configure({
      guardMode: "auto",
      workspaceRoot: process.cwd(),
      approvalHandler: undefined,
      maxConcurrent: 1,
    });

    planMode = new PlanModeService();
    track(planMode.initialize({ sessions, prompts, bus }));

    interactionsAlias = `harness-plan-it-interactions-${randomUUID()}`;
    interactions = new InteractionService();
    interactions.attachSurface();
    await interactions.initialize({ adapter: "ram", alias: interactionsAlias });
    track(registerPlanModeTools(tools, { planMode, interactions }));

    loop = new AgentLoopService();
    await bootMock();

    const session = await sessions.createSession({ title: "planned turn" });
    sessionId = session.sessionId;
    await planMode.enter(sessionId);
  });

  afterEach(async () => {
    while (cleanups.length) {
      const dispose = cleanups.pop();
      if (dispose) dispose();
    }
    await interactions.dispose();
    bus.clear();
    Adapter.unregister(sessionsAlias);
    Adapter.unregister(interactionsAlias);
  });

  void itReportsOnFailure(
    "approves the reviewed plan and exits plan mode",
    async () => {
      const assembly = await prompts.assemble({ sessionId });
      const policy = assembly.sections.find(
        (section) => section.name === PLAN_POLICY_SECTION
      );

      const turn = loop.runTurn(sessionId, "plan the work", {
        llm: mock,
        model: "mock-model",
      });

      const [pending] = await waitFor(
        () => interactions.listPending(sessionId),
        (rows) => Array.isArray(rows) && rows.length === 1,
        10000
      );
      const question = pending.payload.questions?.[0];

      await interactions.submit(pending.id, {
        answer: {
          answers: [
            { id: PLAN_REVIEW_ID, selected: [PLAN_APPROVE_LABEL] },
          ],
        },
      });

      const result = await turn;
      const toolResult = (
        nextPlanEvent(result.events).payload as Record<string, any>
      ).result;
      const state = await planMode.get(sessionId);

      const report = newReport();
      report.assertToBeDefined(policy, "policy section present after enter");
      report.assertToContain(
        policy?.text ?? "",
        DEFAULT_PLAN_MODE_SECTION,
        "policy section carries default guidance"
      );
      report.assertToBe(PLAN_REVIEW_ID, question?.id, "review question id");
      report.assertToEqual(
        [PLAN_APPROVE_LABEL, PLAN_KEEP_PLANNING_LABEL],
        (question?.options ?? []).map((option) => option.label),
        "review option labels"
      );
      report.assertToBe(false, toolResult.isError, "approved tool result");
      report.assertToBe(
        "Plan approved — plan mode exited; carry out the plan starting with your next step.",
        toolResult.content,
        "approved tool content"
      );
      report.assertToEqual(
        { active: false, entered: true },
        state,
        "plan mode inactive after approval"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: { policy: policy?.text, question, toolResult, state },
      });
    }
  );

  void itReportsOnFailure(
    "keeps plan mode active when the user keeps planning",
    async () => {
      const turn = loop.runTurn(sessionId, "plan the work again", {
        llm: mock,
        model: "mock-model",
      });

      const [pending] = await waitFor(
        () => interactions.listPending(sessionId),
        (rows) => Array.isArray(rows) && rows.length === 1,
        10000
      );

      await interactions.submit(pending.id, {
        answer: {
          answers: [
            {
              id: PLAN_REVIEW_ID,
              selected: [PLAN_KEEP_PLANNING_LABEL],
              custom: "Add a rollback step",
            },
          ],
        },
      });

      const result = await turn;
      const toolResult = (
        nextPlanEvent(result.events).payload as Record<string, any>
      ).result;
      const state = await planMode.get(sessionId);

      const report = newReport();
      report.assertToBe(true, toolResult.isError, "revision tool result isError");
      report.assertToBe(
        "PLAN_REVISION_REQUESTED",
        toolResult.error?.code,
        "revision error code"
      );
      report.assertToContain(
        toolResult.content,
        "Add a rollback step",
        "revision feedback reaches the model"
      );
      report.assertToEqual(
        { active: true, entered: true },
        state,
        "plan mode stays active after revision request"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: { toolResult, state },
      });
    }
  );
});
