import { itReportsOnFailure } from "@decaf-ts/for-testing";
import {
  GOAL_ACTIVATION_EVENT,
  type GoalView,
} from "../../../../src/backend/core/goal/types";
import {
  bootGoalHarness,
  captureError,
  installReporter,
  newReport,
  submitReport,
  type GoalHarness,
} from "./support";
import { describe, beforeEach, afterEach } from "vitest";

const ref = (goal: GoalView | { id: string; revision: number }) => ({
  id: goal.id,
  revision: goal.revision,
});

describe("unit: goal lifecycle transitions (GoalService)", () => {
  const reporter = installReporter("unit-goal-lifecycle");
  let h: GoalHarness;

  beforeEach(async () => {
    h = await bootGoalHarness("goal lifecycle");
  });

  afterEach(async () => {
    await h.dispose();
  });

  void itReportsOnFailure(
    "drives create -> pause -> resume -> block -> resume -> complete through phase and activation",
    async () => {
      const report = newReport();

      const created = await h.goals.create(h.sessionId, {
        objective: "  Ship the durable goal  ",
      });
      report.assertToBe("active", created.phase, "create phase");
      report.assertToBe("armed", created.activation, "create activation");
      report.assertToBe(1, created.revision, "create revision");
      report.assertToBe(0, created.roundsStarted, "create roundsStarted");
      report.assertToBe(256, created.maxGoalRounds, "default maxGoalRounds");
      report.assertToBe(
        "Ship the durable goal",
        created.objective,
        "objective is trimmed"
      );

      const paused = await h.goals.pause(h.sessionId, ref(created));
      report.assertToBe("paused", paused.phase, "pause phase");
      report.assertToBe("disarmed", paused.activation, "pause activation");
      report.assertToBe(created.revision + 1, paused.revision, "pause revision");

      const resumed = await h.goals.resume(h.sessionId, ref(paused));
      report.assertToBe("active", resumed.phase, "resume phase");
      report.assertToBe("armed", resumed.activation, "resume activation");

      const blocked = await h.goals.block(
        h.sessionId,
        ref(resumed),
        { code: "needs-input", message: "waiting on credentials" }
      );
      report.assertToBe("blocked", blocked.phase, "block phase");
      report.assertToBe("disarmed", blocked.activation, "block activation");
      report.assertToBe(
        "needs-input",
        blocked.blockedReason?.code,
        "block reason code"
      );
      report.assertToBe(
        "waiting on credentials",
        blocked.blockedReason?.message,
        "block reason message"
      );

      const resumedAgain = await h.goals.resume(h.sessionId, ref(blocked));
      report.assertToBe("active", resumedAgain.phase, "resume-after-block phase");
      report.assertToBe(
        "armed",
        resumedAgain.activation,
        "resume-after-block activation"
      );
      report.assertToBe(
        undefined,
        resumedAgain.blockedReason,
        "resume clears the blocker"
      );

      const completed = await h.goals.complete(h.sessionId, ref(resumedAgain));
      report.assertToBe("complete", completed.phase, "complete phase");
      report.assertToBe("disarmed", completed.activation, "complete activation");

      await submitReport(reporter, report, {
        status: 200,
        data: { created, paused, resumed, blocked, resumedAgain, completed },
      });
    }
  );

  void itReportsOnFailure(
    "edits objective and cap without changing phase or round counter",
    async () => {
      const report = newReport();
      const created = await h.goals.create(h.sessionId, {
        objective: "first objective",
        maxGoalRounds: 5,
      });
      await h.sessions.append(
        h.sessionId,
        "user/message",
        {
          id: "round-1",
          role: "user",
          content: "round",
          source: {
            kind: "goal",
            goalId: created.id,
            revision: created.revision,
            round: 1,
          },
        }
      );

      const before = await h.goals.get(h.sessionId);
      report.assertToBe(1, before?.roundsStarted, "round admitted before edit");

      const edited = await h.goals.edit(h.sessionId, ref(created), {
        objective: "second objective",
        maxGoalRounds: 9,
      });
      report.assertToBe("active", edited.phase, "edit preserves phase");
      report.assertToBe(
        created.revision + 1,
        edited.revision,
        "edit advances revision"
      );
      report.assertToBe("second objective", edited.objective, "edit objective");
      report.assertToBe(9, edited.maxGoalRounds, "edit raises cap");
      report.assertToBe(1, edited.roundsStarted, "edit preserves roundsStarted");

      await submitReport(reporter, report, {
        status: 200,
        data: { created, edited },
      });
    }
  );

  void itReportsOnFailure(
    "clears to a revisioned tombstone and then reports no current goal",
    async () => {
      const report = newReport();
      const created = await h.goals.create(h.sessionId, { objective: "to clear" });

      const tombstone = await h.goals.clear(h.sessionId, ref(created));
      report.assertToBe(created.id, tombstone.id, "tombstone id");
      report.assertToBe(
        created.revision + 1,
        tombstone.revision,
        "tombstone revision"
      );

      const after = await h.goals.get(h.sessionId);
      report.assertToBe(undefined, after, "get after clear");

      const history = await h.sessions.history(h.sessionId);
      const clears = history.filter(
        (event) =>
          event.type === "goal/change" &&
          (event.payload as Record<string, any>).operation === "clear"
      );
      report.assertToBe(1, clears.length, "one durable clear tombstone");
      report.assertToEqual(
        { id: created.id, revision: created.revision + 1 },
        (clears[0].payload as Record<string, any>).cleared,
        "durable tombstone payload"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: { tombstone },
      });
    }
  );

  void itReportsOnFailure(
    "replaces a completed goal with a fresh create",
    async () => {
      const report = newReport();
      const first = await h.goals.create(h.sessionId, { objective: "first" });
      const completed = await h.goals.complete(h.sessionId, ref(first));
      report.assertToBe("complete", completed.phase, "first completed");

      const second = await h.goals.create(h.sessionId, { objective: "second" });
      report.assertToBe("active", second.phase, "replacement phase");
      report.assertToBe("armed", second.activation, "replacement activation");
      report.assertToBe(1, second.revision, "replacement revision");
      report.assertToBe(
        true,
        second.id !== first.id,
        "replacement uses a fresh goal id"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: { first, second },
      });
    }
  );

  void itReportsOnFailure(
    "rejects a second create while the current goal is unfinished",
    async () => {
      const report = newReport();
      await h.goals.create(h.sessionId, { objective: "already here" });
      const error = await captureError(() =>
        h.goals.create(h.sessionId, { objective: "duplicate" })
      );
      report.assertToBe(
        "GOAL_ALREADY_EXISTS",
        error?.reason,
        "duplicate create reason"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: { reason: error?.reason },
      });
    }
  );

  void itReportsOnFailure(
    "rejects every mutation on a stale revision with GOAL_STALE_REVISION",
    async () => {
      const report = newReport();
      const created = await h.goals.create(h.sessionId, {
        objective: "cas guarded",
        maxGoalRounds: 4,
      });
      const stale = { id: created.id, revision: created.revision + 99 };

      const attempts: Record<string, () => Promise<unknown>> = {
        edit: () =>
          h.goals.edit(h.sessionId, stale, { objective: "nope" }),
        pause: () => h.goals.pause(h.sessionId, stale),
        resume: () => h.goals.resume(h.sessionId, stale),
        complete: () => h.goals.complete(h.sessionId, stale),
        block: () =>
          h.goals.block(h.sessionId, stale, {
            code: "stale",
            message: "stale attempt",
          }),
        clear: () => h.goals.clear(h.sessionId, stale),
      };

      for (const [operation, attempt] of Object.entries(attempts)) {
        const error = await captureError(attempt);
        report.assertToBe(
          "GOAL_STALE_REVISION",
          error?.reason,
          `${operation} stale revision reason`
        );
      }

      const still = await h.goals.get(h.sessionId);
      report.assertToBe("active", still?.phase, "stale attempts leave goal active");

      await submitReport(reporter, report, {
        status: 200,
        data: { created },
      });
    }
  );

  void itReportsOnFailure(
    "emits an activation event only when disarm changes the activation without a durable mutation",
    async () => {
      const report = newReport();
      const seen: Array<Record<string, any>> = [];
      const off = h.bus.register<Record<string, any>>(
        GOAL_ACTIVATION_EVENT,
        "emit",
        (payload) => {
          seen.push(payload);
        }
      );
      const settle = () => new Promise<void>((resolve) => setTimeout(resolve, 5));
      try {
        const created = await h.goals.create(h.sessionId, {
          objective: "activation notices",
        });
        await settle();
        report.assertToBe(0, seen.length, "durable create emits no activation event");

        await h.goals.disarm(h.sessionId);
        await settle();
        report.assertToBe(1, seen.length, "disarm emits one activation event");
        report.assertToBe(h.sessionId, seen[0]?.sessionId, "event names the session");
        report.assertToBe("disarmed", seen[0]?.activation, "event carries the activation");

        await h.goals.disarm(h.sessionId);
        await settle();
        report.assertToBe(1, seen.length, "repeating disarm emits nothing");

        await h.goals.resume(h.sessionId, ref(created));
        await settle();
        report.assertToBe(1, seen.length, "durable resume emits no activation event");

        await h.goals.disarm(h.sessionId);
        await settle();
        report.assertToBe(2, seen.length, "arm then disarm emits again");
      } finally {
        off();
      }
      await submitReport(reporter, report, {
        status: 200,
        data: { seen },
      });
    }
  );
});
