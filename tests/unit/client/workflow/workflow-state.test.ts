/**
 * Verification tests for SAA-2774 — SAA-2693 Phase 6.8 (UI-08), workflow state.
 *
 * Scope (SAA-2774 exit assertion 1): the pure `workflow-state.ts` projection.
 * Every surface — plan, goal, schedule, permission, jobs, team, interactions —
 * is folded from a synthetic `WorkflowEventLike[]` with no Angular/DOM, so the
 * reducer rules (latching, revision guards, tombstones, readiness, expiry) are
 * asserted deterministically. Formatters and answer helpers are pinned too
 * because the panel template renders their exact output.
 */
import {
  PLAN_APPROVE_LABEL,
  PLAN_KEEP_PLANNING_LABEL,
  foldWorkflowState,
  formatInstant,
  formatInterval,
  formatScheduleTiming,
  goalPhaseFallback,
  goalPhaseKey,
  interactionAnswerBody,
  isInteractionActionable,
  jobStatusFallback,
  planReviewAnswer,
  type InteractionCard,
  type InteractionSnapshotLike,
  type WorkflowEventLike,
} from "../../../../src/client/app/pages/chat/workflow/workflow-state";

function event(
  seq: number,
  type: string,
  payload: Record<string, any> = {},
  ts?: number,
): WorkflowEventLike {
  return { seq, type, payload, ...(ts === undefined ? {} : { ts }) };
}

function snapshot(
  overrides: Partial<InteractionSnapshotLike> = {},
): InteractionSnapshotLike {
  return {
    id: "i1",
    sessionId: "s1",
    kind: "question",
    status: "pending",
    createdAt: 10,
    updatedAt: 10,
    ...overrides,
  };
}

describe("plan surface fold", () => {
  it("folds plan/mode active and latches entered once plan mode was ever on", () => {
    const state = foldWorkflowState([
      event(1, "plan/mode", { active: true }),
      event(2, "plan/mode", { active: false }),
    ]);
    expect(state.plan.active).toBe(false);
    expect(state.plan.entered).toBe(true);
  });

  it("ignores plan/mode events without a boolean active flag", () => {
    const state = foldWorkflowState([event(1, "plan/mode", {})]);
    expect(state.plan.active).toBe(false);
    expect(state.plan.entered).toBe(false);
  });

  it("captures one SubmittedPlan per exit_plan_mode call with a # heading title", () => {
    const state = foldWorkflowState([
      event(1, "tool/call", {
        call: {
          id: "call-1",
          name: "exit_plan_mode",
          args: { plan: "# Deploy Plan\n\n1. build\n2. ship" },
        },
      }),
      event(2, "tool/call", {
        call: { id: "call-2", name: "exit_plan_mode", args: { plan: "plain text" } },
      }),
    ]);
    expect(state.plan.plans).toHaveLength(2);
    expect(state.plan.plans[0]).toMatchObject({
      callId: "call-1",
      title: "Deploy Plan",
      markdown: "# Deploy Plan\n\n1. build\n2. ship",
      seq: 1,
    });
    expect(state.plan.plans[1].title).toBe("Plan");
  });

  it("parses a JSON string payload.arguments when call.args is absent", () => {
    const state = foldWorkflowState([
      event(1, "tool/call", {
        call: { id: "call-json", name: "exit_plan_mode" },
        arguments: JSON.stringify({ plan: "# JSON Plan\nbody" }),
      }),
    ]);
    expect(state.plan.plans).toHaveLength(1);
    expect(state.plan.plans[0]).toMatchObject({
      callId: "call-json",
      title: "JSON Plan",
      markdown: "# JSON Plan\nbody",
    });
  });

  it("ignores unrelated tools, missing call ids, malformed JSON, and non-string plans", () => {
    const state = foldWorkflowState([
      event(1, "tool/call", {
        call: { id: "keep-out", name: "other_tool", args: { plan: "# Nope" } },
      }),
      event(2, "tool/call", {
        call: { name: "exit_plan_mode", args: { plan: "# No Id" } },
      }),
      event(3, "tool/call", {
        call: { id: "bad-plan", name: "exit_plan_mode", args: { plan: 42 } },
      }),
      event(4, "tool/call", {
        call: { id: "bad-json", name: "exit_plan_mode" },
        arguments: "not json",
      }),
      event(5, "tool/call", { arguments: JSON.stringify({ plan: "# Orphan" }) }),
    ]);
    expect(state.plan.plans).toEqual([]);
  });
});

describe("goal surface fold", () => {
  const goal = {
    id: "goal-1",
    revision: 1,
    objective: "Ship the phase",
    phase: "active",
    maxGoalRounds: 5,
  };

  it("folds a create snapshot with rounds, timestamps and blocked reason", () => {
    const state = foldWorkflowState([
      event(1, "goal/change", {
        operation: "create",
        goal: {
          ...goal,
          phase: "blocked",
          blockedReason: { code: "needs-input", message: "Awaiting approval" },
        },
        roundsStarted: 2,
        createdAt: 100,
        updatedAt: 200,
      }),
    ]);
    expect(state.goal.goal).toEqual({
      id: "goal-1",
      revision: 1,
      objective: "Ship the phase",
      phase: "blocked",
      maxGoalRounds: 5,
      blockedReason: { code: "needs-input", message: "Awaiting approval" },
    });
    expect(state.goal.roundsStarted).toBe(2);
    expect(state.goal.createdAt).toBe(100);
    expect(state.goal.updatedAt).toBe(200);
  });

  it("folds an edit snapshot", () => {
    const state = foldWorkflowState([
      event(1, "goal/change", {
        operation: "edit",
        goal: { ...goal, revision: 2, objective: "Ship it now", phase: "paused" },
        roundsStarted: 1,
      }),
    ]);
    expect(state.goal.goal?.revision).toBe(2);
    expect(state.goal.goal?.objective).toBe("Ship it now");
    expect(state.goal.goal?.phase).toBe("paused");
    expect(state.goal.roundsStarted).toBe(1);
  });

  it("a clear tombstone empties the goal and drops timestamps", () => {
    const state = foldWorkflowState([
      event(1, "goal/change", {
        operation: "create",
        goal,
        roundsStarted: 3,
        createdAt: 100,
        updatedAt: 200,
      }),
      event(2, "goal/change", { operation: "clear" }),
    ]);
    expect(state.goal.goal).toBeNull();
    expect(state.goal.roundsStarted).toBe(0);
    expect(state.goal.createdAt).toBeUndefined();
    expect(state.goal.updatedAt).toBeUndefined();
  });
});

describe("schedule surface fold", () => {
  it("merges one schedule from result.meta.schedule", () => {
    const state = foldWorkflowState([
      event(1, "tool/result", {
        result: {
          meta: {
            schedule: {
              id: "sch-1",
              title: "Morning digest",
              status: "active",
              active: true,
              timing: { kind: "daily", time: "09:00" },
              nextRunAt: 5000,
              deliveredCount: 3,
              revision: 1,
            },
          },
        },
      }),
    ]);
    expect(state.schedule.schedules).toHaveLength(1);
    expect(state.schedule.schedules[0]).toMatchObject({
      id: "sch-1",
      title: "Morning digest",
      status: "active",
      active: true,
      nextRunAt: 5000,
      deliveredCount: 3,
      revision: 1,
    });
  });

  it("merges many schedules from result.meta.schedules", () => {
    const state = foldWorkflowState([
      event(1, "tool/result", {
        result: {
          meta: {
            schedules: [
              { id: "s1", title: "A", status: "active", nextRunAt: 200 },
              { id: "s2", title: "B", status: "paused", nextRunAt: 100 },
            ],
          },
        },
      }),
    ]);
    expect(state.schedule.schedules.map((entry) => entry.id)).toEqual(["s2", "s1"]);
  });

  it("removes a schedule on a deleted meta tombstone", () => {
    const state = foldWorkflowState([
      event(1, "tool/result", {
        result: { meta: { schedule: { id: "s1", title: "A", status: "active" } } },
      }),
      event(2, "tool/result", { result: { meta: { deleted: true, id: "s1" } } }),
    ]);
    expect(state.schedule.schedules).toEqual([]);
  });

  it("adds schedule deliveries from a schedule-sourced user/message, newest first", () => {
    const state = foldWorkflowState([
      event(2, "user/message", {
        content: "first",
        source: { kind: "schedule", scheduleId: "s1", occurrenceAt: 1000 },
      }),
      event(3, "user/message", {
        content: "second",
        source: { kind: "schedule", scheduleId: "s1", occurrenceAt: 2000 },
      }),
      event(4, "user/message", { content: "manual", source: { kind: "user" } }),
    ]);
    expect(state.schedule.deliveries.map((entry) => entry.seq)).toEqual([3, 2]);
    expect(state.schedule.deliveries[0]).toMatchObject({
      scheduleId: "s1",
      occurrenceAt: 2000,
      content: "second",
      seq: 3,
    });
  });
});

describe("permission surface fold", () => {
  it("sets preset, sandbox, approval and updatedAt from the event timestamp", () => {
    const state = foldWorkflowState([
      event(
        1,
        "permission/preset",
        { preset: "safe", sandbox: "workspace-write", approval: "on-request" },
        1234,
      ),
    ]);
    expect(state.permission).toEqual({
      preset: "safe",
      sandbox: "workspace-write",
      approval: "on-request",
      updatedAt: 1234,
    });
  });

  it("falls back to the fold clock when the event has no timestamp", () => {
    const state = foldWorkflowState(
      [event(1, "permission/preset", { preset: "default" })],
      { now: 999 },
    );
    expect(state.permission.preset).toBe("default");
    expect(state.permission.sandbox).toBeUndefined();
    expect(state.permission.updatedAt).toBe(999);
  });
});

describe("jobs surface fold", () => {
  it("infers a job from a tool result meta.jobId", () => {
    const state = foldWorkflowState([
      event(1, "tool/result", {
        result: { meta: { jobId: "j1", status: "running", label: "Build" } },
      }),
    ]);
    expect(state.jobs.jobs).toEqual([
      { id: "j1", label: "Build", status: "running" },
    ]);
  });

  it("merges REST options by id (REST wins label/status) and sorts running first", () => {
    const state = foldWorkflowState(
      [
        event(1, "tool/result", {
          result: { meta: { jobId: "old", status: "running", label: "Old label" } },
        }),
        event(2, "tool/result", {
          result: { meta: { jobId: "run", status: "running", label: "Run" } },
        }),
      ],
      {
        jobs: [
          { id: "old", label: "REST label", status: "done", startedAt: 10 },
          { id: "back", label: "REST back", status: "running", startedAt: 500 },
        ],
      },
    );
    expect(state.jobs.jobs.map((job) => job.id)).toEqual(["back", "run", "old"]);
    const old = state.jobs.jobs.find((job) => job.id === "old");
    expect(old).toMatchObject({ label: "REST label", status: "done" });
  });
});

/**
 * KNOWN DEFECT (reported to the assigning agent — do not fix here).
 *
 * The controller stores `calls.set(callId, call)` (the whole `ToolCall`
 * `{id, name, args}`) but the job/team projectors read the *arguments* directly
 * as `args.label`, `args.subject`, `args.blockedBy`, ... The real arguments live
 * at `call.args`, so every originating-call fallback resolves to `undefined`:
 * a job result without `meta.label` shows its id instead of the label, and a
 * single-task result (whose `content` is the task JSON object, not `{tasks}`)
 * loses its subject/description/blockers/write-scopes. `tool/call` payloads are
 * `{ call: { id, name, args }, arguments }` (AgentLoopService), so the fix is
 * `calls.set(callId, record(call["args"]) ?? {})`.
 *
 * This test asserts the intended behavior; it is red until that fix lands.
 */
describe("tool-call argument recovery (known defect)", () => {
  it("recovers job labels and single-task fields from the originating call arguments", () => {
    const state = foldWorkflowState([
      event(1, "tool/call", {
        call: { id: "job-call", name: "job_start", args: { label: "Deploy" } },
        arguments: JSON.stringify({ label: "Deploy" }),
      }),
      event(2, "tool/result", {
        result: {
          callId: "job-call",
          content: "started background job",
          meta: { jobId: "job-1", status: "running" },
        },
      }),
      event(3, "tool/call", {
        call: {
          id: "team-call",
          name: "team_task_create",
          args: {
            teamId: "team-1",
            subject: "Real subject",
            description: "real description",
            blockedBy: ["blocker-1"],
            writeScopes: ["src"],
          },
        },
      }),
      event(4, "tool/result", {
        result: {
          callId: "team-call",
          content: JSON.stringify({
            id: "task-1",
            teamId: "team-1",
            revision: 1,
            subject: "Real subject",
            description: "real description",
            status: "pending",
            blockedBy: [],
            writeScopes: ["src"],
          }),
          meta: {
            teamId: "team-1",
            taskId: "task-1",
            revision: 1,
            status: "pending",
            ready: true,
          },
        },
      }),
    ]);

    const job = state.jobs.jobs.find((entry) => entry.id === "job-1");
    const task = state.team.teams
      .find((team) => team.teamId === "team-1")
      ?.tasks.find((entry) => entry.id === "task-1");

    expect({
      jobLabel: job?.label,
      taskSubject: task?.subject,
      taskDescription: task?.description,
      taskBlockedBy: task?.blockedBy,
      taskWriteScopes: task?.writeScopes,
    }).toEqual({
      jobLabel: "Deploy",
      taskSubject: "Real subject",
      taskDescription: "real description",
      taskBlockedBy: ["blocker-1"],
      taskWriteScopes: ["src"],
    });
  });
});

describe("team surface fold", () => {
  it("merges tasks from a list result.content JSON payload", () => {
    const state = foldWorkflowState([
      event(1, "tool/result", {
        result: {
          meta: { teamId: "team-a" },
          content: JSON.stringify({
            tasks: [
              {
                id: "t1",
                revision: 1,
                subject: "First",
                description: "first task",
                status: "pending",
                blockedBy: [],
                writeScopes: ["src"],
              },
            ],
          }),
        },
      }),
    ]);
    expect(state.team.teams).toHaveLength(1);
    expect(state.team.teams[0].teamId).toBe("team-a");
    expect(state.team.teams[0].tasks[0]).toMatchObject({
      id: "t1",
      teamId: "team-a",
      revision: 1,
      subject: "First",
      description: "first task",
      status: "pending",
      writeScopes: ["src"],
    });
  });

  it("merges a single task from taskId meta", () => {
    const state = foldWorkflowState([
      event(1, "tool/result", {
        result: {
          meta: { teamId: "team-a", taskId: "t2", revision: 2, status: "in_progress" },
        },
      }),
    ]);
    expect(state.team.teams[0].tasks[0]).toMatchObject({
      id: "t2",
      teamId: "team-a",
      revision: 2,
      subject: "t2",
      status: "in_progress",
      ready: false,
    });
  });

  it("derives ready when a pending task has all blockers completed", () => {
    const state = foldWorkflowState([
      event(1, "tool/result", {
        result: {
          meta: { teamId: "team-a" },
          content: JSON.stringify({
            tasks: [
              {
                id: "a",
                revision: 1,
                subject: "A",
                status: "pending",
                blockedBy: ["b"],
                writeScopes: [],
              },
              {
                id: "b",
                revision: 1,
                subject: "B",
                status: "completed",
                blockedBy: [],
                writeScopes: [],
              },
            ],
          }),
        },
      }),
    ]);
    const tasks = state.team.teams[0].tasks;
    expect(tasks.find((task) => task.id === "a")?.ready).toBe(true);
    expect(tasks.find((task) => task.id === "b")?.ready).toBe(false);
  });

  it("ignores a lower-revision task update", () => {
    const state = foldWorkflowState([
      event(1, "tool/result", {
        result: {
          meta: { teamId: "team-a" },
          content: JSON.stringify({
            tasks: [
              {
                id: "c",
                revision: 3,
                subject: "C-v3",
                status: "pending",
                blockedBy: [],
                writeScopes: [],
              },
            ],
          }),
        },
      }),
      event(2, "tool/result", {
        result: { meta: { teamId: "team-a", taskId: "c", revision: 1, status: "done" } },
      }),
    ]);
    const task = state.team.teams[0].tasks.find((entry) => entry.id === "c");
    expect(task).toMatchObject({ subject: "C-v3", status: "pending", revision: 3 });
  });
});

describe("interactions surface fold", () => {
  it("merges interaction events by id and keeps the latest updatedAt", () => {
    const state = foldWorkflowState([
      event(1, "interaction/question", {
        interaction: snapshot({ id: "card-1", status: "pending", updatedAt: 10 }),
      }),
      event(2, "interaction/answer", {
        interaction: snapshot({ id: "card-1", status: "answered", updatedAt: 30 }),
      }),
      event(3, "interaction/cancelled", {
        interaction: snapshot({ id: "card-1", status: "cancelled", updatedAt: 20 }),
      }),
      event(4, "interaction/decision", {
        interaction: snapshot({ id: "card-1", status: "decided", updatedAt: 40 }),
      }),
    ]);
    expect(state.interactions).toHaveLength(1);
    expect(state.interactions[0]).toMatchObject({
      id: "card-1",
      status: "decided",
      updatedAt: 40,
    });
  });

  it("flags a pending card whose expiresAt is in the past as expired and not actionable", () => {
    const state = foldWorkflowState(
      [
        event(1, "interaction/approval", {
          interaction: snapshot({
            id: "expired",
            kind: "approval",
            status: "pending",
            expiresAt: 500,
          }),
        }),
      ],
      { now: 1000 },
    );
    const card = state.interactions[0];
    expect(card.expired).toBe(true);
    expect(isInteractionActionable(card)).toBe(false);
  });

  it("keeps a pending card without expiry actionable", () => {
    const state = foldWorkflowState(
      [
        event(1, "interaction/approval", {
          interaction: snapshot({ id: "live", kind: "approval", status: "pending" }),
        }),
      ],
      { now: 1000 },
    );
    expect(state.interactions[0].expired).toBe(false);
    expect(isInteractionActionable(state.interactions[0])).toBe(true);
  });

  it("flags a plan-review question and sets plan.pendingReview", () => {
    const state = foldWorkflowState(
      [
        event(1, "interaction/question", {
          interaction: snapshot({
            id: "plan-card",
            kind: "question",
            status: "pending",
            payload: {
              questions: [
                {
                  id: "plan-review",
                  question: "Do you approve this plan?",
                  options: [{ label: PLAN_APPROVE_LABEL }, { label: PLAN_KEEP_PLANNING_LABEL }],
                },
              ],
            },
          }),
        }),
      ],
      { now: 1000 },
    );
    expect(state.interactions[0].planReview).toBe(true);
    expect(state.plan.pendingReview).toBe(true);
  });

  it("detects a plan review from the question header", () => {
    const state = foldWorkflowState([
      event(1, "interaction/question", {
        interaction: snapshot({
          id: "header-card",
          kind: "question",
          payload: { questions: [{ header: "Plan Review", question: "Proceed?" }] },
        }),
      }),
    ]);
    expect(state.interactions[0].planReview).toBe(true);
  });
});

describe("formatScheduleTiming", () => {
  it("formats at/every/daily/weekly/cron timings", () => {
    const at = Date.UTC(2024, 0, 1);
    expect(formatScheduleTiming(undefined)).toBe("Unschedule");
    expect(formatScheduleTiming({ kind: "at", at })).toBe(
      `Once at ${formatInstant(at)}`,
    );
    expect(formatScheduleTiming({ kind: "at" })).toBe("Once");
    expect(formatScheduleTiming({ kind: "every", everySeconds: 3600 })).toBe(
      "Every 1 hour",
    );
    expect(formatScheduleTiming({ kind: "every" })).toBe("Repeating");
    expect(formatScheduleTiming({ kind: "daily", time: "09:00" })).toBe(
      "Daily at 09:00",
    );
    expect(
      formatScheduleTiming({ kind: "daily", time: "09:00", timeZone: "UTC" }),
    ).toBe("Daily at 09:00 (UTC)");
    expect(
      formatScheduleTiming({ kind: "weekly", weekdays: [1, 3], time: "08:30" }),
    ).toBe("Weekly Mon, Wed at 08:30");
    expect(formatScheduleTiming({ kind: "weekly" })).toBe("Weekly — at —");
    expect(
      formatScheduleTiming({ kind: "cron", expression: "0 0 * * *" }),
    ).toBe("Cron 0 0 * * *");
    expect(
      formatScheduleTiming({
        kind: "cron",
        expression: "0 0 * * *",
        timeZone: "UTC",
      }),
    ).toBe("Cron 0 0 * * * (UTC)");
    expect(formatScheduleTiming({ kind: "custom" })).toBe("custom");
  });
});

describe("formatInterval", () => {
  it("formats whole hours, whole minutes and raw seconds", () => {
    expect(formatInterval(3600)).toBe("1 hour");
    expect(formatInterval(7200)).toBe("2 hours");
    expect(formatInterval(60)).toBe("1 minute");
    expect(formatInterval(120)).toBe("2 minutes");
    expect(formatInterval(1)).toBe("1 second");
    expect(formatInterval(90)).toBe("90 seconds");
  });

  it("returns an em dash for non-positive and non-finite values", () => {
    expect(formatInterval(0)).toBe("—");
    expect(formatInterval(-5)).toBe("—");
    expect(formatInterval(Number.POSITIVE_INFINITY)).toBe("—");
  });
});

describe("display formatters", () => {
  it("formats instants as UTC and guards invalid input", () => {
    expect(formatInstant(Date.UTC(2024, 0, 1))).toBe("2024-01-01 00:00:00 UTC");
    expect(formatInstant(Number.NaN)).toBe("—");
    expect(formatInstant(Number.POSITIVE_INFINITY)).toBe("—");
  });

  it("builds goal phase translation keys and fallbacks", () => {
    expect(goalPhaseKey("active")).toBe("harness.workflow.goal.phase.active");
    expect(goalPhaseFallback("active")).toBe("Active");
    expect(goalPhaseFallback("paused")).toBe("Paused");
    expect(goalPhaseFallback("blocked")).toBe("Blocked");
    expect(goalPhaseFallback("complete")).toBe("Complete");
  });

  it("capitalizes job status with an Unknown fallback", () => {
    expect(jobStatusFallback("running")).toBe("Running");
    expect(jobStatusFallback("stopping")).toBe("Stopping");
    expect(jobStatusFallback("")).toBe("Unknown");
  });
});

describe("interaction answer helpers", () => {
  function cardOf(kind: "approval" | "question", id = "q1"): InteractionCard {
    return foldWorkflowState([
      event(1, `interaction/${kind}`, {
        interaction: snapshot({
          id: "card-1",
          kind,
          payload: { questions: [{ id, question: "Approve?" }] },
        }),
      }),
    ]).interactions[0];
  }

  it("maps approval answers to {approved} plus an optional reason", () => {
    const card = cardOf("approval");
    expect(interactionAnswerBody(card, [{ selected: [PLAN_APPROVE_LABEL] }])).toEqual({
      approved: true,
    });
    expect(
      interactionAnswerBody(card, [
        { selected: [PLAN_APPROVE_LABEL], custom: "looks good" },
      ]),
    ).toEqual({ approved: true, reason: "looks good" });
    expect(interactionAnswerBody(card, [{ selected: ["Reject"] }])).toEqual({
      approved: false,
    });
  });

  it("maps question answers to {answers}", () => {
    const card = cardOf("question");
    expect(
      interactionAnswerBody(card, [{ id: "q1", selected: ["A"] }]),
    ).toEqual({ answers: [{ id: "q1", selected: ["A"] }] });
  });

  it("builds plan-review selections for approve and keep-planning", () => {
    const card = cardOf("question", "plan-review");
    expect(planReviewAnswer(card, true)).toEqual([
      { id: "plan-review", selected: [PLAN_APPROVE_LABEL] },
    ]);
    expect(planReviewAnswer(card, false)).toEqual([
      { id: "plan-review", selected: [PLAN_KEEP_PLANNING_LABEL] },
    ]);
    expect(planReviewAnswer(card, false, "needs work")).toEqual([
      { id: "plan-review", selected: [PLAN_KEEP_PLANNING_LABEL], custom: "needs work" },
    ]);
  });
});
