import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { Adapter } from "@decaf-ts/core";
import { itReportsOnFailure } from "@decaf-ts/for-testing";
import { SessionLogService } from "../../../../src/backend/core/session/SessionLogService";
import {
  TimeContextService,
  formatTimeContext,
  offsetMinutesFor,
  resolveTimeZone,
} from "../../../../src/backend/core/context/index";
import {
  installReporter,
  newReport,
  removeDir,
  submitReport,
  tempDir,
} from "../tools/support";
import { describe, afterEach } from "vitest";

describe("TimeContextService", () => {
  const reporter = installReporter("unit-context-time");
  const roots: string[] = [];
  const aliases: string[] = [];

  afterEach(async () => {
    while (aliases.length) {
      Adapter.unregister(aliases.pop()!);
    }
    while (roots.length) {
      await removeDir(roots.pop()!);
    }
  });

  void itReportsOnFailure(
    "derives its timestamp from the persisted createdAt and stays stable across a service restart",
    async () => {
      const report = newReport();
      const root = await tempDir("harness-ctx-time-fs-");
      roots.push(root);
      const alias = `harness-ctx-time-${randomUUID()}`;
      aliases.push(alias);

      const sessions = new SessionLogService();
      await sessions.initialize({ adapter: "fs", root, alias });
      const session = await sessions.createSession({ title: "time context" });
      const sessionId = session.sessionId;
      const persisted = await sessions.getSession(sessionId);
      const expectedTimestamp = new Date(persisted.createdAt).getTime();
      report.assertToBeGreaterThan(
        0,
        expectedTimestamp,
        "persisted createdAt is a real instant"
      );

      // A clock far ahead of createdAt proves `resolve` reads the persisted
      // session rather than falling back to `now`.
      const time = new TimeContextService({
        sessions,
        timeZone: "UTC",
        now: () => expectedTimestamp + 5_000_000,
      });
      const context = await time.resolve(sessionId);

      report.assertToBe(sessionId, context.sessionId, "session id");
      report.assertToBe(
        expectedTimestamp,
        context.timestamp,
        "timestamp derives from persisted createdAt"
      );
      report.assertToBe(
        new Date(expectedTimestamp).toISOString(),
        context.isoTimestamp,
        "iso timestamp"
      );
      report.assertToBe("UTC", context.timeZone, "time zone");
      report.assertToBe(0, context.offsetMinutes, "offset minutes");

      const again = await time.resolve(sessionId);
      report.assertToEqual(context, again, "same session resolves identically");

      // Simulate a restart: drop the owning adapter and reopen the same
      // filesystem root with a brand new session log + time service.
      Adapter.unregister(alias);
      const restarted = new SessionLogService();
      await restarted.initialize({ adapter: "fs", root, alias });
      const relaunched = await restarted.getSession(sessionId);
      const relaunchedTimestamp = new Date(relaunched.createdAt).getTime();
      report.assertToBe(
        expectedTimestamp,
        relaunchedTimestamp,
        "createdAt survives the restart"
      );

      const restartTime = new TimeContextService({
        sessions: restarted,
        timeZone: "UTC",
        now: () => relaunchedTimestamp + 9_000_000,
      });
      const restartedContext = await restartTime.resolve(sessionId);
      report.assertToEqual(
        context,
        restartedContext,
        "time context stable across service restart"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: { context, restartedContext },
      });
    }
  );

  void itReportsOnFailure(
    "formats deterministically for a fixed clock",
    async () => {
      const report = newReport();
      const alias = `harness-ctx-time-format-${randomUUID()}`;
      aliases.push(alias);
      const sessions = new SessionLogService();
      await sessions.initialize({ adapter: "ram", alias });

      const base = Date.UTC(2024, 0, 1, 0, 0, 0);
      const at = base + 90_000;
      const service = new TimeContextService({
        sessions,
        timeZone: "UTC",
        now: () => at,
      });
      const context = service.build("session-fixed", base);

      const first = service.render(context, at);
      const second = service.render(context, at);
      report.assertToBe(first, second, "render is deterministic");
      report.assertToBe(
        formatTimeContext(context, at),
        first,
        "render matches formatTimeContext"
      );
      report.assertToContain(
        first,
        "Session time context (session session-fixed)",
        "session line"
      );
      report.assertToContain(first, context.isoTimestamp, "started timestamp");
      report.assertToContain(first, "UTC+00:00", "offset label");
      report.assertToContain(first, "Elapsed: 1m 30s", "elapsed duration");

      report.assertToBe(0, offsetMinutesFor(base, "UTC"), "UTC offset");
      report.assertToBe(
        330,
        offsetMinutesFor(base, "Asia/Kolkata"),
        "Kolkata offset"
      );
      report.assertToBe(
        "Asia/Kolkata",
        resolveTimeZone(" Asia/Kolkata "),
        "explicit time zone is trimmed"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: { rendered: first },
      });
    }
  );
});
