import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { Adapter } from "@decaf-ts/core";
import { itReportsOnFailure } from "@decaf-ts/for-testing";
import { EventBus } from "../../../../src/backend/core/events/EventBus";
import { SessionLogService } from "../../../../src/backend/core/session/SessionLogService";
import { SystemPromptService } from "../../../../src/backend/core/prompt/SystemPromptService";
import { PlanModeService } from "../../../../src/backend/core/plan/PlanModeService";
import { ExitPlanModeTool } from "../../../../src/backend/core/plan/tools";
import type { InteractionService } from "../../../../src/backend/core/interaction/InteractionService";
import {
  PLAN_APPROVE_LABEL,
  PLAN_KEEP_PLANNING_LABEL,
  PLAN_REVIEW_ID,
} from "../../../../src/backend/core/plan/types";
import type { ToolExecutionContext, ToolOutput } from "../../../../src/backend/core/tools/Tool";
import {
  installReporter,
  newReport,
  submitReport,
} from "../tools/support";
import { InteractionCancelledError, QuestionUnavailableError } from "../../../../src/backend/core/interaction/errors";
import { describe, beforeEach, afterEach } from "vitest";

interface RecordedAsk {
  sessionId: string;
  questions: Array<{
    id?: string;
    options?: Array<{ label: string }>;
  }>;
}

class FakeInteractions {
  readonly calls: RecordedAsk[] = [];
  answer: { answers: Array<{ id?: string; selected: string[]; custom?: string }> } =
    { answers: [] };
  error?: Error;

  async askQuestions(
    sessionId: string,
    questions: RecordedAsk["questions"]
  ): Promise<{ answers: Array<{ id?: string; selected: string[]; custom?: string }> }> {
    this.calls.push({ sessionId, questions });
    if (this.error) throw this.error;
    return this.answer;
  }
}

describe("ExitPlanModeTool (unit)", () => {
  const reporter = installReporter("unit-exit-plan-mode");
  const cleanups: Array<() => void> = [];

  let bus: EventBus;
  let sessions: SessionLogService;
  let prompts: SystemPromptService;
  let planMode: PlanModeService;
  let interactions: FakeInteractions;
  let tool: ExitPlanModeTool;
  let alias: string;
  let sessionId: string;
  let context: ToolExecutionContext;

  const track = <T extends () => void>(dispose: T): T => {
    cleanups.push(dispose);
    return dispose;
  };

  beforeEach(async () => {
    bus = new EventBus();
    bus.clear();
    sessions = new SessionLogService();
    alias = `harness-exit-plan-unit-${randomUUID()}`;
    await sessions.initialize({ adapter: "ram", alias });
    prompts = new SystemPromptService();
    planMode = new PlanModeService();
    track(planMode.initialize({ sessions, prompts, bus }));
    interactions = new FakeInteractions();
    tool = new ExitPlanModeTool(
      planMode,
      interactions as unknown as InteractionService
    );
    const session = await sessions.createSession({ title: "exit plan unit" });
    sessionId = session.sessionId;
    context = {
      sessionId,
      workspaceRoot: process.cwd(),
      workingDirectory: process.cwd(),
    };
  });

  afterEach(() => {
    while (cleanups.length) {
      const dispose = cleanups.pop();
      if (dispose) dispose();
    }
    bus.clear();
    Adapter.unregister(alias);
  });

  void itReportsOnFailure(
    "refuses outside plan mode and without a markdown heading, then asks one plan-review question",
    async () => {
      const outside = (await tool.execute(
        { plan: "# Plan\n\nDo the work" },
        context
      )) as ToolOutput;

      await planMode.enter(sessionId);
      const noHeading = (await tool.execute(
        { plan: "Do the work" },
        context
      )) as ToolOutput;
      const callsAfterInvalid = interactions.calls.length;

      interactions.answer = {
        answers: [
          { id: PLAN_REVIEW_ID, selected: [PLAN_KEEP_PLANNING_LABEL] },
        ],
      };
      const reviewed = (await tool.execute(
        { plan: "# Plan\n\nDo the work" },
        context
      )) as ToolOutput;

      const call = interactions.calls[0];
      const report = newReport();
      report.assertToBe(true, outside.isError, "outside plan mode isError");
      report.assertToBe(
        "PLAN_NOT_ACTIVE",
        outside.error?.code,
        "outside plan mode error code"
      );
      report.assertToBe(
        0,
        callsAfterInvalid,
        "no review outside plan mode or for an invalid plan"
      );
      report.assertToBe(true, noHeading.isError, "invalid plan isError");
      report.assertToBe(
        "PLAN_INVALID",
        noHeading.error?.code,
        "invalid plan error code"
      );
      report.assertToBe(true, reviewed.isError, "keep planning isError");
      report.assertToBe(1, interactions.calls.length, "one review ask");
      report.assertToBe(sessionId, call.sessionId, "review session id");
      report.assertToBe(1, call.questions.length, "one review question");
      report.assertToBe(PLAN_REVIEW_ID, call.questions[0].id, "review question id");
      report.assertToEqual(
        [PLAN_APPROVE_LABEL, PLAN_KEEP_PLANNING_LABEL],
        (call.questions[0].options ?? []).map((option) => option.label),
        "review option labels"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: { outside, noHeading, reviewed, call },
      });
    }
  );

  void itReportsOnFailure(
    "exits plan mode on a clean Approve selection",
    async () => {
      await planMode.enter(sessionId);
      interactions.answer = {
        answers: [{ id: PLAN_REVIEW_ID, selected: [PLAN_APPROVE_LABEL] }],
      };

      const output = (await tool.execute(
        { plan: "# Plan\n\nCarry it out" },
        context
      )) as ToolOutput;
      const state = await planMode.get(sessionId);

      const report = newReport();
      report.assertToBe(false, Boolean(output.isError), "approve isError falsy");
      report.assertToBe(true, output.meta?.approved, "approve meta");
      report.assertToBe(
        "Plan approved — plan mode exited; carry out the plan starting with your next step.",
        output.content,
        "approve content"
      );
      report.assertToEqual(
        { active: false, entered: true },
        state,
        "plan mode exits after approval"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: { output, state },
      });
    }
  );

  void itReportsOnFailure(
    "requests revision for keep planning, custom feedback, and multi-select answers",
    async () => {
      await planMode.enter(sessionId);

      interactions.answer = {
        answers: [
          {
            id: PLAN_REVIEW_ID,
            selected: [PLAN_KEEP_PLANNING_LABEL],
            custom: "Add integration tests",
          },
        ],
      };
      const keepPlanning = (await tool.execute(
        { plan: "# Plan\n\nDraft" },
        context
      )) as ToolOutput;

      interactions.answer = {
        answers: [
          {
            id: PLAN_REVIEW_ID,
            selected: [PLAN_APPROVE_LABEL],
            custom: "One more requirement",
          },
        ],
      };
      const approveWithCustom = (await tool.execute(
        { plan: "# Plan\n\nDraft" },
        context
      )) as ToolOutput;

      interactions.answer = {
        answers: [
          {
            id: PLAN_REVIEW_ID,
            selected: [PLAN_APPROVE_LABEL, PLAN_KEEP_PLANNING_LABEL],
          },
        ],
      };
      const multiSelect = (await tool.execute(
        { plan: "# Plan\n\nDraft" },
        context
      )) as ToolOutput;
      const state = await planMode.get(sessionId);

      const report = newReport();
      report.assertToBe(true, keepPlanning.isError, "keep planning isError");
      report.assertToBe(
        "PLAN_REVISION_REQUESTED",
        keepPlanning.error?.code,
        "keep planning error code"
      );
      report.assertToContain(
        keepPlanning.error?.message ?? "",
        "Add integration tests",
        "keep planning feedback in message"
      );
      report.assertToBe(
        "PLAN_REVISION_REQUESTED",
        approveWithCustom.error?.code,
        "approve + custom error code"
      );
      report.assertToContain(
        approveWithCustom.error?.message ?? "",
        "One more requirement",
        "approve + custom feedback in message"
      );
      report.assertToBe(
        "PLAN_REVISION_REQUESTED",
        multiSelect.error?.code,
        "multi-select error code"
      );
      report.assertToEqual(
        { active: true, entered: true },
        state,
        "plan mode stays active after revision requests"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: { keepPlanning, approveWithCustom, multiSelect, state },
      });
    }
  );

  void itReportsOnFailure(
    "stays in plan mode at once when nobody can review the plan",
    async () => {
      await planMode.enter(sessionId);
      interactions.error = new QuestionUnavailableError();
      const output = (await tool.execute(
        { plan: "# Plan\n\nCarry it out" },
        context
      )) as ToolOutput;
      const state = await planMode.get(sessionId);
      const report = newReport();
      report.assertToBe("PLAN_REVIEW_UNAVAILABLE", output.error?.code, "error code");
      report.assertToContain(output.content, "complete plan as your final answer", "what to do instead");
      report.assertToEqual({ active: true, entered: true }, state, "plan mode stays on");
      await submitReport(reporter, report, { status: 200, data: { output, state } });
    }
  );

  void itReportsOnFailure(
    "reports the server stop with its own plan-review text",
    async () => {
      await planMode.enter(sessionId);
      interactions.error = new (InteractionCancelledError as any)(
        "Harness question interaction ended: server stopped",
        "stopped"
      );
      const output = (await tool.execute(
        { plan: "# Plan\n\nCarry it out" },
        context
      )) as ToolOutput;
      const state = await planMode.get(sessionId);
      const report = newReport();
      report.assertToBe(true, output.isError, "stop isError");
      report.assertToBe(
        "PLAN_REVIEW_INTERRUPTED",
        output.error?.code,
        "stop error code"
      );
      report.assertToContain(
        output.content,
        "server stopped",
        "stop text names the server stop"
      );
      report.assertToBe(
        false,
        output.content.includes("dismissed"),
        "stop text is not the user dismissal"
      );
      report.assertToEqual(
        { active: true, entered: true },
        state,
        "plan mode stays active after the server stop"
      );
      await submitReport(reporter, report, { status: 200, data: { output } });
    }
  );
});
