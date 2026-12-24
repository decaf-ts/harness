/**
 * Phase 4.10 (WF-11) — workflow and session-state parity gate (QA lane D).
 *
 * The single scripted scenario exit test: it boots the real Phase 4 seams and
 * exercises plan mode, the goal lifecycle, scheduled delivery, session query,
 * a workspace switch, and a full service restart in one run. It asserts each
 * capability's real behavior, then runs the scenario a second time to prove the
 * normalized transcript is byte-for-byte deterministic.
 *
 * `run-workflow-state-parity.mjs` additionally runs this file in two separate
 * processes and diffs the emitted transcript files for cross-process parity
 * (see `harness/workdocs/parity/workflow-state/`).
 */
import "reflect-metadata";
import { mkdir, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { Logging } from "@decaf-ts/logging";
import {
  WORKFLOW_STATE_PARITY_SCENARIO,
  runWorkflowStateParityScenario,
  type WorkflowStateParityTranscript,
} from "./scenario";
import { beforeAll, describe, expect, it, vi } from "vitest";

vi.setConfig({ testTimeout: 240_000, hookTimeout: 240_000 });

process.env.LEVEL = "error";

beforeAll(() => {
  Logging.setConfig({ level: "error" });
});

const SESSION_TITLE = "WF-11 workflow-state parity";
const WORKSPACE_A_TITLE = "Alpha workspace";
const WORKSPACE_B_TITLE = "Beta workspace";
const WORKSPACE_A_CONTENT = "alpha workspace file";

function assertScenario(transcript: WorkflowStateParityTranscript): void {
  expect(transcript.scenario).toBe(WORKFLOW_STATE_PARITY_SCENARIO);

  // ---- Step 1: plan mode --------------------------------------------------
  expect(transcript.steps.plan).toEqual({
    entered: true,
    policySectionPresent: true,
    policySectionSeeded: true,
    reviewQuestionId: "plan-review",
    reviewOptions: ["Approve", "Keep planning"],
    approvedToolIsError: false,
    stateAfterApproval: { active: false, entered: true },
  });

  // ---- Step 2: goal lifecycle --------------------------------------------
  expect(transcript.steps.goal).toEqual({
    rounds: 1,
    phase: "complete",
    activation: "disarmed",
    roundsStarted: 1,
    durableRoundSources: [{ revision: 1, round: 1 }],
  });

  // ---- Step 3: schedule delivery -----------------------------------------
  expect(transcript.steps.schedule).toEqual({
    delivered: 1,
    failed: 0,
    messageSourceKind: "schedule",
    messageHasPrompt: true,
    messageCount: 1,
  });

  // ---- Step 4: session query ---------------------------------------------
  const query = transcript.steps.query;
  expect(query.sessionCount).toBe(1);
  expect(query.recordTitle).toBe(SESSION_TITLE);
  expect(query.recordModel).toBe("mock-model");
  expect(query.eventCount).toBeGreaterThan(0);
  expect(query.lastSeq).toBe(query.eventCount - 1);
  expect(query.titleFilterMatches).toBe(1);
  expect(query.planSearchFindsPlan).toBe(true);
  expect(query.scheduleSearchFindsPrompt).toBe(true);
  expect(query.traceTurnCount).toBeGreaterThanOrEqual(2);
  expect(query.traceStepCount).toBeGreaterThanOrEqual(2);
  expect(query.traceToolCallCount).toBeGreaterThanOrEqual(3);
  expect(query.stats.turns).toBe(query.traceTurnCount);
  expect(query.stats.steps).toBe(query.traceStepCount);
  expect(query.stats.toolCalls).toBe(query.traceToolCallCount);
  expect(query.stats.toolResults).toBe(query.traceToolCallCount);
  expect(query.stats.firstSeq).toBe(0);
  expect(query.stats.lastSeq).toBe(query.lastSeq);
  expect(query.stats.messages).toBeGreaterThanOrEqual(3);
  expect(query.stats.userMessages).toBeGreaterThanOrEqual(1);
  expect(query.stats.assistantMessages).toBeGreaterThanOrEqual(1);

  // ---- Step 5: workspace switch ------------------------------------------
  expect(transcript.steps.workspaceSwitch).toEqual({
    orderTitles: [WORKSPACE_A_TITLE, WORKSPACE_B_TITLE],
    selectedSecondTitle: WORKSPACE_B_TITLE,
    selectedFirstTitle: WORKSPACE_A_TITLE,
    fileText: WORKSPACE_A_CONTENT,
    fileEof: true,
    archivedSessionIds: ["parity-archived-session"],
    pinnedSessionIds: ["parity-pinned-session"],
  });

  // ---- Step 6: restart ----------------------------------------------------
  const restart = transcript.steps.restart;
  expect(restart.sessionEventCountBefore).toBeGreaterThan(0);
  expect(restart.sessionEventCountAfter).toBe(restart.sessionEventCountBefore);
  expect(restart.sessionLastSeqAfter).toBe(restart.sessionLastSeqBefore);
  expect(restart.recordTitleAfter).toBe(SESSION_TITLE);
  expect(restart.scheduleMessagePersisted).toBe(true);
  expect(restart.planStateAfter).toEqual({ active: false, entered: true });
  expect(restart.planStateRestored).toBe(true);
  expect(restart.goalPhaseAfter).toBe("complete");
  expect(restart.goalRoundsStartedAfter).toBe(1);
  expect(restart.goalRestored).toBe(true);
  expect(restart.workspaceOrderTitlesAfter).toEqual([
    WORKSPACE_A_TITLE,
    WORKSPACE_B_TITLE,
  ]);
  expect(restart.workspaceOrderRestored).toBe(true);
  expect(restart.activeTitleAfter).toBe(WORKSPACE_B_TITLE);
  expect(restart.activeTitleRestored).toBe(true);
  expect(restart.archivedSessionIdsAfter).toEqual(["parity-archived-session"]);
  expect(restart.pinnedSessionIdsAfter).toEqual(["parity-pinned-session"]);
  expect(restart.fileTextAfter).toBe(WORKSPACE_A_CONTENT);
  expect(restart.fileRestored).toBe(true);
}

describe("integration: workflow and session-state parity scenario", () => {
  it("exercises plan + goal + schedule + query + workspace switch + restart deterministically", async () => {
    const first = await runWorkflowStateParityScenario();
    assertScenario(first);

    const second = await runWorkflowStateParityScenario();
    assertScenario(second);

    // Deterministic evidence: the normalized transcript is byte-for-byte equal
    // across independent runs (no ids, paths, timestamps or durations).
    expect(JSON.stringify(second)).toBe(JSON.stringify(first));

    const evidencePath = process.env.PARITY_WORKFLOW_STATE_EVIDENCE_PATH;
    if (evidencePath) {
      await mkdir(dirname(evidencePath), { recursive: true });
      await writeFile(evidencePath, `${JSON.stringify(first, null, 2)}\n`, "utf8");
    }
  });
});
