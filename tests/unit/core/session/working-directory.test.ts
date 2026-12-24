import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { Adapter } from "@decaf-ts/core";
import { itReportsOnFailure } from "@decaf-ts/for-testing";
import { HarnessError } from "../../../../src/shared/errors";
import { SessionLogService } from "../../../../src/backend/core/session/SessionLogService";
import {
  WORKING_DIRECTORY_CHANGE_EVENT,
  WORKSPACE_ROOT_CHANGE_EVENT,
  WorkingDirectoryError,
  WorkingDirectoryService,
  registerWorkingDirectoryEventTypes,
} from "../../../../src/backend/core/session/working-directory";
import { SessionEventTypeRegistry } from "../../../../src/shared/session/models";
import {
  installReporter,
  newReport,
  removeDir,
  submitReport,
  tempDir,
} from "../tools/support";
import { describe, beforeEach, afterEach } from "vitest";

describe("working-directory contract (real session log)", () => {
  const reporter = installReporter("unit-session-working-directory");
  const aliases: string[] = [];
  const roots: string[] = [];

  let sessions: SessionLogService;

  const trackAlias = (prefix: string): string => {
    const alias = `${prefix}-${randomUUID()}`;
    aliases.push(alias);
    return alias;
  };

  beforeEach(async () => {
    sessions = new SessionLogService();
    await sessions.initialize({
      adapter: "ram",
      alias: trackAlias("harness-working-dir-ram"),
    });
  });

  afterEach(async () => {
    while (aliases.length) {
      Adapter.unregister(aliases.pop()!);
    }
    while (roots.length) {
      await removeDir(roots.pop()!);
    }
  });

  void itReportsOnFailure(
    "registers the legacy and workspace-root event types reversibly",
    async () => {
      const report = newReport();
      const registry = new SessionEventTypeRegistry([]);
      const dispose = registerWorkingDirectoryEventTypes(registry);

      report.assertToBe(
        true,
        registry.has(WORKSPACE_ROOT_CHANGE_EVENT),
        "workspace-root type registered"
      );
      report.assertToBe(
        true,
        registry.has(WORKING_DIRECTORY_CHANGE_EVENT),
        "legacy type registered"
      );
      dispose();
      report.assertToBe(
        false,
        registry.has(WORKSPACE_ROOT_CHANGE_EVENT),
        "workspace-root type unwound"
      );
      report.assertToBe(
        false,
        registry.has(WORKING_DIRECTORY_CHANGE_EVENT),
        "legacy type unwound"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: { registered: true },
      });
    }
  );

  void itReportsOnFailure(
    "records ordered changes and folds them into current and replay state",
    async () => {
      const report = newReport();
      const session = await sessions.createSession({ title: "cwd" });
      const sessionId = session.sessionId;
      const service = new WorkingDirectoryService({
        sessions,
        now: () => 1_000,
      });

      report.assertToBe(null, await service.current(sessionId), "no directory yet");

      const first = await service.set(sessionId, "/s/one");
      report.assertToBe("/s/one", first.cwd, "absolute directory");
      report.assertToBe(null, first.previousCwd, "first change has no previous cwd");
      report.assertToBe(false, first.recovered, "not recovered");

      const second = await service.set(sessionId, "two");
      report.assertToBe("/s/one/two", second.cwd, "relative directory resolves");
      report.assertToBe("/s/one", second.previousCwd, "previous cwd recorded");

      const third = await service.set(sessionId, "/s/three", { recovered: true });
      report.assertToBe(true, third.recovered, "recovered flag recorded");

      const changes = await service.changes(sessionId);
      report.assertToEqual(
        ["/s/one", "/s/one/two", "/s/three"],
        changes.map((change) => change.cwd),
        "ordered change list"
      );
      report.assertToEqual(
        [null, "/s/one", "/s/one/two"],
        changes.map((change) => change.previousCwd),
        "previous cwd chain"
      );
      report.assertToEqual(
        [false, false, true],
        changes.map((change) => change.recovered),
        "recovered flags"
      );

      const state = await service.replay(sessionId);
      report.assertToBe("/s/three", state.cwd, "replay folds the last change");
      report.assertToBe(third.seq, state.eventSeq, "event seq is the last change");
      report.assertToBe(3, state.changes.length, "replay change count");
      report.assertToBe("/s/three", await service.current(sessionId), "current directory");

      await submitReport(reporter, report, {
        status: 200,
        data: { changes, state },
      });
    }
  );

  void itReportsOnFailure(
    "validates the target directory and rejects invalid input with a typed error",
    async () => {
      const report = newReport();
      const session = await sessions.createSession({ title: "cwd errors" });
      const sessionId = session.sessionId;
      const service = new WorkingDirectoryService({
        sessions,
        validate: (cwd) => cwd === "/allowed",
      });

      const empty = await service.set(sessionId, "   ").then(
        () => undefined,
        (error: unknown) => error
      );
      report.assertToBe(
        true,
        empty instanceof WorkingDirectoryError,
        "empty path rejects"
      );
      report.assertToBe(
        "WORKING_DIRECTORY_INVALID",
        (empty as WorkingDirectoryError)?.workingDirectoryCode,
        "empty path code"
      );

      const missing = await service.set(sessionId, "/denied").then(
        () => undefined,
        (error: unknown) => error
      );
      report.assertToBe(
        true,
        missing instanceof WorkingDirectoryError,
        "invalid directory rejects"
      );
      report.assertToBe(
        "WORKING_DIRECTORY_NOT_FOUND",
        (missing as WorkingDirectoryError)?.workingDirectoryCode,
        "invalid directory code"
      );
      report.assertToBe(400, (empty as HarnessError)?.code, "invalid status");
      report.assertToBe(404, (missing as HarnessError)?.code, "not-found status");

      const allowed = await service.set(sessionId, "/allowed");
      report.assertToBe("/allowed", allowed.cwd, "allowed directory persists");

      await submitReport(reporter, report, {
        status: 200,
        data: { allowed },
      });
    }
  );

  void itReportsOnFailure(
    "defaults, ensures, and renders the working directory",
    async () => {
      const report = newReport();
      const session = await sessions.createSession({ title: "cwd defaults" });
      const sessionId = session.sessionId;

      const defaults = new WorkingDirectoryService({
        sessions,
        defaultDirectory: "/default",
      });
      const emptyState = await defaults.replay(sessionId);
      report.assertToBe("/default", emptyState.cwd, "default directory before any change");
      report.assertToBe(-1, emptyState.eventSeq, "no change seq");
      report.assertToEqual([], emptyState.changes, "no changes");

      report.assertToBe("", defaults.contextText(null), "empty context text");
      report.assertToBe(
        'Current working directory: "/default".',
        defaults.contextText("/default"),
        "context text"
      );
      report.assertToBe(
        'Current working directory: "/default".',
        await defaults.render(sessionId),
        "render uses the folded directory"
      );

      const stale = await sessions.createSession({ title: "cwd stale" });
      await defaults.set(stale.sessionId, "/stale");

      const fallback = new WorkingDirectoryService({
        sessions,
        defaultDirectory: "/fresh",
        validate: (cwd) => cwd === "/fresh",
      });
      report.assertToBe(
        "/fresh",
        await fallback.ensure(stale.sessionId),
        "ensure falls back when the current directory is invalid"
      );

      const unavailable = new WorkingDirectoryService({
        sessions,
        validate: () => false,
      });
      const ensureError = await unavailable.ensure(stale.sessionId).then(
        () => undefined,
        (error: unknown) => error
      );
      report.assertToBe(
        "WORKING_DIRECTORY_UNAVAILABLE",
        (ensureError as WorkingDirectoryError)?.workingDirectoryCode,
        "ensure reports unavailable"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: { emptyState },
      });
    }
  );

  void itReportsOnFailure(
    "ignores legacy working-directory/change events when folding the log",
    async () => {
      const report = newReport();
      const session = await sessions.createSession({ title: "legacy cwd" });
      const sessionId = session.sessionId;
      const service = new WorkingDirectoryService({
        sessions,
        defaultDirectory: "/default",
      });

      await sessions.append(sessionId, WORKING_DIRECTORY_CHANGE_EVENT, {
        sessionId,
        cwd: "/legacy-only",
        previousCwd: null,
        createdAt: 5,
      });

      const legacyChanges = await service.changes(sessionId);
      report.assertToEqual([], legacyChanges, "legacy event is ignored");
      const legacyState = await service.replay(sessionId);
      report.assertToBe("/default", legacyState.cwd, "legacy event does not move cwd");

      const root = await sessions.append(sessionId, WORKSPACE_ROOT_CHANGE_EVENT, {
        sessionId,
        cwd: "/real",
        previousCwd: null,
        createdAt: 6,
      });
      const changes = await service.changes(sessionId);
      report.assertToBe(1, changes.length, "only the workspace-root change folds");
      report.assertToBe("/real", changes[0].cwd, "workspace-root cwd");
      report.assertToBe(root.seq, changes[0].seq, "workspace-root seq");
      report.assertToBe("/real", await service.current(sessionId), "current uses the real change");

      await submitReport(reporter, report, {
        status: 200,
        data: { changes },
      });
    }
  );

  void itReportsOnFailure(
    "replays the same directory and ordered change list after an fs restart",
    async () => {
      const report = newReport();
      const root = await tempDir("harness-working-dir-fs-");
      roots.push(root);
      const alias = trackAlias("harness-working-dir-fs");

      await sessions.initialize({ adapter: "fs", root, alias });
      const session = await sessions.createSession({ title: "restart cwd" });
      const sessionId = session.sessionId;
      const service = new WorkingDirectoryService({
        sessions,
        now: () => 2_000,
      });
      await service.set(sessionId, "/s/one");
      await service.set(sessionId, "two");
      await service.set(sessionId, "/s/three", { recovered: true });
      const before = await service.replay(sessionId);

      Adapter.unregister(alias);
      await sessions.initialize({ adapter: "fs", root, alias });
      const restarted = new WorkingDirectoryService({ sessions });
      const after = await restarted.replay(sessionId);

      report.assertToEqual(before, after, "replay is identical after restart");
      report.assertToBe("/s/three", after.cwd, "directory survives restart");
      report.assertToEqual(
        ["/s/one", "/s/one/two", "/s/three"],
        after.changes.map((change) => change.cwd),
        "ordered change list survives restart"
      );
      report.assertToBe(true, after.changes[2].recovered, "recovered flag survives restart");

      await submitReport(reporter, report, {
        status: 200,
        data: { before, after },
      });
    }
  );
});
