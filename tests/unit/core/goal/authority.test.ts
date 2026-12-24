import { itReportsOnFailure } from "@decaf-ts/for-testing";
import { randomUUID } from "node:crypto";
import { ToolRegistry } from "../../../../src/backend/core/tools/ToolRegistry";
import {
  completionAuthority,
  requireDirectHuman,
} from "../../../../src/backend/core/goal/authority";
import { registerGoalTools } from "../../../../src/backend/core/goal/tools";
import { resolveTurnAuthority } from "../../../../src/backend/core/goal/state";
import type {
  GoalTurnAuthority,
  GoalView,
} from "../../../../src/backend/core/goal/types";
import type { SessionEvent } from "../../../../src/shared/session/models";
import {
  bootGoalHarness,
  captureError,
  goalRoundMessage,
  humanMessage,
  installReporter,
  newReport,
  openTurn,
  submitReport,
  toolCall,
  type GoalHarness,
} from "./support";
import { describe, beforeEach, afterEach } from "vitest";

const turnStart = (): Pick<SessionEvent, "type" | "payload"> => ({
  type: "turn/start",
  payload: { turnId: randomUUID() },
});
const userEvent = (
  message: Record<string, any>
): Pick<SessionEvent, "type" | "payload"> => ({
  type: "user/message",
  payload: message,
});

const goalView = (overrides: Partial<GoalView> = {}): GoalView => ({
  id: "goal-authority",
  revision: 2,
  objective: "authority target",
  phase: "active",
  maxGoalRounds: 5,
  roundsStarted: 3,
  createdAt: 1,
  updatedAt: 2,
  activation: "armed",
  ...overrides,
});

const directHuman: GoalTurnAuthority = { kind: "direct-human" };
const goalRound = (
  goalId: string,
  revision: number,
  round: number
): GoalTurnAuthority => ({
  kind: "goal-round",
  source: { kind: "goal", goalId, revision, round },
});

describe("unit: goal turn authority (pure)", () => {
  const reporter = installReporter("unit-goal-authority");

  void itReportsOnFailure(
    "resolves direct-human, goal-round, and no-open-turn authority",
    async () => {
      const report = newReport();

      report.assertToBe(
        undefined,
        resolveTurnAuthority([]),
        "no events means no authority"
      );
      report.assertToBe(
        undefined,
        resolveTurnAuthority([userEvent(humanMessage())]),
        "user message without turn/start has no authority"
      );
      report.assertToEqual(
        { kind: "direct-human" },
        resolveTurnAuthority([
          turnStart(),
          userEvent(humanMessage("plain request")),
        ]),
        "plain first user message is direct-human"
      );
      report.assertToEqual(
        {
          kind: "goal-round",
          source: { kind: "goal", goalId: "goal-x", revision: 4, round: 2 },
        },
        resolveTurnAuthority([
          turnStart(),
          userEvent(goalRoundMessage("goal-x", 4, 2)),
        ]),
        "goal-sourced first user message is goal-round authority"
      );
      report.assertToEqual(
        { kind: "direct-human" },
        resolveTurnAuthority([
          turnStart(),
          userEvent(goalRoundMessage("goal-x", 1, 1)),
          turnStart(),
          userEvent(humanMessage()),
        ]),
        "the last turn/start bounds authority"
      );

      await submitReport(reporter, report, { status: 200, data: {} });
    }
  );

  void itReportsOnFailure(
    "requireDirectHuman rejects goal-round and missing authority",
    async () => {
      const report = newReport();

      const noTurn = await captureError(async () =>
        requireDirectHuman(undefined)
      );
      report.assertToBe(
        "GOAL_TOOL_DRIVER_REQUIRED",
        noTurn?.reason,
        "missing authority reason"
      );

      const round = await captureError(async () =>
        requireDirectHuman(goalRound("goal-x", 1, 1))
      );
      report.assertToBe(
        "GOAL_TOOL_AUTHORITY_REQUIRED",
        round?.reason,
        "goal-round authority reason"
      );

      const human = await captureError(async () => requireDirectHuman(directHuman));
      report.assertToBe(undefined, human, "direct-human authority passes");

      await submitReport(reporter, report, { status: 200, data: {} });
    }
  );

  void itReportsOnFailure(
    "completionAuthority accepts direct-human and only the exact current goal round",
    async () => {
      const report = newReport();
      const goal = goalView();

      report.assertToBe(
        directHuman,
        completionAuthority(directHuman, goal),
        "direct-human completion allowed"
      );

      const exact = goalRound(goal.id, goal.revision, goal.roundsStarted);
      report.assertToBe(
        exact,
        completionAuthority(exact, goal),
        "exact current round allowed"
      );

      const wrongId = await captureError(async () =>
        completionAuthority(goalRound("goal-other", goal.revision, goal.roundsStarted), goal)
      );
      report.assertToBe(
        "GOAL_TOOL_AUTHORITY_REQUIRED",
        wrongId?.reason,
        "different goal id rejected"
      );

      const wrongRevision = await captureError(async () =>
        completionAuthority(
          goalRound(goal.id, goal.revision + 1, goal.roundsStarted),
          goal
        )
      );
      report.assertToBe(
        "GOAL_TOOL_AUTHORITY_REQUIRED",
        wrongRevision?.reason,
        "different revision rejected"
      );

      const wrongRound = await captureError(async () =>
        completionAuthority(goalRound(goal.id, goal.revision, goal.roundsStarted - 1), goal)
      );
      report.assertToBe(
        "GOAL_TOOL_AUTHORITY_REQUIRED",
        wrongRound?.reason,
        "different round rejected"
      );

      const missing = await captureError(async () =>
        completionAuthority(undefined, goal)
      );
      report.assertToBe(
        "GOAL_TOOL_DRIVER_REQUIRED",
        missing?.reason,
        "missing authority rejected"
      );

      await submitReport(reporter, report, { status: 200, data: { goal } });
    }
  );
});

describe("unit: goal tools through ToolRegistry.execute", () => {
  const reporter = installReporter("unit-goal-tools");
  let h: GoalHarness;
  let tools: ToolRegistry;
  let disposeTools: () => void;

  beforeEach(async () => {
    h = await bootGoalHarness("goal tools");
    tools = new ToolRegistry();
    tools.configure({
      guardMode: "auto",
      workspaceRoot: process.cwd(),
      approvalHandler: undefined,
      maxConcurrent: 1,
    });
    disposeTools = registerGoalTools(tools, { goals: h.goals });
  });

  afterEach(async () => {
    disposeTools();
    await h.dispose();
  });

  const execute = async (
    name: string,
    args: Record<string, any>
  ): Promise<Record<string, any>> => {
    const [result] = await tools.execute(h.sessionId, [
      toolCall(randomUUID(), name, args),
    ]);
    return result as unknown as Record<string, any>;
  };

  void itReportsOnFailure(
    "allows create, get, and edit from a direct-human turn",
    async () => {
      const report = newReport();
      await openTurn(h.sessions, h.sessionId, humanMessage("start a goal"));

      const created = await execute("create_goal", {
        objective: "Ship the feature",
        max_goal_rounds: 5,
      });
      report.assertToBe(false, created.isError, "create_goal succeeds");
      report.assertToBe("active", created.meta?.goal?.phase, "created phase");
      report.assertToBe("armed", created.meta?.activation, "created activation");
      report.assertToBe(5, created.meta?.goal?.maxGoalRounds, "created cap");

      const fetched = await execute("get_goal", {});
      report.assertToBe(false, fetched.isError, "get_goal succeeds");
      report.assertToBe(
        created.meta?.goal?.id,
        fetched.meta?.goal?.id,
        "get_goal returns the created goal"
      );

      const edited = await execute("update_goal", {
        goal_id: created.meta?.goal?.id,
        revision: created.meta?.goal?.revision,
        action: "edit",
        objective: "Ship the feature v2",
        max_goal_rounds: 7,
      });
      report.assertToBe(false, edited.isError, "edit succeeds under direct-human");
      report.assertToBe(
        "Ship the feature v2",
        edited.meta?.goal?.objective,
        "edit applied objective"
      );
      report.assertToBe(7, edited.meta?.goal?.maxGoalRounds, "edit applied cap");

      await submitReport(reporter, report, {
        status: 200,
        data: { created, fetched, edited },
      });
    }
  );

  void itReportsOnFailure(
    "rejects create, edit, pause, and resume under goal-round authority",
    async () => {
      const report = newReport();
      const goal = await h.goals.create(h.sessionId, {
        objective: "goal-round driven",
        maxGoalRounds: 5,
      });
      await openTurn(
        h.sessions,
        h.sessionId,
        goalRoundMessage(goal.id, goal.revision, 1)
      );

      const created = await execute("create_goal", { objective: "sneaky" });
      report.assertToBe(true, created.isError, "create_goal rejected");
      report.assertToBe(
        "GOAL_TOOL_AUTHORITY_REQUIRED",
        created.error?.code,
        "create_goal authority code"
      );

      for (const action of ["edit", "pause", "resume"] as const) {
        const result = await execute("update_goal", {
          goal_id: goal.id,
          revision: goal.revision,
          action,
          ...(action === "edit" ? { objective: "sneaky edit" } : {}),
        });
        report.assertToBe(true, result.isError, `${action} rejected`);
        report.assertToBe(
          "GOAL_TOOL_AUTHORITY_REQUIRED",
          result.error?.code,
          `${action} authority code`
        );
      }

      const still = await h.goals.get(h.sessionId);
      report.assertToBe("active", still?.phase, "goal unchanged after rejections");

      await submitReport(reporter, report, {
        status: 200,
        data: { goal },
      });
    }
  );

  void itReportsOnFailure(
    "allows complete under the current goal-round authority",
    async () => {
      const report = newReport();
      const goal = await h.goals.create(h.sessionId, {
        objective: "complete from a round",
        maxGoalRounds: 5,
      });
      await openTurn(
        h.sessions,
        h.sessionId,
        goalRoundMessage(goal.id, goal.revision, 1)
      );

      const completed = await execute("update_goal", {
        goal_id: goal.id,
        revision: goal.revision,
        action: "complete",
      });
      report.assertToBe(false, completed.isError, "complete allowed");
      report.assertToBe("complete", completed.meta?.goal?.phase, "completed phase");
      report.assertToBe(
        "disarmed",
        completed.meta?.activation,
        "complete disarms"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: { goal, completed },
      });
    }
  );

  void itReportsOnFailure(
    "rejects blocked before the consecutive-round threshold, then allows it",
    async () => {
      const report = newReport();
      const goal = await h.goals.create(h.sessionId, {
        objective: "block threshold",
        maxGoalRounds: 5,
      });

      for (const round of [1, 2]) {
        await openTurn(
          h.sessions,
          h.sessionId,
          goalRoundMessage(goal.id, goal.revision, round)
        );
        const early = await execute("update_goal", {
          goal_id: goal.id,
          revision: goal.revision,
          action: "blocked",
          blocked_reason: "stuck on the same failure",
        });
        report.assertToBe(true, early.isError, `blocked round ${round} rejected`);
        report.assertToBe(
          "GOAL_TOOL_BLOCK_THRESHOLD",
          early.error?.code,
          `blocked round ${round} threshold code`
        );
      }

      await openTurn(
        h.sessions,
        h.sessionId,
        goalRoundMessage(goal.id, goal.revision, 3)
      );
      const allowed = await execute("update_goal", {
        goal_id: goal.id,
        revision: goal.revision,
        action: "blocked",
        blocked_reason: "stuck on the same failure",
      });
      report.assertToBe(false, allowed.isError, "blocked allowed at round 3");
      report.assertToBe("blocked", allowed.meta?.goal?.phase, "blocked phase");
      report.assertToBe(
        "model-reported",
        allowed.meta?.goal?.blockedReason?.code,
        "model-reported block code"
      );
      report.assertToBe("disarmed", allowed.meta?.activation, "blocked disarms");

      await submitReport(reporter, report, {
        status: 200,
        data: { goal, allowed },
      });
    }
  );

  void itReportsOnFailure(
    "forbids a direct human turn from resuming a paused goal via the model tool",
    async () => {
      const report = newReport();
      const goal = await h.goals.create(h.sessionId, {
        objective: "paused flow",
        maxGoalRounds: 5,
      });
      const paused = await h.goals.pause(h.sessionId, {
        id: goal.id,
        revision: goal.revision,
      });
      await openTurn(h.sessions, h.sessionId, humanMessage("please resume"));

      const resumed = await execute("update_goal", {
        goal_id: paused.id,
        revision: paused.revision,
        action: "resume",
      });
      report.assertToBe(true, resumed.isError, "resume tool rejected");
      report.assertToBe(
        "GOAL_TOOL_RESUME_PAUSED",
        resumed.error?.code,
        "resume paused code"
      );

      const still = await h.goals.get(h.sessionId);
      report.assertToBe("paused", still?.phase, "goal remains paused");

      await submitReport(reporter, report, {
        status: 200,
        data: { goal, paused },
      });
    }
  );
});
