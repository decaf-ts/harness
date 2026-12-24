import { itReportsOnFailure } from "@decaf-ts/for-testing";
import type { GoalView } from "../../../../src/backend/core/goal/types";
import {
  admitGoalRound,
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

describe("unit: goal round cap (GoalService)", () => {
  const reporter = installReporter("unit-goal-round-cap");
  let h: GoalHarness;

  beforeEach(async () => {
    h = await bootGoalHarness("goal round cap");
  });

  afterEach(async () => {
    await h.dispose();
  });

  void itReportsOnFailure(
    "defaults an omitted cap to 256 and rejects invalid caps",
    async () => {
      const report = newReport();
      const created = await h.goals.create(h.sessionId, {
        objective: "default capped",
      });
      report.assertToBe(256, created.maxGoalRounds, "omitted cap uses 256");

      for (const invalid of [0, -1, 1.5, Number.NaN, Infinity]) {
        const error = await captureError(() =>
          h.goals.create(h.sessionId, {
            objective: `invalid ${invalid}`,
            maxGoalRounds: invalid,
          })
        );
        report.assertToBe(
          "GOAL_INVALID_MAX_ROUNDS",
          error?.reason,
          `invalid cap ${invalid} is rejected`
        );
      }

      await submitReport(reporter, report, {
        status: 200,
        data: { created },
      });
    }
  );

  void itReportsOnFailure(
    "fails resume once the cap is exhausted, then succeeds after edit raises the cap",
    async () => {
      const report = newReport();
      const created = await h.goals.create(h.sessionId, {
        objective: "one round only",
        maxGoalRounds: 1,
      });
      await admitGoalRound(
        h.sessions,
        h.sessionId,
        created.id,
        created.revision,
        1
      );
      const paused = await h.goals.pause(h.sessionId, ref(created));
      report.assertToBe(1, paused.roundsStarted, "round counter at cap");

      const resumeError = await captureError(() =>
        h.goals.resume(h.sessionId, ref(paused))
      );
      report.assertToBe(
        "GOAL_INVALID_TRANSITION",
        resumeError?.reason,
        "resume rejected at exhausted cap"
      );

      const edited = await h.goals.edit(h.sessionId, ref(paused), {
        maxGoalRounds: 2,
      });
      report.assertToBe("paused", edited.phase, "edit keeps paused phase");
      report.assertToBe(2, edited.maxGoalRounds, "cap raised");

      const resumed = await h.goals.resume(h.sessionId, ref(edited));
      report.assertToBe("active", resumed.phase, "resume after cap raise");
      report.assertToBe("armed", resumed.activation, "resume arms the goal");

      await submitReport(reporter, report, {
        status: 200,
        data: { created, paused, edited, resumed },
      });
    }
  );

  void itReportsOnFailure(
    "stops continuation at the cap by blocking with a round-limit reason",
    async () => {
      const report = newReport();
      const cap = 3;
      const created = await h.goals.create(h.sessionId, {
        objective: "run to the cap",
        maxGoalRounds: cap,
      });

      for (let round = 1; round <= cap; round += 1) {
        const next = await h.goals.nextRound(h.sessionId);
        report.assertToBe(round, next?.round, `nextRound returns round ${round}`);
        report.assertToBe(
          round,
          next?.message.source.round,
          `round ${round} message source round`
        );
        report.assertToBe(
          created.revision,
          next?.message.source.revision,
          `round ${round} message source revision`
        );
        report.assertToBe(
          created.id,
          next?.message.source.goalId,
          `round ${round} message source goal id`
        );
        await h.sessions.append(h.sessionId, "user/message", next!.message);
      }

      const atCap = await h.goals.get(h.sessionId);
      report.assertToBe(cap, atCap?.roundsStarted, "round counter reaches cap");
      report.assertToBe("active", atCap?.phase, "goal still active at cap");

      const beyond = await h.goals.nextRound(h.sessionId);
      report.assertToBe(undefined, beyond, "nextRound refuses past the cap");

      const blocked = await h.goals.get(h.sessionId);
      report.assertToBe("blocked", blocked?.phase, "exhausted goal is blocked");
      report.assertToBe(
        "round-limit",
        blocked?.blockedReason?.code,
        "round-limit block reason code"
      );
      report.assertToBe("disarmed", blocked?.activation, "exhausted goal disarmed");
      report.assertToBe(cap, blocked?.roundsStarted, "cap counter preserved");

      const history = await h.sessions.history(h.sessionId);
      const goalRounds = history
        .filter(
          (event) =>
            event.type === "user/message" &&
            (event.payload as Record<string, any>).source?.kind === "goal"
        )
        .map((event) => (event.payload as Record<string, any>).source.round);
      report.assertToEqual(
        [1, 2, 3],
        goalRounds,
        "durable goal-round messages are ordered"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: { created, blocked, goalRounds },
      });
    }
  );

  void itReportsOnFailure(
    "does not reserve a round for a paused or disarmed goal",
    async () => {
      const report = newReport();
      const created = await h.goals.create(h.sessionId, {
        objective: "paused goal",
        maxGoalRounds: 5,
      });
      const paused = await h.goals.pause(h.sessionId, ref(created));
      report.assertToBe("disarmed", paused.activation, "pause disarms");

      const pausedNext = await h.goals.nextRound(h.sessionId);
      report.assertToBe(undefined, pausedNext, "paused goal yields no round");

      await h.goals.resume(h.sessionId, ref(paused));
      await h.goals.disarm(h.sessionId);
      const disarmedNext = await h.goals.nextRound(h.sessionId);
      report.assertToBe(undefined, disarmedNext, "disarmed goal yields no round");

      await submitReport(reporter, report, {
        status: 200,
        data: { created, paused },
      });
    }
  );
});
