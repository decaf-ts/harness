import { itReportsOnFailure } from "@decaf-ts/for-testing";
import { foldGoal } from "../../../../src/backend/core/goal/state";
import type { GoalSnapshot } from "../../../../src/backend/core/goal/types";
import {
  admitGoalRound,
  bootGoalHarness,
  captureError,
  goalChangeEvent,
  goalRoundMessage,
  installReporter,
  newReport,
  snapshotChange,
  submitReport,
  userMessageEvent,
  type GoalHarness,
} from "./support";
import { describe, beforeEach, afterEach } from "vitest";

const ref = (goal: { id: string; revision: number }) => ({
  id: goal.id,
  revision: goal.revision,
});

describe("unit: goal replay from the durable session log", () => {
  const reporter = installReporter("unit-goal-replay");
  let h: GoalHarness;

  beforeEach(async () => {
    h = await bootGoalHarness("goal replay");
  });

  afterEach(async () => {
    await h.dispose();
  });

  void itReportsOnFailure(
    "folds create -> rounds -> pause/resume/block/resume -> complete identically to replay",
    async () => {
      const report = newReport();
      const created = await h.goals.create(h.sessionId, {
        objective: "durable objective",
        maxGoalRounds: 5,
      });
      await admitGoalRound(h.sessions, h.sessionId, created.id, created.revision, 1);
      await admitGoalRound(h.sessions, h.sessionId, created.id, created.revision, 2);

      const paused = await h.goals.pause(h.sessionId, ref(created));
      const resumed = await h.goals.resume(h.sessionId, ref(paused));
      const blocked = await h.goals.block(h.sessionId, ref(resumed), {
        code: "needs-input",
        message: "blocked once",
      });
      const resumedAgain = await h.goals.resume(h.sessionId, ref(blocked));
      const completed = await h.goals.complete(h.sessionId, ref(resumedAgain));

      const history = await h.sessions.history(h.sessionId);
      const folded = foldGoal(history);
      report.assertToBe("complete", folded.goal?.phase, "folded phase");
      report.assertToBe(2, folded.roundsStarted, "folded roundsStarted");
      report.assertToBe(6, folded.goal?.revision, "folded revision");
      report.assertToBe(
        "durable objective",
        folded.goal?.objective,
        "folded objective"
      );

      const replayed = await h.goals.replay(h.sessionId);
      report.assertToEqual(folded, replayed, "service replay matches pure fold");

      const view = await h.goals.get(h.sessionId);
      report.assertToBe(completed.phase, view?.phase, "view phase");
      report.assertToBe(2, view?.roundsStarted, "view roundsStarted");
      report.assertToBe(6, view?.revision, "view revision");
      report.assertToBe("disarmed", view?.activation, "completed goal disarmed");

      const operations = history
        .filter((event) => event.type === "goal/change")
        .map((event) => (event.payload as Record<string, any>).operation);
      report.assertToEqual(
        ["create", "pause", "resume", "block", "resume", "complete"],
        operations,
        "durable mutation sequence"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: { folded, replayed, view, operations },
      });
    }
  );

  void itReportsOnFailure(
    "recovers the same durable state from a fresh service, disarmed",
    async () => {
      const report = newReport();
      const created = await h.goals.create(h.sessionId, {
        objective: "survives re-init",
        maxGoalRounds: 5,
      });
      await admitGoalRound(h.sessions, h.sessionId, created.id, created.revision, 1);

      h.goals.dispose();
      h.goals.initialize({ sessions: h.sessions, bus: h.bus });

      const recovered = await h.goals.get(h.sessionId);
      report.assertToBe(created.id, recovered?.id, "recovered goal id");
      report.assertToBe("active", recovered?.phase, "recovered phase");
      report.assertToBe(1, recovered?.roundsStarted, "recovered roundsStarted");
      report.assertToBe(
        "disarmed",
        recovered?.activation,
        "re-init leaves activation disarmed"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: { created, recovered },
      });
    }
  );

  void itReportsOnFailure(
    "disarms an armed goal when the bus emits agent/created",
    async () => {
      const report = newReport();
      const created = await h.goals.create(h.sessionId, {
        objective: "disarm on agent create",
      });
      report.assertToBe("armed", created.activation, "create arms");

      await h.bus.dispatch("agent/created", { sessionId: h.sessionId });

      const after = await h.goals.get(h.sessionId);
      report.assertToBe("active", after?.phase, "phase unaffected");
      report.assertToBe("disarmed", after?.activation, "agent/created disarms");

      await submitReport(reporter, report, {
        status: 200,
        data: { created, after },
      });
    }
  );

  void itReportsOnFailure(
    "surfaces GOAL_STATE_CORRUPT for malformed goal changes and rounds",
    async () => {
      const report = newReport();
      const t = 1_000;
      const base: GoalSnapshot = {
        id: "goal-log",
        revision: 1,
        objective: "logged goal",
        phase: "active",
        maxGoalRounds: 5,
      };
      const create = goalChangeEvent(snapshotChange("create", base, 0, t, t));

      const badRevision = goalChangeEvent(
        snapshotChange(
          "pause",
          { ...base, revision: 3, phase: "paused" },
          0,
          t,
          t + 1
        )
      );
      const revisionError = await captureError(async () =>
        foldGoal([create, badRevision])
      );
      report.assertToBe(
        "GOAL_STATE_CORRUPT",
        revisionError?.reason,
        "bad revision step is corrupt"
      );

      const illegalPhase = goalChangeEvent(
        snapshotChange(
          "pause",
          { ...base, revision: 2, phase: "active" },
          0,
          t,
          t + 1
        )
      );
      const phaseError = await captureError(async () =>
        foldGoal([create, illegalPhase])
      );
      report.assertToBe(
        "GOAL_STATE_CORRUPT",
        phaseError?.reason,
        "illegal phase transition is corrupt"
      );

      const skippedRound = userMessageEvent(
        goalRoundMessage(base.id, base.revision, 2)
      );
      const roundError = await captureError(async () =>
        foldGoal([create, skippedRound])
      );
      report.assertToBe(
        "GOAL_STATE_CORRUPT",
        roundError?.reason,
        "non-sequential round is corrupt"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: {
          reasons: [revisionError?.reason, phaseError?.reason, roundError?.reason],
        },
      });
    }
  );

  void itReportsOnFailure(
    "clears a corrupt goal with a recovery tombstone and permits a fresh goal without deleting events",
    async () => {
      const report = newReport();
      const created = await h.goals.create(h.sessionId, {
        objective: "will be cleared after corruption",
        maxGoalRounds: 4,
      });
      const healthy = await h.goals.get(h.sessionId);
      const corrupt = snapshotChange(
        "pause",
        {
          id: created.id,
          revision: created.revision + 2,
          objective: created.objective,
          phase: "paused",
          maxGoalRounds: created.maxGoalRounds,
        },
        healthy?.roundsStarted ?? 0,
        healthy?.createdAt ?? 1,
        healthy?.updatedAt ?? 1
      );
      await h.sessions.append(h.sessionId, "goal/change", { ...corrupt });
      const beforeClear = await h.sessions.history(h.sessionId);
      const corruptError = await captureError(() => h.goals.get(h.sessionId));
      report.assertToBe(
        "GOAL_STATE_CORRUPT",
        corruptError?.reason,
        "get surfaces corrupt log before clear"
      );

      const tombstone = await h.goals.clearCorrupt(h.sessionId);
      report.assertToBe(created.id, tombstone.id, "recovery tombstone id");
      report.assertToBe(
        created.revision + 1,
        tombstone.revision,
        "recovery tombstone advances the last valid revision"
      );
      const afterClear = await h.sessions.history(h.sessionId);
      report.assertToBe(
        beforeClear.length + 1,
        afterClear.length,
        "only one event was appended"
      );
      report.assertToEqual(
        beforeClear.map((event) => event.id),
        afterClear.slice(0, beforeClear.length).map((event) => event.id),
        "no earlier event was deleted"
      );
      report.assertToBe(undefined, await h.goals.get(h.sessionId), "cleared goal");

      const fresh = await h.goals.create(h.sessionId, {
        objective: "fresh after clear",
      });
      report.assertToBe("active", fresh.phase, "fresh goal works");
      report.assertToBe("armed", fresh.activation, "fresh goal armed");
      report.assertToBe(
        true,
        fresh.id !== created.id,
        "fresh goal uses a new id"
      );
      await submitReport(reporter, report, {
        status: 200,
        data: { tombstone, fresh },
      });
    }
  );

  void itReportsOnFailure(
    "treats a round message written after a clear as no goal and allows a fresh goal",
    async () => {
      const report = newReport();
      const created = await h.goals.create(h.sessionId, {
        objective: "cleared before a late round",
        maxGoalRounds: 4,
      });
      await h.goals.clear(h.sessionId, ref(created));
      await h.sessions.append(
        h.sessionId,
        "user/message",
        goalRoundMessage(created.id, created.revision, 1)
      );

      const history = await h.sessions.history(h.sessionId);
      const folded = foldGoal(history);
      report.assertToBe(undefined, folded.goal, "late round folds to no goal");
      report.assertToBe(
        undefined,
        await h.goals.get(h.sessionId),
        "late round after clear reads as no goal"
      );

      const fresh = await h.goals.create(h.sessionId, {
        objective: "fresh after a late round",
      });
      report.assertToBe("active", fresh.phase, "fresh goal works");
      report.assertToBe("armed", fresh.activation, "fresh goal armed");
      await submitReport(reporter, report, {
        status: 200,
        data: { folded, fresh },
      });
    }
  );

  void itReportsOnFailure(
    "rejects a durably appended malformed change without exposing partial state",
    async () => {
      const report = newReport();
      const created = await h.goals.create(h.sessionId, {
        objective: "will be corrupted",
        maxGoalRounds: 4,
      });
      const healthy = await h.goals.get(h.sessionId);
      const corrupt = snapshotChange(
        "pause",
        {
          id: created.id,
          revision: created.revision + 2,
          objective: created.objective,
          phase: "paused",
          maxGoalRounds: created.maxGoalRounds,
        },
        healthy?.roundsStarted ?? 0,
        healthy?.createdAt ?? 1,
        healthy?.updatedAt ?? 1
      );
      await h.sessions.append(h.sessionId, "goal/change", {
        ...corrupt,
      });

      const replayError = await captureError(() => h.goals.replay(h.sessionId));
      report.assertToBe(
        "GOAL_STATE_CORRUPT",
        replayError?.reason,
        "replay surfaces corrupt log"
      );

      const getError = await captureError(() => h.goals.get(h.sessionId));
      report.assertToBe(
        "GOAL_STATE_CORRUPT",
        getError?.reason,
        "get surfaces corrupt log instead of partial state"
      );

      h.goals.dispose();
      h.goals.initialize({ sessions: h.sessions, bus: h.bus });
      const freshError = await captureError(() => h.goals.get(h.sessionId));
      report.assertToBe(
        "GOAL_STATE_CORRUPT",
        freshError?.reason,
        "a fresh service still rejects the corrupt log"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: { created, reasons: [replayError?.reason, getError?.reason, freshError?.reason] },
      });
    }
  );
});
