import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { Adapter } from "@decaf-ts/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { EventBus } from "../../../../src/backend/core/events/EventBus";
import { registerSessionArchiveAdmission } from "../../../../src/backend/core/session/archiveAdmission";
import { SessionLogService } from "../../../../src/backend/core/session/SessionLogService";
import { registerScheduleArchiveAdmission } from "../../../../src/backend/core/schedule/archiveAdmission";
import { registerSubagentArchiveAdmission } from "../../../../src/backend/core/subagent/archiveAdmission";
import { WorkspaceRegistry } from "../../../../src/backend/core/workspace";
import { removeDir, tempDir } from "../tools/support";

describe("workspace activity provider cost", () => {
  let sessions: SessionLogService;
  let bus: EventBus;
  let registry: WorkspaceRegistry;
  let sessionAlias: string;
  let registryAlias: string;
  const dirs: string[] = [];

  beforeEach(async () => {
    sessionAlias = `harness-activity-cost-sessions-${randomUUID()}`;
    registryAlias = `harness-activity-cost-registry-${randomUUID()}`;
    sessions = new SessionLogService();
    await sessions.initialize({ adapter: "ram", alias: sessionAlias });
    bus = new EventBus();
    bus.clear();
    registry = new WorkspaceRegistry();
    await registry.initialize(
      { bus, sessions },
      { adapter: "ram", alias: registryAlias, watch: false, indexLimit: 1 }
    );
    registerSessionArchiveAdmission(bus, sessions);
  });

  afterEach(async () => {
    await registry.dispose();
    bus.clear();
    Adapter.unregister(sessionAlias);
    Adapter.unregister(registryAlias);
    while (dirs.length) await removeDir(dirs.pop()!);
  });

  it("reads running session headers once for a workspace activity pass", async () => {
    const directory = await tempDir("harness-activity-cost-");
    dirs.push(directory);
    const workspaceId = (await registry.create({ path: directory, title: "Cost" }))
      .workspace.workspaceId;
    const controllers: AbortController[] = [];
    const releases: Array<() => void> = [];
    for (let index = 0; index < 20; index += 1) {
      const session = await sessions.createSession({
        title: `Session ${index}`,
        model: "mock-model",
      });
      await registry.attachSession(workspaceId, session.sessionId);
      const controller = new AbortController();
      controllers.push(controller);
      releases.push(
        sessions.beginTurn(session.sessionId, controller, `running-${index}`)
      );
    }
    try {
      for (let attempt = 0; attempt < 100; attempt += 1) {
        const view = await registry.activity(workspaceId);
        const index = view?.index;
        if (
          !index ||
          ((index.pending ?? 0) === 0 && (index.inFlight ?? 0) === 0)
        ) {
          break;
        }
        await new Promise((resolve) => setTimeout(resolve, 20));
      }
      let getSessionCalls = 0;
      let listSessionsCalls = 0;
      const originalGet = sessions.getSession.bind(sessions);
      const originalList = sessions.listSessions.bind(sessions);
      sessions.getSession = (async (sessionId: string, ...args: unknown[]) => {
        getSessionCalls += 1;
        return originalGet(sessionId, ...(args as never[]));
      }) as typeof sessions.getSession;
      sessions.listSessions = (async (...args: unknown[]) => {
        listSessionsCalls += 1;
        return originalList(...(args as never[]));
      }) as typeof sessions.listSessions;
      try {
        const view = await registry.activity(workspaceId);
        expect(view?.activeSessions).toHaveLength(20);
        expect(getSessionCalls).toBeLessThanOrEqual(30);
        expect(listSessionsCalls).toBe(0);
      } finally {
        sessions.getSession = originalGet;
        sessions.listSessions = originalList;
      }
    } finally {
      for (const release of releases) release();
      controllers.forEach((controller) => controller.abort());
    }
  });

  it("builds shared schedule and subagent indexes once for a workspace activity pass", async () => {
    const directory = await tempDir("harness-activity-providers-");
    dirs.push(directory);
    const workspaceId = (await registry.create({ path: directory, title: "Providers" }))
      .workspace.workspaceId;
    for (let index = 0; index < 5; index += 1) {
      const session = await sessions.createSession({
        title: `Session ${index}`,
        model: "mock-model",
      });
      await registry.attachSession(workspaceId, session.sessionId);
    }
    const scheduleList = vi.fn(async () => []);
    const activeDescendantMap = vi.fn(
      () => new Map<string, { id: string; label: string }[]>()
    );
    const disposeSchedule = registerScheduleArchiveAdmission(bus, {
      list: scheduleList as never,
      delete: vi.fn(async () => undefined) as never,
    });
    const disposeSubagent = registerSubagentArchiveAdmission(bus, {
      activeDescendants: vi.fn(() => []),
      activeDescendantMap,
      cancel: vi.fn(async () => true),
    });
    try {
      await registry.activity(workspaceId);
      expect(scheduleList).toHaveBeenCalledTimes(1);
      expect(activeDescendantMap).toHaveBeenCalledTimes(1);
    } finally {
      disposeSubagent();
      disposeSchedule();
    }
  });
});
