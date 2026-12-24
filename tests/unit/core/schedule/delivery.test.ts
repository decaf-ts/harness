import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { Adapter } from "@decaf-ts/core";
import { itReportsOnFailure } from "@decaf-ts/for-testing";
import { ScheduleService } from "../../../../src/backend/core/schedule/ScheduleService";
import { SessionLogService } from "../../../../src/backend/core/session/SessionLogService";
import type { SessionEvent } from "../../../../src/shared/session/models";
import {
  installReporter,
  newReport,
  submitReport,
} from "../tools/support";
import { describe, beforeEach, afterEach } from "vitest";

const T0 = Date.UTC(2026, 0, 1, 0, 0, 0);
const MINUTE = 60_000;

function userMessages(events: SessionEvent[]): SessionEvent[] {
  return events.filter((event) => event.type === "user/message");
}

describe("schedule delivery runtime (unit)", () => {
  const reporter = installReporter("unit-schedule-delivery");
  const aliases: string[] = [];

  let sessions: SessionLogService;
  let schedules: ScheduleService;
  let sessionId: string;

  const trackAlias = (prefix: string): string => {
    const alias = `${prefix}-${randomUUID()}`;
    aliases.push(alias);
    return alias;
  };

  beforeEach(async () => {
    sessions = new SessionLogService();
    await sessions.initialize({
      adapter: "ram",
      alias: trackAlias("harness-schedule-delivery-sessions"),
    });
    const session = await sessions.createSession({ title: "schedule target" });
    sessionId = session.sessionId;

    schedules = new ScheduleService();
    schedules.initialize(
      { sessions },
      {
        adapter: "ram",
        alias: trackAlias("harness-schedule-delivery"),
        autoStart: false,
        now: () => T0,
      }
    );
  });

  afterEach(async () => {
    if (schedules) await schedules.dispose();
    while (aliases.length) {
      Adapter.unregister(aliases.pop()!);
    }
  });

  void itReportsOnFailure(
    "delivers one user/message for a due schedule and never duplicates it on a repeat pass",
    async () => {
      const report = newReport();

      const created = await schedules.create({
        title: "One-shot reminder",
        prompt: "Remember to rotate the deployment key.",
        timing: { kind: "at", at: T0 },
        target: { kind: "session", sessionId },
      });

      const firstPass = await schedules.deliverDue(T0, { await: true });
      report.assertToBe(1, firstPass.due, "first pass due count");
      report.assertToBe(1, firstPass.delivered, "first pass delivered count");
      report.assertToBe(0, firstPass.failed, "first pass failed count");
      report.assertToBe(1, firstPass.results.length, "first pass result count");
      report.assertToBe(0, firstPass.failures.length, "first pass failure count");
      report.assertToBe(T0, firstPass.results[0].occurrenceAt, "result occurrence instant");

      const firstHistory = userMessages(await sessions.history(sessionId));
      report.assertToBe(1, firstHistory.length, "exactly one user/message delivered");
      const payload = firstHistory[0].payload as Record<string, any>;
      report.assertToBe("schedule", payload.source?.kind, "message source kind");
      report.assertToBe(created.id, payload.source?.scheduleId, "message source schedule id");
      report.assertToBe(T0, payload.source?.occurrenceAt, "message source occurrence instant");
      report.assertToContain(
        String(payload.content),
        "Remember to rotate the deployment key.",
        "prompt is present in the delivered content"
      );

      const view = await schedules.get(created.id);
      report.assertToBe(1, view.deliveredCount, "delivered count advanced once");
      report.assertToBe("ended", view.status, "one-shot schedule ended after delivery");

      const secondPass = await schedules.deliverDue(T0, { await: true });
      report.assertToBe(0, secondPass.delivered, "repeat pass delivers nothing");
      report.assertToBe(0, secondPass.due, "repeat pass has nothing due");

      const secondHistory = userMessages(await sessions.history(sessionId));
      report.assertToBe(1, secondHistory.length, "repeat pass does not duplicate the message");

      await submitReport(reporter, report, { status: 200, data: { id: created.id } });
    }
  );

  void itReportsOnFailure(
    "fires a missed every schedule exactly once for the latest occurrence",
    async () => {
      const report = newReport();

      const startAt = T0 + MINUTE;
      const created = await schedules.create({
        title: "Minute heartbeat",
        prompt: "Run the recurring health check.",
        timing: { kind: "every", everySeconds: 60, startAt },
        target: { kind: "session", sessionId },
      });
      report.assertToBe(startAt, created.nextRunAt, "first run anchors on startAt");

      const laterInstant = T0 + 5 * MINUTE;
      const latestExpected = T0 + 5 * MINUTE;

      const firstPass = await schedules.deliverDue(laterInstant, { await: true });
      report.assertToBe(1, firstPass.delivered, "missed run delivered once");
      report.assertToBe(1, firstPass.due, "missed run counted once");
      report.assertToBe(latestExpected, firstPass.results[0].occurrenceAt, "latest occurrence delivered");

      const view = await schedules.get(created.id);
      report.assertToBe(1, view.deliveredCount, "delivered count is exactly one");
      report.assertToBe(latestExpected, view.lastOccurrenceAt, "last occurrence records the latest missed run");
      report.assertToBe("active", view.status, "recurring schedule stays active");

      const history = userMessages(await sessions.history(sessionId));
      report.assertToBe(1, history.length, "one missed-run message delivered");
      const payload = history[0].payload as Record<string, any>;
      report.assertToBe(latestExpected, payload.source?.occurrenceAt, "message carries latest occurrence");

      const secondPass = await schedules.deliverDue(laterInstant, { await: true });
      report.assertToBe(0, secondPass.delivered, "second pass delivers nothing");
      report.assertToBe(0, secondPass.due, "second pass has nothing due");
      const afterSecond = userMessages(await sessions.history(sessionId));
      report.assertToBe(1, afterSecond.length, "second pass adds no message");

      await submitReport(reporter, report, { status: 200, data: { id: created.id } });
    }
  );
});
