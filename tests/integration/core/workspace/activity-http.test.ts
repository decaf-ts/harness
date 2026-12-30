import "reflect-metadata";
import { itReportsOnFailure } from "@decaf-ts/for-testing";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Service } from "@decaf-ts/core";
import type { SessionLogService } from "../../../../src/backend/core/session/SessionLogService";
import type { EventBus } from "../../../../src/backend/core/events/EventBus";
import {
  installReporter,
  newReport,
  removeDir,
  submitReport,
} from "../../../unit/core/tools/support";
import {
  bootHarness,
  postJson,
  request,
  serverUrl,
} from "../../server/server-support";
import { afterAll, beforeAll, describe, vi } from "vitest";

const workspaceRoot = mkdtempSync(join(tmpdir(), "harness-ws-activity-http-"));
const secondRoot = mkdtempSync(join(tmpdir(), "harness-ws-activity-http-2-"));
const dataRoot = mkdtempSync(join(tmpdir(), "harness-ws-activity-http-data-"));

process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;

vi.setConfig({ testTimeout: 45000, hookTimeout: 45000 });

const bootOptions = {
  persistence: {
    adapter: "fs" as const,
    root: dataRoot,
    alias: "saa-4411-workspace-activity-http",
  },
  port: 0,
  host: "127.0.0.1",
  profile: "base",
  patchPath: false as const,
  pluginRoots: [] as string[],
};

interface ActiveSessionLike {
  sessionId: string;
  state: string;
  title?: string;
  model?: string;
  updatedAt?: number;
  activity?: Array<{ kind: string; items?: Array<{ id: string }> }>;
}

interface ActivityLike {
  activeSessions?: ActiveSessionLike[];
  archivedSessionIds?: string[];
  index?: IndexStatusLike;
}

interface IndexStatusLike {
  indexConcurrency: number;
  indexLimit: number;
  indexed: number;
  pending: number;
  inFlight: number;
  complete: boolean;
}

interface WorkspaceViewLike {
  workspaceId: string;
  path: string;
  title: string;
  sessionIds: string[];
  activity?: ActivityLike;
}

interface ArchiveValueLike {
  archivedSessionIds: string[];
}

interface ArchiveAllValueLike extends ArchiveValueLike {
  workspaceId: string;
  archived: string[];
}

function sessionsService(): SessionLogService {
  return Service.get<SessionLogService>("harness-sessions");
}

describe("integration: workspace activity, archive, and bounded-index HTTP contracts", () => {
  const reporter = installReporter("integration-workspace-activity-http");
  let server: Awaited<ReturnType<typeof bootHarness>>;
  let baseUrl: string;
  let workspaceA: string;
  let workspaceB: string;
  let sessionA: string;

  beforeAll(async () => {
    server = await bootHarness(bootOptions);
    baseUrl = serverUrl(server);
  });

  afterAll(async () => {
    await server?.close();
    await removeDir(workspaceRoot);
    await removeDir(secondRoot);
    await removeDir(dataRoot);
  });

  void itReportsOnFailure(
    "STEP 1 - GET /workspaces and GET /workspaces/:id carry the base-profile activity descriptor",
    async () => {
      const report = newReport();
      const empty = await request<WorkspaceViewLike[]>(`${baseUrl}/workspaces`);
      report.assertToBe(200, empty.status, "initial list status");
      report.assertToEqual([], empty.body, "initial list is empty");

      const created = await postJson<{
        workspace: WorkspaceViewLike;
        created: boolean;
      }>(`${baseUrl}/workspaces`, { path: workspaceRoot, title: "Activity" });
      report.assertToBe(201, created.status, "create status");
      workspaceA = created.body.workspace.workspaceId;

      const listed = await request<WorkspaceViewLike[]>(`${baseUrl}/workspaces`);
      report.assertToBe(200, listed.status, "list status");
      report.assertToBe(1, listed.body.length, "list has one workspace");
      const listedActivity = listed.body[0].activity;
      report.assertToBeDefined(listedActivity, "GET /workspaces carries activity");
      report.assertToBe(
        true,
        Array.isArray(listedActivity?.activeSessions),
        "list activity exposes activeSessions"
      );
      report.assertToBe(
        true,
        Array.isArray(listedActivity?.archivedSessionIds),
        "list activity exposes archivedSessionIds"
      );

      const fetched = await request<WorkspaceViewLike>(
        `${baseUrl}/workspaces/${workspaceA}`
      );
      report.assertToBe(200, fetched.status, "get status");
      report.assertToBeDefined(fetched.body.activity, "GET /workspaces/:id carries activity");
      report.assertToBe(
        0,
        fetched.body.activity?.activeSessions?.length,
        "no active sessions yet"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: { listed: listed.body, fetched: fetched.body },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 2 - activity and index routes answer, and unknown workspaces are 404",
    async () => {
      const report = newReport();

      const activity = await request<ActivityLike>(
        `${baseUrl}/workspaces/${workspaceA}/activity`
      );
      report.assertToBe(200, activity.status, "activity status");
      report.assertToBe(
        true,
        Array.isArray(activity.body.activeSessions),
        "activity returns activeSessions"
      );

      const unknownActivity = await request(
        `${baseUrl}/workspaces/workspace-unknown/activity`
      );
      report.assertToBe(404, unknownActivity.status, "unknown activity is 404");

      const indexStatus = await request<IndexStatusLike>(
        `${baseUrl}/workspaces/index`
      );
      report.assertToBe(200, indexStatus.status, "index status route");
      for (const field of [
        "indexConcurrency",
        "indexLimit",
        "indexed",
        "pending",
        "inFlight",
      ]) {
        report.assertToBe(
          "number",
          typeof (indexStatus.body as Record<string, any>)[field],
          `index status exposes numeric ${field}`
        );
      }
      report.assertToBe(
        "boolean",
        typeof indexStatus.body.complete,
        "index status exposes complete"
      );
      report.assertToBe(4, indexStatus.body.indexConcurrency, "default concurrency");
      report.assertToBe(200, indexStatus.body.indexLimit, "default limit");

      const ranIndex = await postJson<IndexStatusLike>(
        `${baseUrl}/workspaces/${workspaceA}/index`,
        {}
      );
      report.assertToBe(201, ranIndex.status, "index pass status");
      report.assertToBe(true, ranIndex.body.complete, "empty index pass is complete");

      const unknownIndex = await postJson(
        `${baseUrl}/workspaces/workspace-unknown/index`,
        {}
      );
      report.assertToBe(404, unknownIndex.status, "unknown index pass is 404");

      await submitReport(reporter, report, {
        status: 200,
        data: { activity: activity.body, index: indexStatus.body },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 3 - a live turn yields a running descriptor for its workspace over HTTP",
    async () => {
      const report = newReport();
      const sessions = sessionsService();
      sessionA = (await sessions.createSession({ title: "live-http" })).sessionId;
      const controller = new AbortController();
      const release = sessions.beginTurn(sessionA, controller);

      const attached = await postJson<{ workspace: WorkspaceViewLike }>(
        `${baseUrl}/workspaces/${workspaceA}/sessions`,
        { sessionId: sessionA }
      );
      report.assertToBe(201, attached.status, "attach status");

      const activity = await request<ActivityLike>(
        `${baseUrl}/workspaces/${workspaceA}/activity`
      );
      report.assertToBe(200, activity.status, "activity status");
      const active = activity.body.activeSessions ?? [];
      report.assertToBe(1, active.length, "one active session");
      report.assertToBe(sessionA, active[0]?.sessionId, "active session id");
      report.assertToBe("running", active[0]?.state, "live turn reports running");
      report.assertToEqual(
        ["turn"],
        (active[0]?.activity ?? []).map((entry) => entry.kind),
        "built-in turn family reported"
      );

      const listed = await request<WorkspaceViewLike[]>(`${baseUrl}/workspaces`);
      const entry = listed.body.find((item) => item.workspaceId === workspaceA);
      report.assertToBe(
        sessionA,
        entry?.activity?.activeSessions?.[0]?.sessionId,
        "list carries the active session"
      );

      (release as () => void)();
      await submitReport(reporter, report, {
        status: 200,
        data: { activity: activity.body },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 4 - archive is refused 409 while active, then stopActivity archives and aborts the turn",
    async () => {
      const report = newReport();
      const sessions = sessionsService();
      const controller = new AbortController();
      const release = sessions.beginTurn(sessionA, controller);

      const refused = await postJson<ArchiveValueLike>(
        `${baseUrl}/workspaces/sessions/${sessionA}/archive`,
        {}
      );
      report.assertToBe(409, refused.status, "active archive is 409");
      const refusedBody = refused.body as unknown as {
        reason?: string;
        activity?: Array<{ kind: string }>;
      };
      report.assertToBe("WORKSPACE_SESSION_ACTIVE", refusedBody.reason, "refusal reason is reported");
      report.assertToEqual(
        ["turn"],
        (refusedBody.activity ?? []).map((entry) => entry.kind),
        "refusal names the running activity family"
      );
      const afterRefusal = await request<ActivityLike>(
        `${baseUrl}/workspaces/${workspaceA}/activity`
      );
      report.assertToBe(
        false,
        (afterRefusal.body.archivedSessionIds ?? []).includes(sessionA),
        "refused archive persisted nothing"
      );
      report.assertToBe(
        sessionA,
        afterRefusal.body.activeSessions?.[0]?.sessionId,
        "session stays active after refusal"
      );

      const stopped = await postJson<ArchiveValueLike>(
        `${baseUrl}/workspaces/sessions/${sessionA}/archive`,
        { stopActivity: true }
      );
      report.assertToBe(201, stopped.status, "stopActivity archive status");
      report.assertToContain(
        stopped.body.archivedSessionIds,
        sessionA,
        "stopActivity archives the session"
      );
      report.assertToBe(true, controller.signal.aborted, "running turn aborted");
      report.assertToBe(
        false,
        sessions.isTurnRunning(sessionA),
        "session log cleared the running turn"
      );

      const archived = await request<ActivityLike>(
        `${baseUrl}/workspaces/${workspaceA}/activity`
      );
      report.assertToContain(
        archived.body.archivedSessionIds ?? [],
        sessionA,
        "activity reports the archive"
      );
      report.assertToBe(
        0,
        archived.body.activeSessions?.length,
        "archived session leaves the active list"
      );

      const workspace = await request<WorkspaceViewLike>(
        `${baseUrl}/workspaces/${workspaceA}`
      );
      report.assertToContain(
        workspace.body.activity?.archivedSessionIds ?? [],
        sessionA,
        "GET /workspaces/:id reflects the archive"
      );

      (release as () => void)();
      await submitReport(reporter, report, {
        status: 200,
        data: { stopped: stopped.body, archived: archived.body },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 5 - archive-all refuses atomically with 409, then archives every unarchived session; unknown is 404",
    async () => {
      const report = newReport();
      const sessions = sessionsService();
      const created = await postJson<{ workspace: WorkspaceViewLike }>(
        `${baseUrl}/workspaces`,
        { path: secondRoot, title: "ArchiveAll" }
      );
      report.assertToBe(201, created.status, "second workspace created");
      workspaceB = created.body.workspace.workspaceId;

      const idleSession = (await sessions.createSession({ title: "idle-http" }))
        .sessionId;
      const busySession = (await sessions.createSession({ title: "busy-http" }))
        .sessionId;
      const controller = new AbortController();
      const release = sessions.beginTurn(busySession, controller);

      for (const sessionId of [idleSession, busySession]) {
        const attached = await postJson(
          `${baseUrl}/workspaces/${workspaceB}/sessions`,
          { sessionId }
        );
        report.assertToBe(201, attached.status, `attach ${sessionId}`);
      }

      const refused = await postJson<ArchiveAllValueLike>(
        `${baseUrl}/workspaces/${workspaceB}/sessions/archive`,
        {}
      );
      report.assertToBe(409, refused.status, "active candidate refuses archive-all");
      const afterRefusal = await request<ActivityLike>(
        `${baseUrl}/workspaces/${workspaceB}/activity`
      );
      report.assertToBe(
        false,
        (afterRefusal.body.archivedSessionIds ?? []).includes(idleSession),
        "no partial archive of the idle session"
      );
      report.assertToBe(
        false,
        (afterRefusal.body.archivedSessionIds ?? []).includes(busySession),
        "no partial archive of the busy session"
      );

      (release as () => void)();
      const archived = await postJson<ArchiveAllValueLike>(
        `${baseUrl}/workspaces/${workspaceB}/sessions/archive`,
        {}
      );
      report.assertToBe(201, archived.status, "archive-all status");
      report.assertToBe(workspaceB, archived.body.workspaceId, "archive-all workspace id");
      report.assertToContain(archived.body.archived, idleSession, "idle session archived");
      report.assertToContain(archived.body.archived, busySession, "busy session archived");

      const afterArchive = await request<ActivityLike>(
        `${baseUrl}/workspaces/${workspaceB}/activity`
      );
      report.assertToContain(
        afterArchive.body.archivedSessionIds ?? [],
        idleSession,
        "activity reports idle archive"
      );
      report.assertToContain(
        afterArchive.body.archivedSessionIds ?? [],
        busySession,
        "activity reports busy archive"
      );
      report.assertToBe(
        0,
        afterArchive.body.activeSessions?.length,
        "nothing active after archive-all"
      );

      const unknown = await postJson(
        `${baseUrl}/workspaces/workspace-unknown/sessions/archive`,
        {}
      );
      report.assertToBe(404, unknown.status, "unknown archive-all is 404");

      await submitReport(reporter, report, {
        status: 200,
        data: { archived: archived.body, afterArchive: afterArchive.body },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 6 - POST /workspaces/:id/index runs a bounded pass and reports the settled status",
    async () => {
      const report = newReport();
      const indexed = await postJson<IndexStatusLike>(
        `${baseUrl}/workspaces/${workspaceB}/index`,
        {}
      );
      report.assertToBe(201, indexed.status, "index pass status");
      report.assertToBeGreaterThanOrEqual(
        2,
        indexed.body.indexed,
        "both workspace sessions resolved"
      );
      report.assertToBe(
        "number",
        typeof indexed.body.indexConcurrency,
        "status carries concurrency"
      );
      report.assertToBe(
        "number",
        typeof indexed.body.indexLimit,
        "status carries limit"
      );
      report.assertToBe(
        "number",
        typeof indexed.body.pending,
        "status carries pending"
      );
      report.assertToBe(
        "boolean",
        typeof indexed.body.complete,
        "status carries complete"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: { indexed: indexed.body },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 7 - archiving a root refuses pre-steps of delegated children at depth 1 and 2",
    async () => {
      const report = newReport();
      const sessions = sessionsService();
      const root = await sessions.createSession({
        title: "archived-root-http",
        model: "mock-model",
      });

      const archived = await postJson<ArchiveValueLike>(
        `${baseUrl}/workspaces/sessions/${root.sessionId}/archive`,
        {}
      );
      report.assertToBe(201, archived.status, "root archive status");
      report.assertToContain(
        archived.body.archivedSessionIds,
        root.sessionId,
        "root archived in registry"
      );

      const child = await sessions.createSession({
        parentSessionId: root.sessionId,
        origin: "workflow",
        title: "Archived root child",
        model: "mock-model",
      });
      const grandchild = await sessions.createSession({
        parentSessionId: child.sessionId,
        origin: "workflow",
        title: "Archived root grandchild",
        model: "mock-model",
      });

      const bus = Service.get<EventBus>("harness-event-bus");
      const childStep = await bus.dispatch<Record<string, unknown>>(
        "agent/pre-step",
        { sessionId: child.sessionId, marker: "child-http" }
      );
      report.assertToEqual(
        { kind: "reject" },
        childStep,
        "depth 1 child step refused"
      );
      const grandchildStep = await bus.dispatch<Record<string, unknown>>(
        "agent/pre-step",
        { sessionId: grandchild.sessionId, marker: "grandchild-http" }
      );
      report.assertToEqual(
        { kind: "reject" },
        grandchildStep,
        "depth 2 grandchild step refused"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: { archived: archived.body, childStep, grandchildStep },
      });
    }
  );
});
