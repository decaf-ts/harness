import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { itReportsOnFailure } from "@decaf-ts/for-testing";
import { SessionLogService } from "../../../../src/backend/core/session/SessionLogService";
import { WorkspaceRegistry } from "../../../../src/backend/core/workspace/WorkspaceRegistry";
import { WorkspaceError } from "../../../../src/backend/core/workspace/errors";
import { captureRejection } from "../helpers";
import {
  installReporter,
  newReport,
  removeDir,
  submitReport,
  tempDir,
} from "../tools/support";
import { describe, beforeEach, afterEach } from "vitest";

describe("WorkspaceRegistry session membership with a real SessionLogService", () => {
  const reporter = installReporter("unit-workspace-sessions");
  const dirs: string[] = [];
  let sessions: SessionLogService;
  let registry: WorkspaceRegistry;
  let workspaceId: string;
  let firstSessionId: string;
  let secondSessionId: string;
  let thirdSessionId: string;

  async function newDir(prefix: string): Promise<string> {
    const directory = await tempDir(prefix);
    dirs.push(directory);
    return directory;
  }

  beforeEach(async () => {
    const root = await newDir("harness-workspace-sessions-");
    const alias = `harness-workspace-sessions-${randomUUID()}`;
    sessions = new SessionLogService();
    await sessions.initialize({ adapter: "ram", alias });
    registry = new WorkspaceRegistry();
    await registry.initialize({ sessions }, { adapter: "ram", alias });
    workspaceId = (await registry.create({ path: root, title: "Sessions" })).workspace
      .workspaceId;
    firstSessionId = (await sessions.createSession({ title: "s1" })).sessionId;
    secondSessionId = (await sessions.createSession({ title: "s2" })).sessionId;
    thirdSessionId = (await sessions.createSession({ title: "s3" })).sessionId;
  });

  afterEach(async () => {
    await registry.dispose();
    while (dirs.length) await removeDir(dirs.pop()!);
  });

  void itReportsOnFailure(
    "STEP 1 - attach prepends, insertSessionBefore reorders and detach removes",
    async () => {
      const report = newReport();
      await registry.attachSession(workspaceId, firstSessionId);
      await registry.attachSession(workspaceId, secondSessionId);
      const attached = await registry.attachSession(workspaceId, thirdSessionId);
      report.assertToEqual(
        [thirdSessionId, secondSessionId, firstSessionId],
        attached.workspace.sessionIds,
        "attach prepends newest session"
      );

      const reordered = await registry.insertSessionBefore(
        workspaceId,
        firstSessionId,
        thirdSessionId
      );
      report.assertToEqual(
        [firstSessionId, thirdSessionId, secondSessionId],
        reordered.workspace.sessionIds,
        "insertSessionBefore moves the session"
      );

      const detached = await registry.detachSession(
        workspaceId,
        thirdSessionId
      );
      report.assertToEqual(
        [firstSessionId, secondSessionId],
        detached.workspace.sessionIds,
        "detach removes the session"
      );
      report.assertToEqual(
        [firstSessionId, secondSessionId],
        (await registry.get(workspaceId))?.sessionIds,
        "membership is persisted"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: { workspace: detached.workspace },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 2 - unknown sessions are 404 and pin/archive transitions enforce the 409 archived rule",
    async () => {
      const report = newReport();

      const unknown = await captureRejection(
        registry.attachSession(workspaceId, "session-unknown")
      );
      report.assertToBe(
        "WORKSPACE_SESSION_UNKNOWN",
        (unknown as WorkspaceError).reason,
        "unknown session reason"
      );
      report.assertToBe(404, (unknown as WorkspaceError).code, "unknown session status");

      const archived = await registry.archiveSession(firstSessionId);
      report.assertToEqual([firstSessionId], archived.archivedSessionIds, "archived set");

      const pinWhileArchived = await captureRejection(
        registry.pinSession(firstSessionId)
      );
      report.assertToBe(
        "WORKSPACE_SESSION_ARCHIVED",
        (pinWhileArchived as WorkspaceError).reason,
        "pin while archived reason"
      );
      report.assertToBe(409, (pinWhileArchived as WorkspaceError).code, "pin while archived status");

      const unarchived = await registry.unarchiveSession(firstSessionId);
      report.assertToEqual([], unarchived.archivedSessionIds, "unarchived set");

      const pinned = await registry.pinSession(firstSessionId);
      report.assertToEqual([firstSessionId], pinned.pinnedSessionIds, "pinned set");

      const archivedPinned = await registry.archiveSession(firstSessionId);
      report.assertToEqual(
        [firstSessionId],
        archivedPinned.archivedSessionIds,
        "archiving keeps the archived entry"
      );
      const afterArchivePin = await registry.baseline();
      report.assertToEqual([], afterArchivePin.pinnedSessionIds, "archiving drops the pin");

      await registry.unarchiveSession(firstSessionId);
      await registry.pinSession(secondSessionId);
      const unpinned = await registry.unpinSession(secondSessionId);
      report.assertToEqual([], unpinned.pinnedSessionIds, "unpin removes the pin");

      const baseline = await registry.baseline();
      report.assertToEqual([], baseline.pinnedSessionIds, "baseline pinned empty");
      report.assertToEqual([], baseline.archivedSessionIds, "baseline archived empty");

      await submitReport(reporter, report, {
        status: 200,
        data: { baseline },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 3 - unread marks are idempotent, unknown is 404, archived is 409 and archive clears the mark",
    async () => {
      const report = newReport();

      const marked = await registry.markUnread(firstSessionId);
      report.assertToEqual([firstSessionId], marked.unreadSessionIds, "unread set");
      const again = await registry.markUnread(firstSessionId);
      report.assertToEqual([firstSessionId], again.unreadSessionIds, "marking twice changes nothing");
      report.assertToEqual(
        [firstSessionId],
        (await registry.baseline()).unreadSessionIds,
        "baseline carries the unread set"
      );

      const unknown = await captureRejection(registry.markRead("session-unknown"));
      report.assertToBe("WORKSPACE_SESSION_UNKNOWN", (unknown as WorkspaceError).reason, "unknown unread reason");
      report.assertToBe(404, (unknown as WorkspaceError).code, "unknown unread status");

      const read = await registry.markRead(firstSessionId);
      report.assertToEqual([], read.unreadSessionIds, "markRead removes the mark");
      report.assertToEqual([], (await registry.markRead(firstSessionId)).unreadSessionIds, "markRead twice changes nothing");

      await registry.markUnread(secondSessionId);
      await registry.archiveSession(secondSessionId);
      report.assertToEqual([], (await registry.baseline()).unreadSessionIds, "archive takes the unread mark away");
      const unreadArchived = await captureRejection(registry.markUnread(secondSessionId));
      report.assertToBe("WORKSPACE_SESSION_ARCHIVED", (unreadArchived as WorkspaceError).reason, "unread archived reason");
      report.assertToBe(409, (unreadArchived as WorkspaceError).code, "unread archived status");
      const readArchived = await captureRejection(registry.markRead(secondSessionId));
      report.assertToBe("WORKSPACE_SESSION_ARCHIVED", (readArchived as WorkspaceError).reason, "read archived reason");
      report.assertToBe(409, (readArchived as WorkspaceError).code, "read archived status");

      await registry.unarchiveSession(secondSessionId);
      await registry.attachSession(workspaceId, firstSessionId);
      await registry.attachSession(workspaceId, secondSessionId);
      await registry.markUnread(firstSessionId);
      await registry.markUnread(secondSessionId);
      await registry.archiveAllSessions(workspaceId);
      report.assertToEqual([], (await registry.baseline()).unreadSessionIds, "archive all clears every mark");

      await submitReport(reporter, report, {
        status: 200,
        data: { unread: marked },
      });
    }
  );
});
