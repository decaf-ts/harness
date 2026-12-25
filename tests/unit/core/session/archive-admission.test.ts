import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { Adapter } from "@decaf-ts/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { EventBus } from "../../../../src/backend/core/events/EventBus";
import { registerSessionArchiveAdmission } from "../../../../src/backend/core/session/archiveAdmission";
import { SessionLogService } from "../../../../src/backend/core/session/SessionLogService";
import {
  WORKSPACE_SESSION_ACTIVITY_CHANNEL,
  WORKSPACE_SESSION_STOP_CHANNEL,
} from "../../../../src/backend/core/workspace";

describe("running delegated descendants in session archive admission", () => {
  let sessions: SessionLogService;
  let bus: EventBus;
  let alias: string;

  beforeEach(async () => {
    alias = `harness-session-archive-${randomUUID()}`;
    sessions = new SessionLogService();
    await sessions.initialize({ adapter: "ram", alias });
    bus = new EventBus();
    bus.clear();
  });

  afterEach(() => {
    bus.clear();
    Adapter.unregister(alias);
  });

  it("names every running descendant from the session headers and stops them", async () => {
    const parent = await sessions.createSession({
      title: "Parent",
      model: "mock-model",
    });
    const child = await sessions.createSession({
      sessionId: `workflow-child-${randomUUID()}`,
      parentSessionId: parent.sessionId,
      origin: "workflow",
      title: "Workflow child",
      model: "mock-model",
    });
    const grandchild = await sessions.createSession({
      sessionId: `workflow-child-${randomUUID()}`,
      parentSessionId: child.sessionId,
      origin: "workflow",
      title: "Workflow grandchild",
      model: "mock-model",
    });
    const fork = await sessions.createSession({
      sessionId: `fork-${randomUUID()}`,
      parentSessionId: parent.sessionId,
      origin: "fork",
      title: "Fork",
      model: "mock-model",
    });
    const childController = new AbortController();
    const grandchildController = new AbortController();
    const forkController = new AbortController();
    const releaseChild = sessions.beginTurn(child.sessionId, childController);
    const releaseGrandchild = sessions.beginTurn(grandchild.sessionId, grandchildController);
    const releaseFork = sessions.beginTurn(fork.sessionId, forkController);
    const dispose = registerSessionArchiveAdmission(bus, sessions);
    try {
      const activity = await bus.dispatch<{
        activity: Array<{ kind: string; items?: Array<{ id: string; label?: string }> }>;
      }>(WORKSPACE_SESSION_ACTIVITY_CHANNEL, {
        sessionId: parent.sessionId,
        activity: [],
      });
      const reported = activity.activity[0];
      expect(reported?.kind).toBe("subagent");
      expect(reported?.items).toEqual([
        { id: child.sessionId, label: "Workflow child" },
        { id: grandchild.sessionId, label: "Workflow grandchild" },
      ]);

      await bus.dispatch(WORKSPACE_SESSION_STOP_CHANNEL, {
        sessionId: parent.sessionId,
      });
      expect(childController.signal.aborted).toBe(true);
      expect(grandchildController.signal.aborted).toBe(true);
      expect(forkController.signal.aborted).toBe(false);
      expect(sessions.isTurnRunning(child.sessionId)).toBe(false);
      expect(sessions.isTurnRunning(grandchild.sessionId)).toBe(false);
      expect(sessions.isTurnRunning(fork.sessionId)).toBe(true);
    } finally {
      releaseChild();
      releaseGrandchild();
      releaseFork();
      dispose();
    }
  });

  it("keeps stopping the other descendants when one cancel fails and logs it", async () => {
    const localBus = new EventBus();
    localBus.clear();
    const rows = [
      {
        sessionId: "child-1",
        parentSessionId: "parent",
        origin: "workflow",
        title: "First",
      },
      {
        sessionId: "child-2",
        parentSessionId: "child-1",
        origin: "workflow",
        title: "Second",
      },
    ];
    const fake = {
      listSessions: vi.fn(async () => rows),
      isTurnRunning: vi.fn(() => true),
      cancelRunningTurns: vi.fn((id: string) => {
        if (id === "child-1") throw new Error("cancel refused");
        return 1;
      }),
    };
    const dispose = registerSessionArchiveAdmission(localBus, fake);
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    try {
      await localBus.dispatch(WORKSPACE_SESSION_STOP_CHANNEL, {
        sessionId: "parent",
      });
      expect(fake.cancelRunningTurns).toHaveBeenCalledWith("child-1", "session archived");
      expect(fake.cancelRunningTurns).toHaveBeenCalledWith("child-2", "session archived");
      expect(
        warn.mock.calls.some((args) => args.map(String).join(" ").includes('"child-1"'))
      ).toBe(true);
    } finally {
      warn.mockRestore();
      dispose();
      localBus.clear();
    }
  });
});
