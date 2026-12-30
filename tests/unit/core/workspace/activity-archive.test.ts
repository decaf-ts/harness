import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { itReportsOnFailure } from "@decaf-ts/for-testing";
import {
  EventBus,
  SESSION_CHANGE_CHANNEL,
  type SessionChange,
} from "../../../../src/backend/core/events/EventBus";
import { SessionLogService } from "../../../../src/backend/core/session/SessionLogService";
import {
  DEFAULT_WORKSPACE_INDEX_CONCURRENCY,
  DEFAULT_WORKSPACE_INDEX_LIMIT,
  WORKSPACE_SESSION_ACTIVITY_CHANNEL,
  WORKSPACE_SESSION_ARCHIVED_CHANNEL,
  WORKSPACE_SESSION_STOP_CHANNEL,
  WORKSPACE_SESSION_UNARCHIVING_CHANNEL,
  WorkspaceError,
  WorkspaceRegistry,
  type WorkspaceActivityPayload,
  type WorkspaceSessionActivity,
} from "../../../../src/backend/core/workspace";
import { captureRejection } from "../helpers";
import {
  installReporter,
  newReport,
  removeDir,
  submitReport,
  tempDir,
} from "../tools/support";
import { describe, beforeEach, afterEach } from "vitest";

function registerActivityProvider(
  bus: EventBus,
  activityFor: (sessionId: string) => WorkspaceSessionActivity[]
): () => void {
  return bus.register<WorkspaceActivityPayload>(
    WORKSPACE_SESSION_ACTIVITY_CHANNEL,
    "waterfall",
    (payload, next) =>
      next({
        ...payload,
        activity: [...activityFor(payload.sessionId), ...payload.activity],
      })
  );
}

describe("WorkspaceRegistry activity descriptors and archive semantics", () => {
  const reporter = installReporter("unit-workspace-activity-archive");
  const dirs: string[] = [];
  let alias: string;
  let sessions: SessionLogService;
  let bus: EventBus;
  let registry: WorkspaceRegistry;

  async function newDir(prefix: string): Promise<string> {
    const directory = await tempDir(prefix);
    dirs.push(directory);
    return directory;
  }

  async function newWorkspace(title: string): Promise<string> {
    const directory = await newDir(`harness-ws-${title.toLowerCase()}-`);
    const created = await registry.create({ path: directory, title });
    return created.workspace.workspaceId;
  }

  beforeEach(async () => {
    alias = `harness-workspace-activity-${randomUUID()}`;
    sessions = new SessionLogService();
    await sessions.initialize({ adapter: "ram", alias });
    bus = new EventBus();
    bus.clear();
    registry = new WorkspaceRegistry();
    await registry.initialize({ bus, sessions }, { adapter: "ram", alias });
  });

  afterEach(async () => {
    await registry.dispose();
    bus.clear();
    while (dirs.length) await removeDir(dirs.pop()!);
  });

  void itReportsOnFailure(
    "STEP 1 - the workspace barrel exports the four session channels and the index defaults",
    async () => {
      const report = newReport();
      report.assertToBe(
        "workspace/session-activity",
        WORKSPACE_SESSION_ACTIVITY_CHANNEL,
        "activity channel name"
      );
      report.assertToBe(
        "workspace/session-stop",
        WORKSPACE_SESSION_STOP_CHANNEL,
        "stop channel name"
      );
      report.assertToBe(
        "workspace/session-archived",
        WORKSPACE_SESSION_ARCHIVED_CHANNEL,
        "archived channel name"
      );
      report.assertToBe(
        "workspace/session-unarchiving",
        WORKSPACE_SESSION_UNARCHIVING_CHANNEL,
        "unarchiving channel name"
      );
      report.assertToBe(
        4,
        DEFAULT_WORKSPACE_INDEX_CONCURRENCY,
        "default index concurrency"
      );
      report.assertToBe(
        200,
        DEFAULT_WORKSPACE_INDEX_LIMIT,
        "default index limit"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: {
          channels: {
            activity: WORKSPACE_SESSION_ACTIVITY_CHANNEL,
            stop: WORKSPACE_SESSION_STOP_CHANNEL,
            archived: WORKSPACE_SESSION_ARCHIVED_CHANNEL,
            unarchiving: WORKSPACE_SESSION_UNARCHIVING_CHANNEL,
          },
        },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 2 - a live turn yields a running descriptor for its workspace only and clears when the turn ends",
    async () => {
      const report = newReport();
      const workspaceA = await newWorkspace("Alpha");
      const workspaceB = await newWorkspace("Beta");
      const session = (await sessions.createSession({ title: "live" })).sessionId;
      await registry.attachSession(workspaceA, session);

      const controller = new AbortController();
      const release = sessions.beginTurn(session, controller);
      report.assertToBe(
        true,
        sessions.isTurnRunning(session),
        "session log reports the turn running"
      );

      const viewA = await registry.get(workspaceA);
      report.assertToBeDefined(viewA?.activity, "workspace A carries an activity descriptor");
      const active = viewA?.activity?.activeSessions ?? [];
      report.assertToBe(1, active.length, "one active session on workspace A");
      report.assertToBe(session, active[0]?.sessionId, "active session id");
      report.assertToBe("running", active[0]?.state, "live turn is running");
      report.assertToEqual(
        ["turn"],
        (active[0]?.activity ?? []).map((entry) => entry.kind),
        "activity family is the built-in turn"
      );

      const viewB = await registry.get(workspaceB);
      report.assertToBeDefined(viewB?.activity, "workspace B still carries a descriptor");
      report.assertToBe(
        0,
        viewB?.activity?.activeSessions?.length,
        "workspace B does not account the session"
      );

      const listed = await registry.list();
      const listedA = listed.find((item) => item.workspaceId === workspaceA);
      report.assertToBe(
        1,
        listedA?.activity?.activeSessions?.length,
        "list carries the activity descriptor"
      );

      release();
      report.assertToBe(
        false,
        sessions.isTurnRunning(session),
        "releasing the turn clears the running state"
      );
      const afterRelease = await registry.get(workspaceA);
      report.assertToBe(
        0,
        afterRelease?.activity?.activeSessions?.length,
        "no active sessions after the turn ends"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: { active, viewB: viewB?.activity },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 3 - activity providers mark a session waiting, then running when a turn family is reported",
    async () => {
      const report = newReport();
      const workspaceId = await newWorkspace("Waiting");
      const session = (await sessions.createSession({ title: "provider" })).sessionId;
      await registry.attachSession(workspaceId, session);

      const disposeJob = registerActivityProvider(bus, (sessionId) =>
        sessionId === session
          ? [{ kind: "job", items: [{ id: "job-1", label: "queued job" }] }]
          : []
      );

      const waiting = await registry.get(workspaceId);
      const waitingEntry = waiting?.activity?.activeSessions?.[0];
      report.assertToBe(session, waitingEntry?.sessionId, "provider-reported session");
      report.assertToBe("waiting", waitingEntry?.state, "non-turn activity is waiting");
      report.assertToBe(false, waitingEntry?.running, "background work is not a running turn");
      report.assertToBe(false, waitingEntry?.waiting, "nobody has to answer background work");
      report.assertToEqual(
        ["job"],
        (waitingEntry?.activity ?? []).map((entry) => entry.kind),
        "job family reported"
      );
      report.assertToEqual(
        [{ id: "job-1", label: "queued job" }],
        waitingEntry?.activity?.[0]?.items,
        "job items preserved"
      );

      const disposeTurn = registerActivityProvider(bus, () => [{ kind: "turn" }]);
      const running = await registry.get(workspaceId);
      report.assertToBe(
        "running",
        running?.activity?.activeSessions?.[0]?.state,
        "a reported turn family flips the state to running"
      );

      disposeTurn();
      disposeJob();
      const cleared = await registry.get(workspaceId);
      report.assertToBe(
        0,
        cleared?.activity?.activeSessions?.length,
        "descriptors disappear once providers stop reporting"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: { waiting: waitingEntry, running: running?.activity },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 4 - a provider-reported active session is refused (409) and persisted nowhere, then archives freely once idle",
    async () => {
      const report = newReport();
      const workspaceId = await newWorkspace("Provider");
      const session = (await sessions.createSession({ title: "provider-active" })).sessionId;
      await registry.attachSession(workspaceId, session);

      const dispose = registerActivityProvider(bus, (sessionId) =>
        sessionId === session ? [{ kind: "subagent", items: [{ id: "agent-7" }] }] : []
      );

      const refused = await captureRejection(registry.archiveSession(session));
      report.assertToBe(
        "WORKSPACE_SESSION_ACTIVE",
        (refused as WorkspaceError).reason,
        "provider activity refuses the archive"
      );
      report.assertToBe(409, (refused as WorkspaceError).code, "refusal is 409");
      report.assertToEqual(
        [],
        (await registry.baseline()).archivedSessionIds,
        "refused archive persists nothing"
      );

      dispose();
      const archived = await registry.archiveSession(session);
      report.assertToContain(
        archived.archivedSessionIds,
        session,
        "idle session archives plainly"
      );
      report.assertToContain(
        (await registry.baseline()).archivedSessionIds,
        session,
        "plain archive persisted"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: { archived },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 5 - stopActivity archives first, aborts the live turn, and dispatches the stop and archived channels",
    async () => {
      const report = newReport();
      const workspaceId = await newWorkspace("Stopping");
      const session = (await sessions.createSession({ title: "running" })).sessionId;
      await registry.attachSession(workspaceId, session);

      const stopped: string[] = [];
      const admitted: string[] = [];
      const disposeStop = bus.register<{ sessionId: string }>(
        WORKSPACE_SESSION_STOP_CHANNEL,
        "parallel",
        (payload) => {
          stopped.push(payload.sessionId);
        }
      );
      const disposeAdmitted = bus.register<{ sessionId: string }>(
        WORKSPACE_SESSION_ARCHIVED_CHANNEL,
        "parallel",
        (payload) => {
          admitted.push(payload.sessionId);
        }
      );

      const controller = new AbortController();
      sessions.beginTurn(session, controller);

      const refused = await captureRejection(registry.archiveSession(session));
      report.assertToBe(
        "WORKSPACE_SESSION_ACTIVE",
        (refused as WorkspaceError).reason,
        "a live turn refuses a plain archive"
      );
      report.assertToBe(409, (refused as WorkspaceError).code, "live turn refusal is 409");
      report.assertToEqual([], stopped, "no stop dispatched while refused");

      const archived = await registry.archiveSession(session, {
        stopActivity: true,
      });
      report.assertToContain(archived.archivedSessionIds, session, "stopActivity archives");
      report.assertToBe(true, controller.signal.aborted, "running turn aborted");
      report.assertToBe(
        false,
        sessions.isTurnRunning(session),
        "session log no longer reports the turn"
      );
      report.assertToContain(stopped, session, "stop channel dispatched");
      report.assertToContain(admitted, session, "archived follow-up admitted");
      report.assertToContain(
        (await registry.baseline()).archivedSessionIds,
        session,
        "archive survived the stop"
      );

      disposeStop();
      disposeAdmitted();

      await submitReport(reporter, report, {
        status: 200,
        data: { archived, stopped, admitted },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 6 - archiveAllSessions refuses atomically with 409 when any candidate is active, then archives every unarchived session and drops pins",
    async () => {
      const report = newReport();
      const workspaceId = await newWorkspace("All");
      const idleSession = (await sessions.createSession({ title: "idle" })).sessionId;
      const busySession = (await sessions.createSession({ title: "busy" })).sessionId;
      await registry.attachSession(workspaceId, idleSession);
      await registry.attachSession(workspaceId, busySession);
      await registry.pinSession(idleSession);

      const controller = new AbortController();
      const release = sessions.beginTurn(busySession, controller);

      const refused = await captureRejection(
        registry.archiveAllSessions(workspaceId)
      );
      report.assertToBe(
        "WORKSPACE_SESSION_ACTIVE",
        (refused as WorkspaceError).reason,
        "active candidate refuses archive-all"
      );
      report.assertToBe(409, (refused as WorkspaceError).code, "archive-all refusal is 409");
      const afterRefusal = await registry.baseline();
      report.assertToEqual(
        [],
        afterRefusal.archivedSessionIds,
        "no partial archive write on refusal"
      );
      report.assertToEqual(
        [idleSession],
        afterRefusal.pinnedSessionIds,
        "pins untouched by the refused call"
      );

      release();
      const archived = await registry.archiveAllSessions(workspaceId);
      report.assertToBeDefined(archived, "archive-all returns a value");
      report.assertToBe(workspaceId, archived?.workspaceId, "archive-all names the workspace");
      report.assertToEqual(
        new Set([idleSession, busySession]),
        new Set(archived?.archived ?? []),
        "both candidates archived"
      );
      const afterArchive = await registry.baseline();
      report.assertToContain(afterArchive.archivedSessionIds, idleSession, "idle archived");
      report.assertToContain(afterArchive.archivedSessionIds, busySession, "busy archived");
      report.assertToEqual([], afterArchive.pinnedSessionIds, "archive-all drops pins");
      report.assertToBe(
        undefined,
        await registry.archiveAllSessions("workspace-unknown"),
        "unknown workspace returns undefined"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: { archived },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 7 - an unarchiving rejection keeps the session archived; a later admitted unarchive removes it",
    async () => {
      const report = newReport();
      const workspaceId = await newWorkspace("Unarchive");
      const session = (await sessions.createSession({ title: "restore" })).sessionId;
      await registry.attachSession(workspaceId, session);
      await registry.archiveSession(session);

      const dispose = bus.register<{ sessionId: string }>(
        WORKSPACE_SESSION_UNARCHIVING_CHANNEL,
        "parallel",
        () => {
          throw new Error("provider refuses to release the session");
        }
      );

      const rejected = await captureRejection(registry.unarchiveSession(session));
      report.assertToBeTruthy(Boolean(rejected), "unarchiving rejection propagates");
      report.assertToContain(
        (await registry.baseline()).archivedSessionIds,
        session,
        "rejected unarchive keeps the archive"
      );

      dispose();
      const restored = await registry.unarchiveSession(session);
      report.assertToEqual([], restored.archivedSessionIds, "admitted unarchive clears the set");

      await submitReport(reporter, report, {
        status: 200,
        data: { restored },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 8 - unarchiving also restores a row that was archived on the session itself, and tells it once",
    async () => {
      const report = newReport();
      const workspaceId = await newWorkspace("Row");
      const inRow = (await sessions.createSession({ title: "in the row" })).sessionId;
      const inSet = (await sessions.createSession({ title: "only in the set" })).sessionId;
      for (const session of [inRow, inSet]) {
        await registry.attachSession(workspaceId, session);
        await registry.archiveSession(session);
      }
      await sessions.updateSessionStatus(inRow, "archived");

      const told: string[] = [];
      const watched = bus.observable<SessionChange>(SESSION_CHANGE_CHANNEL).subscribe((change) => {
        if (change.type === "restored") told.push(change.sessionId);
      });
      await registry.unarchiveSession(inRow);
      await registry.unarchiveSession(inSet);
      await new Promise((resolve) => setTimeout(resolve, 5));
      watched.unsubscribe();

      report.assertToBe("active", (await sessions.getSession(inRow)).status, "the row is active again");
      report.assertToBe("active", (await sessions.getSession(inSet)).status, "the other row stays active");
      report.assertToEqual([inRow, inSet], told, "each return to the list is told once");
      await submitReport(reporter, report, { status: 200, data: { told } });
    }
  );

  void itReportsOnFailure(
    "STEP 9 - isSessionArchived reads only one session from the snapshot through archive and unarchive",
    async () => {
      const report = newReport();
      const session = (await sessions.createSession({ title: "archive state" })).sessionId;
      report.assertToBe(false, await registry.isSessionArchived(session), "active session is not archived");
      await registry.archiveSession(session);
      report.assertToBe(true, await registry.isSessionArchived(session), "archived session is archived");
      report.assertToBe(false, await registry.isSessionArchived("session-unknown"), "unknown session is not archived");
      await registry.unarchiveSession(session);
      report.assertToBe(false, await registry.isSessionArchived(session), "unarchived session is not archived");
      await submitReport(reporter, report, { status: 200, data: { session } });
    }
  );
});
