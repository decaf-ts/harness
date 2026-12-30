/**
 * @module harness/tests/integration/server/rewind-plugin.test
 * @summary SAA-4384 (DECAF-895 P1-2): integration coverage for the
 * `@decaf-ts/harness-rewind` plugin. Proves the boot-disabled state (no route,
 * no service), idle rewind + source archive/readability, rewind while a turn
 * runs, idempotent retry, and live disable/re-enable of the dynamic route.
 *
 * Boots the real harness from `lib/esm` so the ESM plugin package shares one
 * `@decaf-ts/core` and Nest instance with the server.
 */

import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { itReportsOnFailure } from "@decaf-ts/for-testing";
import {
  installReporter,
  newReport,
  removeDir,
  submitReport,
} from "../../unit/core/tools/support";
import { postJson, serverUrl } from "./server-support";
import { bootHarnessFromLib, libService } from "./terminal-server-support";
import { afterAll, beforeAll, describe, vi } from "vitest";

const REWIND_PLUGIN = "@decaf-ts/harness-rewind";
const REWIND_PLUGIN_SERVICE_KEY = "harness-rewind";
const END_SEED_EVENT = "session/end-seed";
const REWIND_EVENT = "session/rewind";

const workspaceRoot = mkdtempSync(join(tmpdir(), "harness-rewind-ws-"));
const harnessHome = mkdtempSync(join(tmpdir(), "harness-rewind-home-"));

process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;
process.env.HARNESS__HOME = harnessHome;
delete process.env.HARNESS__AUTH__TOKEN;
for (const key of Object.keys(process.env)) {
  if (/^PLUGINS__(ENABLED|DISABLED)(__|$)/.test(key)) delete process.env[key];
}

vi.setConfig({ testTimeout: 90_000, hookTimeout: 90_000 });

interface LibSessionEvent {
  id: string;
  sessionId: string;
  seq: number;
  type: string;
  payload: Record<string, any>;
  ts: number;
}

interface LibSession {
  sessionId: string;
  title: string;
  model: string;
  status: string;
  parentSessionId?: string;
  origin?: string;
  inheritedEventCount?: number;
  workspaceId?: string;
  projectId?: string;
}

interface LibSessionLog {
  createSession(input?: Record<string, any>): Promise<LibSession>;
  append(
    sessionId: string,
    type: string,
    payload?: Record<string, any>
  ): Promise<LibSessionEvent>;
  history(sessionId: string): Promise<LibSessionEvent[]>;
  getSession(sessionId: string): Promise<LibSession>;
  listSessions(): Promise<LibSession[]>;
  beginTurn(sessionId: string, controller: AbortController): () => void;
  isTurnRunning(sessionId: string): boolean;
  cancelRunningTurns(sessionId: string, reason?: unknown): number;
}

interface LibWorkspaceRegistry {
  create(request: { path: string }): Promise<{ workspace: { workspaceId: string } }>;
  attachSession(workspaceId: string, sessionId: string): Promise<unknown>;
  archiveAllSessions(
    workspaceId: string
  ): Promise<{ archivedSessionIds: string[] } | undefined>;
  baseline(): Promise<{ archivedSessionIds: string[] }>;
}

interface RewindBody {
  newSessionId: string;
  sourceArchived: boolean;
}

function sessionsOf(server: unknown): LibSessionLog {
  return (server as { sessions: LibSessionLog }).sessions;
}

async function seedConversation(
  sessions: LibSessionLog,
  scope: { workspaceId?: string; projectId?: string } = {}
): Promise<{ sourceSessionId: string; retractedId: string }> {
  const session = await sessions.createSession({
    title: "Rewind source",
    model: "mock",
    ...scope,
  });
  const sourceSessionId = session.sessionId;
  const append = (type: string, payload: Record<string, any> = {}) =>
    sessions.append(sourceSessionId, type, payload);
  await append("turn/start", { turnId: "turn-1" });
  await append("step/start", { turnId: "turn-1", step: 1 });
  await append("user/message", { id: "u-1", role: "user", content: "first" });
  await append("assistant/message", {
    id: "a-1",
    role: "assistant",
    content: "reply",
  });
  await append("turn/end", { turnId: "turn-1", status: "completed" });
  await append("turn/start", { turnId: "turn-2" });
  await append("user/message", {
    id: "u-2",
    role: "user",
    content: "retract me",
  });
  return { sourceSessionId, retractedId: "u-2" };
}

function rewind(baseUrl: string, sessionId: string, messageId: string) {
  return postJson<RewindBody>(
    `${baseUrl}/sessions/${encodeURIComponent(sessionId)}/rewind`,
    { retractedUserMessageId: messageId }
  );
}

function toggle(baseUrl: string, action: "enable" | "disable") {
  return postJson<{ enabled?: boolean }>(
    `${baseUrl}/plugins/${encodeURIComponent(REWIND_PLUGIN)}/${action}`
  );
}

// both describes use these folders
afterAll(async () => {
  await removeDir(workspaceRoot);
  await removeDir(harnessHome);
});

describe("harness server integration: rewind plugin disabled at boot", () => {
  const reporter = installReporter("integration-server-rewind-disabled");
  let server: Awaited<ReturnType<typeof bootHarnessFromLib>>;
  let baseUrl = "";

  beforeAll(async () => {
    server = await bootHarnessFromLib({
      persistence: { adapter: "ram", alias: `saa-4384-rewind-off-${randomUUID()}` },
      port: 0,
      host: "127.0.0.1",
      patchPath: false,
      pluginRoots: [join(process.cwd(), "node_modules")],
      enabledPlugins: [],
    });
    baseUrl = serverUrl(server);
  });

  afterAll(async () => {
    await server?.close();
  });

  void itReportsOnFailure(
    "STEP 1 - boot-disabled plugin registers no rewind route and no harness-rewind service",
    async () => {
      const report = newReport();

      const blocked = await rewind(baseUrl, "any-session", "u-1");
      report.assertToBe(404, blocked.status, "no rewind route while disabled");

      const status = (await server.loader.status()).find(
        (entry) => entry.name === REWIND_PLUGIN
      );
      report.assertToBeDefined(status, "rewind plugin is discovered");
      report.assertToBe(false, status?.enabled, "rewind plugin is disabled");
      report.assertToBe(undefined, status?.error, "discovery has no error");

      let registered = true;
      try {
        await libService(REWIND_PLUGIN_SERVICE_KEY);
      } catch {
        registered = false;
      }
      report.assertToBe(
        false,
        registered,
        "harness-rewind service is unregistered while the module is not loaded"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: { blockedStatus: blocked.status, pluginStatus: status },
      });
    }
  );
});

describe("harness server integration: rewind plugin enabled", () => {
  const reporter = installReporter("integration-server-rewind-enabled");
  let server: Awaited<ReturnType<typeof bootHarnessFromLib>>;
  let baseUrl = "";

  beforeAll(async () => {
    server = await bootHarnessFromLib({
      persistence: { adapter: "ram", alias: `saa-4384-rewind-on-${randomUUID()}` },
      port: 0,
      host: "127.0.0.1",
      patchPath: false,
      pluginRoots: [join(process.cwd(), "node_modules")],
      enabledPlugins: [REWIND_PLUGIN],
    });
    baseUrl = serverUrl(server);
  });

  afterAll(async () => {
    await server?.close();
  });

  void itReportsOnFailure(
    "STEP 2 - idle rewind returns the prefix child, archives the source, and keeps the source readable",
    async () => {
      const report = newReport();
      const sessions = sessionsOf(server);
      const { sourceSessionId, retractedId } = await seedConversation(sessions);
      const sourceBefore = await sessions.history(sourceSessionId);

      const response = await rewind(baseUrl, sourceSessionId, retractedId);
      report.assertToBe(200, response.status, "rewind status");
      report.assertToBeDefined(response.body?.newSessionId, "new session id");
      report.assertToBe(true, response.body?.sourceArchived, "source archived flag");

      const childId = response.body.newSessionId;
      const child = await sessions.getSession(childId);
      report.assertToBe(sourceSessionId, child.parentSessionId, "child parent");
      report.assertToBe("rewind", child.origin, "child origin");
      report.assertToBe(5, child.inheritedEventCount, "child inherited count");

      const childEvents = await sessions.history(childId);
      report.assertToBe(6, childEvents.length, "prefix plus end seed");
      report.assertToEqual(
        sourceBefore.slice(0, 5).map((event) => event.type),
        childEvents.slice(0, 5).map((event) => event.type),
        "child prefix mirrors source before the retracted Turn"
      );
      report.assertToBe(END_SEED_EVENT, childEvents[5].type, "child seed boundary");
      report.assertToBe(5, childEvents[5].seq, "seed seq equals prefix length");
      report.assertToBe(
        undefined,
        childEvents.find((event) => event.payload?.id === retractedId),
        "retracted message is excluded from the child"
      );

      const sourceAfter = await sessions.history(sourceSessionId);
      report.assertToBe(sourceBefore.length + 1, sourceAfter.length, "source gains one rewind record");
      report.assertToBe(
        retractedId,
        sourceAfter.find((event) => event.payload?.id === retractedId)?.payload?.id,
        "retracted message stays readable on the source"
      );
      const recorded = sourceAfter.find((event) => event.type === REWIND_EVENT);
      report.assertToBeDefined(recorded, "source records the rewind");
      report.assertToBe(childId, recorded?.payload?.newSessionId, "record names the child");
      report.assertToBe(
        retractedId,
        recorded?.payload?.retractedUserMessageId,
        "record names the retracted message"
      );

      const sourceSession = await sessions.getSession(sourceSessionId);
      report.assertToBe("archived", sourceSession.status, "source session archived");

      const registry = await libService<LibWorkspaceRegistry>(
        "harness-workspace-registry"
      );
      const baseline = await registry.baseline();
      report.assertToContain(
        baseline.archivedSessionIds,
        sourceSessionId,
        "workspace baseline archives the source"
      );

      await submitReport(reporter, report, { status: 200, data: { response: response.body } });
    }
  );

  void itReportsOnFailure(
    "STEP 2b - a scoped source rewinds into a child with the same workspace or project",
    async () => {
      const report = newReport();
      const sessions = sessionsOf(server);
      for (const scope of [{ workspaceId: "ws-1" }, { projectId: "project-1" }]) {
        const { sourceSessionId, retractedId } = await seedConversation(
          sessions,
          scope
        );
        const response = await rewind(baseUrl, sourceSessionId, retractedId);
        report.assertToBe(200, response.status, "rewind status");
        const child = await sessions.getSession(response.body.newSessionId);
        report.assertToBe("rewind", child.origin, "child origin");
        report.assertToBe(sourceSessionId, child.parentSessionId, "child parent");
        report.assertToBe(
          (scope as { workspaceId?: string }).workspaceId,
          child.workspaceId,
          "child workspace"
        );
        report.assertToBe(
          (scope as { projectId?: string }).projectId,
          child.projectId,
          "child project"
        );
        const source = await sessions.getSession(sourceSessionId);
        report.assertToBe("archived", source.status, "source archived");
        report.assertToBe(
          child.workspaceId,
          source.workspaceId,
          "archived source keeps its workspace"
        );
      }
      await submitReport(reporter, report, { status: 200, data: {} });
    }
  );

  void itReportsOnFailure(
    "STEP 2c - archiving all sessions of a workspace includes the rewind child",
    async () => {
      const report = newReport();
      const sessions = sessionsOf(server);
      const registry = await libService<LibWorkspaceRegistry>(
        "harness-workspace-registry"
      );
      const { workspace } = await registry.create({ path: workspaceRoot });
      const { sourceSessionId, retractedId } = await seedConversation(sessions, {
        workspaceId: workspace.workspaceId,
      });
      await registry.attachSession(workspace.workspaceId, sourceSessionId);

      const response = await rewind(baseUrl, sourceSessionId, retractedId);
      report.assertToBe(200, response.status, "rewind status");
      const archived = await registry.archiveAllSessions(workspace.workspaceId);
      report.assertToContain(
        archived?.archivedSessionIds ?? [],
        response.body.newSessionId,
        "rewind child is archived with its workspace"
      );
      await submitReport(reporter, report, { status: 200, data: {} });
    }
  );

  void itReportsOnFailure(
    "STEP 3 - rewinding while a turn runs aborts the source turn and excludes the in-progress Turn",
    async () => {
      const report = newReport();
      const sessions = sessionsOf(server);
      const { sourceSessionId, retractedId } = await seedConversation(sessions);

      const controller = new AbortController();
      const release = sessions.beginTurn(sourceSessionId, controller);
      report.assertToBe(true, sessions.isTurnRunning(sourceSessionId), "turn registered");

      const response = await rewind(baseUrl, sourceSessionId, retractedId);
      report.assertToBe(200, response.status, "rewind still returns a child");
      report.assertToBe(true, controller.signal.aborted, "source turn was aborted");
      report.assertToBe(
        false,
        sessions.isTurnRunning(sourceSessionId),
        "no running turn remains registered"
      );

      const childEvents = await sessions.history(response.body.newSessionId);
      report.assertToBe(6, childEvents.length, "child is the completed prefix plus seed");
      report.assertToBe(END_SEED_EVENT, childEvents[5].type, "seed closes the child");
      report.assertToBe(
        undefined,
        childEvents.find(
          (event) =>
            event.payload?.turnId === "turn-2" ||
            event.payload?.id === retractedId
        ),
        "the in-progress Turn 2 is excluded"
      );

      const sourceSession = await sessions.getSession(sourceSessionId);
      report.assertToBe("archived", sourceSession.status, "source archived");

      release();
      report.assertToBe(
        0,
        sessions.cancelRunningTurns(sourceSessionId, "retry"),
        "cancel after abort is idempotent"
      );

      await submitReport(reporter, report, { status: 200, data: { response: response.body } });
    }
  );

  void itReportsOnFailure(
    "STEP 4 - a repeated rewind is idempotent: same child id and exactly one child",
    async () => {
      const report = newReport();
      const sessions = sessionsOf(server);
      const { sourceSessionId, retractedId } = await seedConversation(sessions);

      const first = await rewind(baseUrl, sourceSessionId, retractedId);
      const second = await rewind(baseUrl, sourceSessionId, retractedId);
      report.assertToBe(200, first.status, "first rewind status");
      report.assertToBe(200, second.status, "second rewind status");
      report.assertToBe(
        first.body.newSessionId,
        second.body.newSessionId,
        "retry returns the same child id"
      );
      report.assertToBe(true, second.body.sourceArchived, "retry still reports archived");

      const children = (await sessions.listSessions()).filter(
        (session) => session.parentSessionId === sourceSessionId
      );
      report.assertToBe(1, children.length, "exactly one child session exists");

      const childEvents = await sessions.history(first.body.newSessionId);
      report.assertToBe(6, childEvents.length, "retry does not duplicate events");
      const sourceAfter = await sessions.history(sourceSessionId);
      report.assertToBe(
        1,
        sourceAfter.filter((event) => event.type === REWIND_EVENT).length,
        "retry does not append a second rewind record"
      );

      await submitReport(reporter, report, { status: 200, data: { first: first.body } });
    }
  );

  void itReportsOnFailure(
    "STEP 5 - disabling unregisters the dynamic route, re-enabling restores it without a restart",
    async () => {
      const report = newReport();
      const sessions = sessionsOf(server);
      const enabledStatus = (await server.loader.status()).find(
        (entry) => entry.name === REWIND_PLUGIN
      );
      report.assertToBe(true, enabledStatus?.enabled, "plugin starts enabled");

      const first = await seedConversation(sessions);
      const live = await rewind(baseUrl, first.sourceSessionId, first.retractedId);
      report.assertToBe(200, live.status, "rewind route answers while enabled");

      const disabled = await toggle(baseUrl, "disable");
      report.assertToBe(201, disabled.status, "disable status");
      report.assertToBe(false, disabled.body.enabled, "plugin reports disabled");

      const blocked = await rewind(baseUrl, first.sourceSessionId, first.retractedId);
      report.assertToBe(404, blocked.status, "rewind route is gone after disable");

      const reEnabled = await toggle(baseUrl, "enable");
      report.assertToBe(201, reEnabled.status, "enable status");
      report.assertToBe(true, reEnabled.body.enabled, "plugin reports enabled");

      const second = await seedConversation(sessions);
      const restored = await rewind(baseUrl, second.sourceSessionId, second.retractedId);
      report.assertToBe(200, restored.status, "rewind route is restored after re-enable");
      report.assertToBeDefined(restored.body.newSessionId, "restored child id");

      await submitReport(reporter, report, {
        status: 200,
        data: { disabled: disabled.body, restored: restored.body },
      });
    }
  );
});
