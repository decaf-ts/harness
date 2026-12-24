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
} from "../../../unit/core/tools/support";
import { afterEach, beforeEach, describe } from "vitest";

const NOW = Date.UTC(2026, 0, 1, 9, 0, 0);

describe("integration: scheduled delivery lands in a real session", () => {
  const reporter = installReporter("integration-schedule-delivery");
  const aliases: string[] = [];

  let sessions: SessionLogService;
  let schedules: ScheduleService;

  const trackAlias = (prefix: string): string => {
    const alias = `${prefix}-${randomUUID()}`;
    aliases.push(alias);
    return alias;
  };

  beforeEach(async () => {
    sessions = new SessionLogService();
    await sessions.initialize({
      adapter: "ram",
      alias: trackAlias("harness-schedule-int-sessions"),
    });

    schedules = new ScheduleService();
    schedules.initialize(
      { sessions },
      {
        adapter: "ram",
        alias: trackAlias("harness-schedule-int"),
        autoStart: false,
        now: () => NOW,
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
    "delivers one user/message with source.kind=schedule into the target session",
    async () => {
      const report = newReport();

      const session = await sessions.createSession({ title: "scheduled inbox" });
      const sessionId = session.sessionId;

      const created = await schedules.create({
        title: "Deploy check",
        prompt: "Check the deployment status and report back.",
        timing: { kind: "at", at: NOW },
        target: { kind: "session", sessionId },
      });

      const tick = await schedules.deliverDue(NOW, { await: true });
      report.assertToBe(1, tick.delivered, "tick delivered count");
      report.assertToBe(0, tick.failed, "tick failed count");

      const history = await sessions.history(sessionId);
      const messages = history.filter((event: SessionEvent) => event.type === "user/message");
      report.assertToBe(1, messages.length, "exactly one user/message in the session");

      const payload = messages[0].payload as Record<string, any>;
      report.assertToBe("schedule", payload.source?.kind, "source kind is schedule");
      report.assertToBe(created.id, payload.source?.scheduleId, "source schedule id");
      report.assertToBe(NOW, payload.source?.occurrenceAt, "source occurrence instant");
      report.assertToContain(
        String(payload.content),
        "Check the deployment status and report back.",
        "schedule prompt is present in the delivered content"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: { sessionId, scheduleId: created.id },
      });
    }
  );
});
