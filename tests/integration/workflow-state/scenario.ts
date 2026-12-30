/**
 * Phase 4.10 (WF-11) — workflow and session-state parity scenario.
 *
 * One deterministic, scripted run that boots the real Phase 4 seams and walks
 * the whole workflow/session-state surface through a single session:
 *
 * 1. plan mode — enter, render the conditional prompt section, present a plan
 *    through the real `exit_plan_mode` tool, approve the durable review
 *    interaction, and exit;
 * 2. goal lifecycle — create a goal, drive one real agent round to completion,
 *    and confirm completion disarms the goal;
 * 3. schedule — create an `at` schedule that targets the session and deliver it
 *    so a `source.kind = "schedule"` user message lands in the log;
 * 4. query — list/trace/stats/search the durable session through
 *    {@link SessionQueryService};
 * 5. workspace switch — register two filesystem-backed workspaces, reorder,
 *    switch the active workspace, read a file, and archive/pin sessions; and
 * 6. restart — dispose every service, reopen the same filesystem roots, and
 *    prove the session, plan, goal and workspace state all rehydrate.
 *
 * Every value written to the returned {@link WorkflowStateParityTranscript} is
 * stable across runs (booleans, counts, sequence numbers, titles and relative
 * labels). Generated UUIDs, absolute temp paths, timestamps and durations are
 * deliberately never recorded, so two independent processes can emit
 * byte-for-byte identical transcripts.
 */
import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { Adapter } from "@decaf-ts/core";
import { EventBus } from "../../../src/backend/core/events/EventBus";
import { SessionLogService } from "../../../src/backend/core/session/SessionLogService";
import { SessionQueryService } from "../../../src/backend/core/session/SessionQueryService";
import { SystemPromptService } from "../../../src/backend/core/prompt/SystemPromptService";
import { ToolRegistry } from "../../../src/backend/core/tools/ToolRegistry";
import { AgentLoopService } from "../../../src/backend/core/agent/AgentLoopService";
import { MockLlmService } from "../../../src/backend/core/llm/MockLlmService";
import { InteractionService } from "../../../src/backend/core/interaction/InteractionService";
import { PlanModeService } from "../../../src/backend/core/plan/PlanModeService";
import { registerPlanModeTools } from "../../../src/backend/core/plan/tools";
import {
  DEFAULT_PLAN_MODE_SECTION,
  PLAN_APPROVE_LABEL,
  PLAN_POLICY_SECTION,
  PLAN_REVIEW_ID,
} from "../../../src/backend/core/plan/types";
import { GoalService } from "../../../src/backend/core/goal/GoalService";
import { GoalRoundDriverService } from "../../../src/backend/core/goal/GoalRoundDriverService";
import { registerGoalTools } from "../../../src/backend/core/goal/tools";
import { ScheduleService } from "../../../src/backend/core/schedule/ScheduleService";
import { WorkspaceRegistry } from "../../../src/backend/core/workspace/WorkspaceRegistry";
import { WorkspaceFiles } from "../../../src/backend/core/workspace/WorkspaceFiles";
import type { SessionEvent } from "../../../src/shared/session/models";

/** Stable id for the scripted scenario; recorded in every transcript. */
export const WORKFLOW_STATE_PARITY_SCENARIO = "workflow-state-parity-v1";

/** Fixed clock so schedule delivery is reproducible. */
const NOW = Date.UTC(2026, 0, 1, 9, 0, 0);
const MODEL = "mock-model";
const SESSION_TITLE = "WF-11 workflow-state parity";
const WORKSPACE_A_TITLE = "Alpha workspace";
const WORKSPACE_B_TITLE = "Beta workspace";
const WORKSPACE_A_FILE = "notes/alpha.txt";
const WORKSPACE_A_CONTENT = "alpha workspace file";
const ARCHIVED_SESSION = "parity-archived-session";
const PINNED_SESSION = "parity-pinned-session";
const SCHEDULE_PROMPT = "Check the deployment status and report back.";
const PLAN_MARKER = "# WF-11 parity plan";
const GOAL_OBJECTIVE = "Complete the WF-11 parity objective";

interface GoalRoundSource {
  revision: number;
  round: number;
}

export interface PlanStepTranscript {
  entered: boolean;
  policySectionPresent: boolean;
  policySectionSeeded: boolean;
  reviewQuestionId: string;
  reviewOptions: string[];
  approvedToolIsError: boolean;
  stateAfterApproval: { active: boolean; entered: boolean };
}

export interface GoalStepTranscript {
  rounds: number;
  phase: string | undefined;
  activation: string | undefined;
  roundsStarted: number | undefined;
  durableRoundSources: GoalRoundSource[];
}

export interface ScheduleStepTranscript {
  delivered: number;
  failed: number;
  messageSourceKind: string | undefined;
  messageHasPrompt: boolean;
  messageCount: number;
}

export interface QueryStepTranscript {
  sessionCount: number;
  recordTitle: string | undefined;
  recordModel: string | undefined;
  eventCount: number;
  lastSeq: number;
  titleFilterMatches: number;
  planSearchFindsPlan: boolean;
  scheduleSearchFindsPrompt: boolean;
  traceTurnCount: number;
  traceStepCount: number;
  traceToolCallCount: number;
  stats: {
    turns: number;
    steps: number;
    messages: number;
    userMessages: number;
    assistantMessages: number;
    toolMessages: number;
    toolCalls: number;
    toolResults: number;
    inputTokens: number;
    outputTokens: number;
    firstSeq: number;
    lastSeq: number;
  };
}

export interface WorkspaceSwitchTranscript {
  orderTitles: string[];
  selectedSecondTitle: string | undefined;
  selectedFirstTitle: string | undefined;
  fileText: string;
  fileEof: boolean;
  archivedSessionIds: string[];
  pinnedSessionIds: string[];
}

export interface RestartTranscript {
  sessionEventCountBefore: number;
  sessionEventCountAfter: number;
  sessionLastSeqBefore: number;
  sessionLastSeqAfter: number;
  recordTitleAfter: string | undefined;
  scheduleMessagePersisted: boolean;
  planStateAfter: { active: boolean; entered: boolean };
  planStateRestored: boolean;
  goalPhaseAfter: string | undefined;
  goalRoundsStartedAfter: number | undefined;
  goalRestored: boolean;
  workspaceOrderTitlesAfter: string[];
  workspaceOrderRestored: boolean;
  activeTitleAfter: string | undefined;
  activeTitleRestored: boolean;
  archivedSessionIdsAfter: string[];
  pinnedSessionIdsAfter: string[];
  fileTextAfter: string;
  fileRestored: boolean;
}

export interface WorkflowStateParityTranscript {
  scenario: string;
  steps: {
    plan: PlanStepTranscript;
    goal: GoalStepTranscript;
    schedule: ScheduleStepTranscript;
    query: QueryStepTranscript;
    workspaceSwitch: WorkspaceSwitchTranscript;
    restart: RestartTranscript;
  };
}

function goalRoundSources(events: readonly SessionEvent[]): GoalRoundSource[] {
  return events
    .filter(
      (event) =>
        event.type === "user/message" &&
        (event.payload as Record<string, any>).source?.kind === "goal"
    )
    .map((event) => {
      const source = (event.payload as Record<string, any>).source;
      return { revision: source.revision, round: source.round };
    });
}

function scheduleMessages(events: readonly SessionEvent[]): SessionEvent[] {
  return events.filter(
    (event) =>
      event.type === "user/message" &&
      (event.payload as Record<string, any>).source?.kind === "schedule"
  );
}

async function waitForPending(
  interactions: InteractionService,
  sessionId: string,
  timeoutMs = 10000
): Promise<Awaited<ReturnType<InteractionService["listPending"]>>[number]> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const rows = await interactions.listPending(sessionId);
    if (Array.isArray(rows) && rows.length === 1) return rows[0];
    if (Date.now() > deadline) {
      throw new Error(
        `timed out after ${timeoutMs}ms waiting for the plan review interaction`
      );
    }
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
}

/**
 * Run the full workflow/session-state scenario once and return its normalized
 * transcript. Every resource is created inside the call and torn down before it
 * resolves, so the function can be invoked repeatedly in one process.
 */
export async function runWorkflowStateParityScenario(): Promise<WorkflowStateParityTranscript> {
  const harnessRoot = await mkdtemp(join(tmpdir(), "harness-wf-state-"));
  const sessionRoot = join(harnessRoot, "sessions");
  const workspaceDataRoot = join(harnessRoot, "workspaces");
  const workspaceRootA = join(harnessRoot, "root-a");
  const workspaceRootB = join(harnessRoot, "root-b");
  await writeFileAt(workspaceRootA, WORKSPACE_A_FILE, WORKSPACE_A_CONTENT);
  await writeFileAt(workspaceRootB, "notes/beta.txt", "beta workspace file");

  const sessionAlias = `wf-state-sessions-${randomUUID()}`;
  const interactionAlias = `wf-state-interactions-${randomUUID()}`;
  const scheduleAlias = `wf-state-schedule-${randomUUID()}`;
  const workspaceAlias = `wf-state-workspaces-${randomUUID()}`;
  const aliases = [sessionAlias, interactionAlias, scheduleAlias, workspaceAlias];

  const bus = new EventBus();
  bus.clear();
  const prompts = new SystemPromptService();
  const tools = new ToolRegistry();
  tools.configure({
    guardMode: "auto",
    workspaceRoot: process.cwd(),
    maxConcurrent: 1,
  });

  const sessions = new SessionLogService();
  await sessions.initialize({ adapter: "fs", root: sessionRoot, alias: sessionAlias });

  const interactions = new InteractionService();
  await interactions.initialize({ adapter: "ram", alias: interactionAlias });
  interactions.attachSurface();

  const planMode = new PlanModeService();
  planMode.initialize({ sessions, prompts, bus });

  const loop = new AgentLoopService();
  const goals = new GoalService();
  goals.initialize({ sessions, bus });
  const driver = new GoalRoundDriverService();
  driver.initialize({ goals, agents: loop });

  const schedules = new ScheduleService();
  schedules.initialize(
    { sessions },
    { adapter: "ram", alias: scheduleAlias, autoStart: false, now: () => NOW }
  );

  const query = new SessionQueryService();
  const disposeQuery = query.initialize(
    { sessions, bus },
    { enableFullTextIndex: true }
  );

  const workspaces = new WorkspaceRegistry();
  await workspaces.initialize(
    {},
    { adapter: "fs", root: workspaceDataRoot, alias: workspaceAlias, watch: false }
  );

  const disposeTools: Array<() => void> = [
    registerPlanModeTools(tools, { planMode, interactions }),
    registerGoalTools(tools, { goals }),
  ];

  const planMock = new MockLlmService();
  const goalMock = new MockLlmService();
  let sessionId: string;

  try {
    const created = await sessions.createSession({
      title: SESSION_TITLE,
      model: MODEL,
    });
    sessionId = created.sessionId;

    // ---- Step 1: plan mode ------------------------------------------------
    await planMode.enter(sessionId);
    const assembly = await prompts.assemble({ sessionId });
    const policy = assembly.sections.find(
      (section) => section.name === PLAN_POLICY_SECTION
    );

    await planMock.boot({
      provider: "mock",
      baseUrl: "mock://llm",
      model: MODEL,
      responses: [
        {
          toolCalls: [
            {
              id: "call-exit-plan",
              name: "exit_plan_mode",
              arguments: JSON.stringify({
                plan: `${PLAN_MARKER}\n\n1. Boot the parity seams.\n2. Assert every state transition.`,
              }),
            },
          ],
          finishReason: "tool-calls",
        },
        { text: "Plan approved and carried out.", finishReason: "stop" },
      ],
    });

    const planTurn = loop.runTurn(sessionId, "plan the parity work", {
      llm: planMock,
      model: MODEL,
    });
    const pending = await waitForPending(interactions, sessionId);
    const question = pending.payload.questions?.[0];
    await interactions.submit(pending.id, {
      answer: {
        answers: [{ id: PLAN_REVIEW_ID, selected: [PLAN_APPROVE_LABEL] }],
      },
    });
    const planResult = await planTurn;
    const planToolResult = (
      planResult.events.filter((event) => event.type === "tool/result").slice(-1)[0]
        ?.payload as Record<string, any>
    )?.result;
    const planState = await planMode.get(sessionId);

    const plan: PlanStepTranscript = {
      entered: planState.entered,
      policySectionPresent: policy !== undefined,
      policySectionSeeded: (policy?.text ?? "").includes(DEFAULT_PLAN_MODE_SECTION),
      reviewQuestionId: String(question?.id ?? ""),
      reviewOptions: (question?.options ?? []).map((option) => String(option.label)),
      approvedToolIsError: planToolResult?.isError === true,
      stateAfterApproval: { active: planState.active, entered: planState.entered },
    };

    // ---- Step 2: goal lifecycle ------------------------------------------
    const goal = await goals.create(sessionId, {
      objective: GOAL_OBJECTIVE,
      maxGoalRounds: 4,
    });
    await goalMock.boot({
      provider: "mock",
      baseUrl: "mock://llm",
      model: MODEL,
      responses: [
        {
          toolCalls: [{ id: "call-get-goal", name: "get_goal", arguments: "{}" }],
          finishReason: "tool-calls",
        },
        {
          toolCalls: [
            {
              id: "call-complete-goal",
              name: "update_goal",
              arguments: JSON.stringify({
                goal_id: goal.id,
                revision: goal.revision,
                action: "complete",
              }),
            },
          ],
          finishReason: "tool-calls",
        },
        { text: "Goal complete.", finishReason: "stop" },
      ],
    });
    const goalRun = await driver.run(sessionId, {
      turn: { llm: goalMock, model: MODEL },
    });
    const goalHistory = await sessions.history(sessionId);
    const goalTranscript: GoalStepTranscript = {
      rounds: goalRun.rounds,
      phase: goalRun.goal?.phase,
      activation: goalRun.goal?.activation,
      roundsStarted: goalRun.goal?.roundsStarted,
      durableRoundSources: goalRoundSources(goalHistory),
    };

    // ---- Step 3: schedule delivery ---------------------------------------
    await schedules.create({
      title: "Deploy check",
      prompt: SCHEDULE_PROMPT,
      timing: { kind: "at", at: NOW },
      target: { kind: "session", sessionId },
    });
    const tick = await schedules.deliverDue(NOW, { await: true });
    const afterSchedule = await sessions.history(sessionId);
    const delivered = scheduleMessages(afterSchedule);
    const scheduleTranscript: ScheduleStepTranscript = {
      delivered: tick.delivered,
      failed: tick.failed,
      messageSourceKind: (delivered[0]?.payload as Record<string, any> | undefined)
        ?.source?.kind,
      messageHasPrompt: delivered.some((event) =>
        String((event.payload as Record<string, any>).content ?? "").includes(
          SCHEDULE_PROMPT
        )
      ),
      messageCount: delivered.length,
    };

    // ---- Step 4: session query -------------------------------------------
    const record = await query.getSessionRecord(sessionId);
    const trace = await query.traceSession(sessionId);
    const stats = await query.stats(sessionId);
    const planHits = await query.searchEvents(sessionId, { query: "parity plan" });
    const scheduleHits = await query.searchEvents(sessionId, {
      query: "deployment status",
    });
    const titleMatches = await query.filterSessions([
      { kind: "title", text: "workflow-state" },
    ]);
    const allSessions = await query.listSessions();
    const toolCallCount = trace.turns.reduce(
      (total, turn) =>
        total +
        turn.steps.reduce(
          (stepTotal, step) => stepTotal + step.toolCalls.length,
          0
        ),
      0
    );
    const stepCount = trace.turns.reduce(
      (total, turn) => total + turn.steps.length,
      0
    );

    const queryTranscript: QueryStepTranscript = {
      sessionCount: allSessions.length,
      recordTitle: record.title,
      recordModel: record.model,
      eventCount: record.eventCount,
      lastSeq: record.lastSeq,
      titleFilterMatches: titleMatches.length,
      planSearchFindsPlan: planHits.length > 0,
      scheduleSearchFindsPrompt: scheduleHits.length > 0,
      traceTurnCount: trace.turns.length,
      traceStepCount: stepCount,
      traceToolCallCount: toolCallCount,
      stats: {
        turns: stats.turns,
        steps: stats.steps,
        messages: stats.messages,
        userMessages: stats.userMessages,
        assistantMessages: stats.assistantMessages,
        toolMessages: stats.toolMessages,
        toolCalls: stats.toolCalls,
        toolResults: stats.toolResults,
        inputTokens: stats.inputTokens,
        outputTokens: stats.outputTokens,
        firstSeq: stats.firstSeq,
        lastSeq: stats.lastSeq,
      },
    };

    // ---- Step 5: workspace switch ----------------------------------------
    const first = await workspaces.create({
      path: workspaceRootA,
      title: WORKSPACE_A_TITLE,
    });
    const second = await workspaces.create({
      path: workspaceRootB,
      title: WORKSPACE_B_TITLE,
    });
    const firstId = first.workspace.workspaceId;
    const secondId = second.workspace.workspaceId;
    await workspaces.insertBefore(firstId, secondId);
    await workspaces.select(secondId);
    const selectedSecond = await workspaces.baseline();
    await workspaces.select(firstId);
    const selectedFirst = await workspaces.baseline();
    await workspaces.select(secondId);
    const afterSwitch = await workspaces.baseline();
    await workspaces.archiveSession(ARCHIVED_SESSION);
    await workspaces.pinSession(PINNED_SESSION);

    const files = new WorkspaceFiles();
    files.initialize(workspaces, {});
    const read = await files.read(firstId, WORKSPACE_A_FILE);

    const workspaceBefore = await workspaces.baseline();
    const workspaceSwitch: WorkspaceSwitchTranscript = {
      orderTitles: workspaceBefore.items.map((item) => item.title),
      selectedSecondTitle: titleOf(selectedSecond, selectedSecond.activeWorkspaceId),
      selectedFirstTitle: titleOf(selectedFirst, selectedFirst.activeWorkspaceId),
      // The final active workspace after returning to the second one.
      fileText: read.text,
      fileEof: read.eof,
      archivedSessionIds: [...workspaceBefore.archivedSessionIds],
      pinnedSessionIds: [...workspaceBefore.pinnedSessionIds],
    };
    const activeTitleBeforeRestart = titleOf(
      afterSwitch,
      afterSwitch.activeWorkspaceId
    );

    // ---- Step 6: restart --------------------------------------------------
    const sessionEventCountBefore = (await query.getSessionRecord(sessionId))
      .eventCount;
    const sessionLastSeqBefore = await sessions.flush(sessionId);
    const planStateBefore = await planMode.get(sessionId);
    const goalBefore = await goals.get(sessionId);

    planMode.dispose();
    goals.dispose();
    await schedules.dispose();
    disposeQuery();
    await workspaces.dispose();
    await interactions.dispose();
    bus.clear();
    while (disposeTools.length) {
      try {
        disposeTools.pop()?.();
      } catch {
        // best-effort teardown
      }
    }
    for (const alias of aliases) {
      try {
        Adapter.unregister(alias);
      } catch {
        // best-effort teardown
      }
    }

    // Reopen the very same filesystem roots with the same aliases.
    await sessions.initialize({
      adapter: "fs",
      root: sessionRoot,
      alias: sessionAlias,
    });
    const restoredPlan = new PlanModeService();
    restoredPlan.initialize({ sessions, prompts, bus });
    const planStateAfter = await restoredPlan.get(sessionId);

    const restoredGoals = new GoalService();
    restoredGoals.initialize({ sessions, bus });
    const goalAfter = await restoredGoals.get(sessionId);

    const restoredQuery = new SessionQueryService();
    const disposeRestoredQuery = restoredQuery.initialize({ sessions });
    const recordAfter = await restoredQuery.getSessionRecord(sessionId);
    const historyAfter = await sessions.history(sessionId);
    const schedulePersisted =
      scheduleMessages(historyAfter).some((event) =>
        String((event.payload as Record<string, any>).content ?? "").includes(
          SCHEDULE_PROMPT
        )
      );

    const restoredWorkspaces = new WorkspaceRegistry();
    await restoredWorkspaces.initialize(
      {},
      { adapter: "fs", root: workspaceDataRoot, alias: workspaceAlias, watch: false }
    );
    const workspaceAfter = await restoredWorkspaces.baseline();
    const restoredFiles = new WorkspaceFiles();
    restoredFiles.initialize(restoredWorkspaces, {});
    const readAfter = await restoredFiles.read(firstId, WORKSPACE_A_FILE);

    const workspaceOrderAfter = workspaceAfter.items.map((item) => item.title);
    const restart: RestartTranscript = {
      sessionEventCountBefore,
      sessionEventCountAfter: recordAfter.eventCount,
      sessionLastSeqBefore,
      sessionLastSeqAfter: await sessions.flush(sessionId),
      recordTitleAfter: recordAfter.title,
      scheduleMessagePersisted: schedulePersisted,
      planStateAfter: { active: planStateAfter.active, entered: planStateAfter.entered },
      planStateRestored:
        planStateAfter.active === planStateBefore.active &&
        planStateAfter.entered === planStateBefore.entered,
      goalPhaseAfter: goalAfter?.phase,
      goalRoundsStartedAfter: goalAfter?.roundsStarted,
      goalRestored:
        goalAfter?.phase === goalBefore?.phase &&
        goalAfter?.roundsStarted === goalBefore?.roundsStarted,
      workspaceOrderTitlesAfter: workspaceOrderAfter,
      workspaceOrderRestored:
        JSON.stringify(workspaceOrderAfter) ===
        JSON.stringify(workspaceBefore.items.map((item) => item.title)),
      activeTitleAfter: titleOf(workspaceAfter, workspaceAfter.activeWorkspaceId),
      activeTitleRestored:
        titleOf(workspaceAfter, workspaceAfter.activeWorkspaceId) ===
        activeTitleBeforeRestart,
      archivedSessionIdsAfter: [...workspaceAfter.archivedSessionIds],
      pinnedSessionIdsAfter: [...workspaceAfter.pinnedSessionIds],
      fileTextAfter: readAfter.text,
      fileRestored: readAfter.text === WORKSPACE_A_CONTENT && readAfter.eof === true,
    };

    disposeRestoredQuery();
    restoredPlan.dispose();
    restoredGoals.dispose();
    await restoredWorkspaces.dispose();

    return {
      scenario: WORKFLOW_STATE_PARITY_SCENARIO,
      steps: {
        plan,
        goal: goalTranscript,
        schedule: scheduleTranscript,
        query: queryTranscript,
        workspaceSwitch,
        restart,
      },
    };
  } finally {
    try {
      planMode.dispose();
    } catch {
      // best-effort teardown
    }
    try {
      goals.dispose();
    } catch {
      // best-effort teardown
    }
    await schedules.dispose().catch(() => undefined);
    await workspaces.dispose().catch(() => undefined);
    await interactions.dispose().catch(() => undefined);
    try {
      disposeQuery();
    } catch {
      // best-effort teardown
    }
    while (disposeTools.length) {
      try {
        disposeTools.pop()?.();
      } catch {
        // best-effort teardown
      }
    }
    bus.clear();
    for (const alias of aliases) {
      try {
        Adapter.unregister(alias);
      } catch {
        // best-effort teardown
      }
    }
    await rm(harnessRoot, { recursive: true, force: true }).catch(
      () => undefined
    );
  }
}

function titleOf(
  baseline: { activeWorkspaceId?: string; items: Array<{ workspaceId: string; title: string }> },
  workspaceId: string | undefined
): string | undefined {
  if (!workspaceId) return undefined;
  return baseline.items.find((item) => item.workspaceId === workspaceId)?.title;
}

async function writeFileAt(
  root: string,
  relativePath: string,
  content: string
): Promise<void> {
  const absolute = join(root, relativePath);
  await mkdir(dirname(absolute), { recursive: true });
  await writeFile(absolute, content, "utf8");
}
