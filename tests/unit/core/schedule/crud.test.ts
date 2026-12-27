import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { Adapter } from "@decaf-ts/core";
import { itReportsOnFailure } from "@decaf-ts/for-testing";
import { ScheduleError } from "../../../../src/backend/core/schedule/errors";
import { ScheduleService } from "../../../../src/backend/core/schedule/ScheduleService";
import { SessionLogService } from "../../../../src/backend/core/session/SessionLogService";
import {
  installReporter,
  newReport,
  submitReport,
} from "../tools/support";
import { describe, beforeEach, afterEach } from "vitest";

const NOW = Date.UTC(2026, 0, 1, 0, 0, 0);
const ONE_HOUR = 3_600_000;

function reasonOf(error: unknown): string | undefined {
  return error instanceof ScheduleError ? error.reason : undefined;
}

async function capture(fn: () => Promise<unknown>): Promise<unknown> {
  try {
    await fn();
    return undefined;
  } catch (error: unknown) {
    return error;
  }
}

describe("schedule service CRUD (unit)", () => {
  const reporter = installReporter("unit-schedule-crud");
  const aliases: string[] = [];

  let sessions: SessionLogService;
  let schedules: ScheduleService;
  let sessionAlias: string;

  const trackAlias = (prefix: string): string => {
    const alias = `${prefix}-${randomUUID()}`;
    aliases.push(alias);
    return alias;
  };

  beforeEach(async () => {
    sessionAlias = trackAlias("harness-schedule-crud-sessions");
    sessions = new SessionLogService();
    await sessions.initialize({ adapter: "ram", alias: sessionAlias });
    await sessions.createSession({ sessionId: "session-a", title: "Session A" });

    schedules = new ScheduleService();
    schedules.initialize(
      { sessions },
      {
        adapter: "ram",
        alias: trackAlias("harness-schedule-crud"),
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
    "creates, reads, lists, edits, pauses, resumes and deletes one schedule with monotonic revisions",
    async () => {
      const report = newReport();

      const created = await schedules.create({
        title: "Daily digest",
        prompt: "Summarize the day for the operator.",
        timing: { kind: "at", at: NOW + ONE_HOUR },
        target: { kind: "session", sessionId: "session-a" },
      });

      report.assertToBe(1, created.revision, "create revision");
      report.assertToBe("active", created.status, "create status");
      report.assertToBe(true, created.active, "create active flag");
      report.assertToBe("at", created.kind, "create kind");
      report.assertToBe(NOW + ONE_HOUR, created.nextRunAt, "create next run");
      report.assertToBe(0, created.deliveredCount, "create delivered count");
      report.assertToBe("session-a", created.targetSessionId, "create target session");

      const read = await schedules.get(created.id);
      report.assertToEqual(created, read, "get returns the created view");

      const all = await schedules.list();
      report.assertToEqual([created.id], all.map((view) => view.id), "list returns creation");

      report.assertToEqual(
        [created.id],
        (await schedules.list({ active: true })).map((view) => view.id),
        "list active=true includes the schedule"
      );
      report.assertToEqual(
        [],
        (await schedules.list({ active: false })).map((view) => view.id),
        "list active=false excludes the schedule"
      );
      report.assertToEqual(
        [created.id],
        (await schedules.list({ status: "active" })).map((view) => view.id),
        "list status=active includes the schedule"
      );
      report.assertToEqual(
        [],
        (await schedules.list({ status: "paused" })).map((view) => view.id),
        "list status=paused excludes the schedule"
      );

      const edited = await schedules.edit(created.id, {
        title: "Weekly digest",
        prompt: "Summarize the week for the operator.",
      });
      report.assertToBe(2, edited.revision, "edit revision increments");
      report.assertToBe("Weekly digest", edited.title, "edit title applied");
      report.assertToBe(
        "Summarize the week for the operator.",
        edited.prompt,
        "edit prompt applied"
      );

      const paused = await schedules.pause(created.id);
      report.assertToBe(3, paused.revision, "pause revision increments");
      report.assertToBe("paused", paused.status, "pause status");
      report.assertToBe(false, paused.active, "pause active flag");

      const resumed = await schedules.resume(created.id);
      report.assertToBe(4, resumed.revision, "resume revision increments");
      report.assertToBe("active", resumed.status, "resume status");
      report.assertToBe(true, resumed.active, "resume active flag");

      await schedules.delete(created.id);

      const missing = await capture(() => schedules.get(created.id));
      report.assertToBe(
        "SCHEDULE_NOT_FOUND",
        reasonOf(missing),
        "deleted schedule reports SCHEDULE_NOT_FOUND"
      );
      report.assertToEqual([], await schedules.list(), "list is empty after delete");

      await submitReport(reporter, report, { status: 200, data: { id: created.id } });
    }
  );

  void itReportsOnFailure(
    "reports SCHEDULE_NOT_FOUND for an unknown id",
    async () => {
      const report = newReport();

      const error = await capture(() => schedules.get("schedule-does-not-exist"));
      report.assertToBe(
        "SCHEDULE_NOT_FOUND",
        reasonOf(error),
        "unknown id reason"
      );
      report.assertToBe(true, error instanceof ScheduleError, "unknown id is a ScheduleError");

      await submitReport(reporter, report, { status: 404, data: {} });
    }
  );
});
