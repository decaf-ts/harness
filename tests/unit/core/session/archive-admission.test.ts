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

  it("finds running descendants from running turns without listing sessions", async () => {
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
    const controller = new AbortController();
    const release = sessions.beginTurn(child.sessionId, controller);
    const listSpy = vi.spyOn(sessions, "listSessions");
    const dispose = registerSessionArchiveAdmission(bus, sessions);
    try {
      const activity = await bus.dispatch<{
        activity: Array<{ kind: string; items?: Array<{ id: string; label?: string }> }>;
      }>(WORKSPACE_SESSION_ACTIVITY_CHANNEL, {
        sessionId: parent.sessionId,
        activity: [],
      });
      expect(activity.activity).toEqual([
        {
          kind: "subagent",
          items: [{ id: child.sessionId, label: "Workflow child" }],
        },
      ]);
      await bus.dispatch(WORKSPACE_SESSION_STOP_CHANNEL, {
        sessionId: parent.sessionId,
      });
      expect(controller.signal.aborted).toBe(true);
      expect(listSpy).not.toHaveBeenCalled();
    } finally {
      release();
      dispose();
    }
  });

  it("does not report a delegated child whose turn has ended", async () => {
    const parent = await sessions.createSession({
      title: "Parent with a finished child",
      model: "mock-model",
    });
    const child = await sessions.createSession({
      sessionId: `workflow-child-${randomUUID()}`,
      parentSessionId: parent.sessionId,
      origin: "workflow",
      title: "Finished child",
      model: "mock-model",
    });
    const controller = new AbortController();
    const release = sessions.beginTurn(child.sessionId, controller);
    sessions.cancelRunningTurns(child.sessionId, "finished");
    release();
    expect(sessions.isTurnRunning(child.sessionId)).toBe(false);
    const dispose = registerSessionArchiveAdmission(bus, sessions);
    try {
      const activity = await bus.dispatch<{
        activity: Array<{ kind: string; items?: Array<{ id: string; label?: string }> }>;
      }>(WORKSPACE_SESSION_ACTIVITY_CHANNEL, {
        sessionId: parent.sessionId,
        activity: [],
      });
      expect(activity.activity).toEqual([]);
      await bus.dispatch(WORKSPACE_SESSION_STOP_CHANNEL, {
        sessionId: parent.sessionId,
      });
      expect(sessions.isTurnRunning(child.sessionId)).toBe(false);
    } finally {
      dispose();
    }
  });

  it("terminates on a cycle and a missing parent without reporting or stopping them", async () => {
    const parent = await sessions.createSession({
      title: "Parent of unrelated trees",
      model: "mock-model",
    });
    const cycleAId = `cycle-a-${randomUUID()}`;
    const cycleBId = `cycle-b-${randomUUID()}`;
    const cycleA = await sessions.createSession({
      sessionId: cycleAId,
      parentSessionId: cycleBId,
      origin: "workflow",
      title: "Cycle A",
      model: "mock-model",
    });
    const cycleB = await sessions.createSession({
      sessionId: cycleBId,
      parentSessionId: cycleAId,
      origin: "workflow",
      title: "Cycle B",
      model: "mock-model",
    });
    const orphan = await sessions.createSession({
      sessionId: `orphan-${randomUUID()}`,
      parentSessionId: `ghost-${randomUUID()}`,
      origin: "workflow",
      title: "Orphan",
      model: "mock-model",
    });
    const orphanGrandchild = await sessions.createSession({
      sessionId: `orphan-child-${randomUUID()}`,
      parentSessionId: orphan.sessionId,
      origin: "workflow",
      title: "Orphan grandchild",
      model: "mock-model",
    });
    const controllers = [
      new AbortController(),
      new AbortController(),
      new AbortController(),
      new AbortController(),
    ];
    const releases = [
      sessions.beginTurn(cycleA.sessionId, controllers[0]),
      sessions.beginTurn(cycleB.sessionId, controllers[1]),
      sessions.beginTurn(orphan.sessionId, controllers[2]),
      sessions.beginTurn(orphanGrandchild.sessionId, controllers[3]),
    ];
    const originalGet = sessions.getSession.bind(sessions);
    let reads = 0;
    sessions.getSession = (async (sessionId: string, ...args: unknown[]) => {
      reads += 1;
      if (reads > 100) throw new Error("cycle guard missing");
      return originalGet(sessionId, ...(args as never[]));
    }) as typeof sessions.getSession;
    const dispose = registerSessionArchiveAdmission(bus, sessions);
    try {
      const activity = await bus.dispatch<{
        activity: Array<{ kind: string; items?: Array<{ id: string; label?: string }> }>;
      }>(WORKSPACE_SESSION_ACTIVITY_CHANNEL, {
        sessionId: parent.sessionId,
        activity: [],
      });
      expect(activity.activity).toEqual([]);
      await bus.dispatch(WORKSPACE_SESSION_STOP_CHANNEL, {
        sessionId: parent.sessionId,
      });
      expect(controllers.every((controller) => !controller.signal.aborted)).toBe(true);
      expect(sessions.isTurnRunning(cycleA.sessionId)).toBe(true);
      expect(sessions.isTurnRunning(cycleB.sessionId)).toBe(true);
      expect(sessions.isTurnRunning(orphan.sessionId)).toBe(true);
      expect(sessions.isTurnRunning(orphanGrandchild.sessionId)).toBe(true);
    } finally {
      sessions.getSession = originalGet;
      for (const release of releases) release();
      dispose();
    }
  });

  it("does not report or stop a running descendant of another session", async () => {
    const parent = await sessions.createSession({
      title: "Target parent",
      model: "mock-model",
    });
    const otherParent = await sessions.createSession({
      title: "Other parent",
      model: "mock-model",
    });
    const otherChild = await sessions.createSession({
      sessionId: `workflow-child-${randomUUID()}`,
      parentSessionId: otherParent.sessionId,
      origin: "workflow",
      title: "Other child",
      model: "mock-model",
    });
    const controller = new AbortController();
    const release = sessions.beginTurn(otherChild.sessionId, controller);
    const dispose = registerSessionArchiveAdmission(bus, sessions);
    try {
      const activity = await bus.dispatch<{
        activity: Array<{ kind: string; items?: Array<{ id: string; label?: string }> }>;
      }>(WORKSPACE_SESSION_ACTIVITY_CHANNEL, {
        sessionId: parent.sessionId,
        activity: [],
      });
      expect(activity.activity).toEqual([]);
      await bus.dispatch(WORKSPACE_SESSION_STOP_CHANNEL, {
        sessionId: parent.sessionId,
      });
      expect(controller.signal.aborted).toBe(false);
      expect(sessions.isTurnRunning(otherChild.sessionId)).toBe(true);
    } finally {
      release();
      dispose();
    }
  });

  it("does not report or stop a delegation below a non-delegated parent", async () => {
    const parent = await sessions.createSession({
      title: "Root parent",
      model: "mock-model",
    });
    const fork = await sessions.createSession({
      sessionId: `fork-${randomUUID()}`,
      parentSessionId: parent.sessionId,
      origin: "fork",
      title: "Fork",
      model: "mock-model",
    });
    const childOfFork = await sessions.createSession({
      sessionId: `workflow-child-${randomUUID()}`,
      parentSessionId: fork.sessionId,
      origin: "workflow",
      title: "Child below a fork",
      model: "mock-model",
    });
    const controller = new AbortController();
    const release = sessions.beginTurn(childOfFork.sessionId, controller);
    const dispose = registerSessionArchiveAdmission(bus, sessions);
    try {
      const activity = await bus.dispatch<{
        activity: Array<{ kind: string; items?: Array<{ id: string; label?: string }> }>;
      }>(WORKSPACE_SESSION_ACTIVITY_CHANNEL, {
        sessionId: parent.sessionId,
        activity: [],
      });
      expect(activity.activity).toEqual([]);
      await bus.dispatch(WORKSPACE_SESSION_STOP_CHANNEL, {
        sessionId: parent.sessionId,
      });
      expect(controller.signal.aborted).toBe(false);
      expect(sessions.isTurnRunning(childOfFork.sessionId)).toBe(true);
    } finally {
      release();
      dispose();
    }
  });

  it("does not report or stop a running fork or a normal child", async () => {
    const parent = await sessions.createSession({
      title: "Parent with independent children",
      model: "mock-model",
    });
    const fork = await sessions.createSession({
      sessionId: `fork-${randomUUID()}`,
      parentSessionId: parent.sessionId,
      origin: "fork",
      title: "Fork",
      model: "mock-model",
    });
    const normal = await sessions.createSession({
      sessionId: `normal-child-${randomUUID()}`,
      parentSessionId: parent.sessionId,
      title: "Normal child",
      model: "mock-model",
    });
    const forkController = new AbortController();
    const normalController = new AbortController();
    const releaseFork = sessions.beginTurn(fork.sessionId, forkController);
    const releaseNormal = sessions.beginTurn(normal.sessionId, normalController);
    const dispose = registerSessionArchiveAdmission(bus, sessions);
    try {
      const activity = await bus.dispatch<{
        activity: Array<{ kind: string; items?: Array<{ id: string; label?: string }> }>;
      }>(WORKSPACE_SESSION_ACTIVITY_CHANNEL, {
        sessionId: parent.sessionId,
        activity: [],
      });
      expect(activity.activity).toEqual([]);
      await bus.dispatch(WORKSPACE_SESSION_STOP_CHANNEL, {
        sessionId: parent.sessionId,
      });
      expect(forkController.signal.aborted).toBe(false);
      expect(normalController.signal.aborted).toBe(false);
      expect(sessions.isTurnRunning(fork.sessionId)).toBe(true);
      expect(sessions.isTurnRunning(normal.sessionId)).toBe(true);
    } finally {
      releaseFork();
      releaseNormal();
      dispose();
    }
  });

  it("adds no empty subagent family when no descendant is running", async () => {
    const localBus = new EventBus();
    localBus.clear();
    const fake = {
      runningSessionIds: vi.fn(() => []),
      isTurnRunning: vi.fn(() => false),
      getSession: vi.fn(),
      cancelRunningTurns: vi.fn(() => 0),
    };
    const dispose = registerSessionArchiveAdmission(localBus, fake);
    try {
      const activity = await localBus.dispatch<{
        activity: Array<{ kind: string; items?: Array<{ id: string; label?: string }> }>;
      }>(WORKSPACE_SESSION_ACTIVITY_CHANNEL, {
        sessionId: "parent",
        activity: [{ kind: "turn" }],
      });
      expect(activity.activity).toEqual([{ kind: "turn" }]);
    } finally {
      dispose();
      localBus.clear();
    }
  });

  it("does not read or cancel sessions when stop has no session id", async () => {
    const localBus = new EventBus();
    localBus.clear();
    const fake = {
      runningSessionIds: vi.fn(() => []),
      isTurnRunning: vi.fn(() => false),
      getSession: vi.fn(),
      cancelRunningTurns: vi.fn(() => 0),
    };
    const dispose = registerSessionArchiveAdmission(localBus, fake);
    try {
      await localBus.dispatch(WORKSPACE_SESSION_STOP_CHANNEL, {});
      await localBus.dispatch(WORKSPACE_SESSION_STOP_CHANNEL, { sessionId: "" });
      expect(fake.runningSessionIds).not.toHaveBeenCalled();
      expect(fake.getSession).not.toHaveBeenCalled();
      expect(fake.cancelRunningTurns).not.toHaveBeenCalled();
    } finally {
      dispose();
      localBus.clear();
    }
  });

  it("does not report a child that ends while its header is read", async () => {
    const parent = await sessions.createSession({
      title: "Parent with ending child",
      model: "mock-model",
    });
    const child = await sessions.createSession({
      sessionId: `workflow-child-${randomUUID()}`,
      parentSessionId: parent.sessionId,
      origin: "workflow",
      title: "Ending child",
      model: "mock-model",
    });
    const controller = new AbortController();
    const release = sessions.beginTurn(child.sessionId, controller);
    let releaseRead!: () => void;
    const readGate = new Promise<void>((resolve) => (releaseRead = resolve));
    let markStarted!: () => void;
    const readStarted = new Promise<void>((resolve) => (markStarted = resolve));
    const originalGet = sessions.getSession.bind(sessions);
    let delayed = false;
    sessions.getSession = (async (sessionId: string, ...args: unknown[]) => {
      if (sessionId === child.sessionId && !delayed) {
        delayed = true;
        markStarted();
        await readGate;
      }
      return originalGet(sessionId, ...(args as never[]));
    }) as typeof sessions.getSession;
    const dispose = registerSessionArchiveAdmission(bus, sessions);
    try {
      const pending = bus.dispatch<{
        activity: Array<{ kind: string; items?: Array<{ id: string; label?: string }> }>;
      }>(WORKSPACE_SESSION_ACTIVITY_CHANNEL, {
        sessionId: parent.sessionId,
        activity: [],
      });
      await readStarted;
      sessions.cancelRunningTurns(child.sessionId, "finished");
      release();
      releaseRead();
      const activity = await pending;
      expect(sessions.isTurnRunning(child.sessionId)).toBe(false);
      expect(activity.activity).toEqual([]);
    } finally {
      sessions.getSession = originalGet;
      release();
      dispose();
    }
  });

  it("repeats the stop search until a child started during it is stopped too", async () => {
    const localBus = new EventBus();
    localBus.clear();
    const rows = new Map([
      [
        "child-1",
        {
          sessionId: "child-1",
          parentSessionId: "parent",
          origin: "workflow",
          title: "First",
        },
      ],
      [
        "child-2",
        {
          sessionId: "child-2",
          parentSessionId: "parent",
          origin: "workflow",
          title: "Late child",
        },
      ],
    ]);
    const running = new Set(["child-1"]);
    let releaseRead!: () => void;
    const readGate = new Promise<void>((resolve) => (releaseRead = resolve));
    let markRead!: () => void;
    const readStarted = new Promise<void>((resolve) => (markRead = resolve));
    let firstRead = true;
    const fake = {
      runningSessionIds: vi.fn(() => [...running]),
      isTurnRunning: vi.fn((id: string) => running.has(id)),
      getSession: vi.fn(async (id: string) => {
        if (id === "child-1" && firstRead) {
          firstRead = false;
          markRead();
          await readGate;
        }
        return rows.get(id);
      }),
      cancelRunningTurns: vi.fn((id: string) => {
        running.delete(id);
        return 1;
      }),
    };
    const dispose = registerSessionArchiveAdmission(localBus, fake);
    try {
      const pending = localBus.dispatch(WORKSPACE_SESSION_STOP_CHANNEL, {
        sessionId: "parent",
      });
      await readStarted;
      running.add("child-2");
      releaseRead();
      await pending;
      expect(fake.cancelRunningTurns).toHaveBeenCalledWith("child-1", "session archived");
      expect(fake.cancelRunningTurns).toHaveBeenCalledWith("child-2", "session archived");
      expect([...running]).toEqual([]);
    } finally {
      dispose();
      localBus.clear();
    }
  });

  it("bounds the stop search when a child keeps starting", async () => {
    const localBus = new EventBus();
    localBus.clear();
    let scans = 0;
    const fake = {
      runningSessionIds: vi.fn(() => {
        scans += 1;
        if (scans > 32) throw new Error("stop loop is unbounded");
        return [`child-${scans}`];
      }),
      isTurnRunning: vi.fn(() => true),
      getSession: vi.fn(async (id: string) => ({
        sessionId: id,
        parentSessionId: "parent",
        origin: "workflow",
        title: id,
      })),
      cancelRunningTurns: vi.fn(() => 1),
    };
    const dispose = registerSessionArchiveAdmission(localBus, fake);
    try {
      await localBus.dispatch(WORKSPACE_SESSION_STOP_CHANNEL, {
        sessionId: "parent",
      });
      expect(scans).toBeLessThanOrEqual(16);
      expect(fake.cancelRunningTurns).toHaveBeenCalled();
    } finally {
      dispose();
      localBus.clear();
    }
  });

  it("rejects pre-steps below an archived ancestor, not a fork or a normal conversation", async () => {
    const parent = await sessions.createSession({
      title: "Archived parent",
      model: "mock-model",
    });
    const child = await sessions.createSession({
      sessionId: `workflow-child-${randomUUID()}`,
      parentSessionId: parent.sessionId,
      origin: "workflow",
      title: "Workflow child",
      model: "mock-model",
    });
    const fork = await sessions.createSession({
      sessionId: `fork-${randomUUID()}`,
      parentSessionId: parent.sessionId,
      origin: "fork",
      title: "Fork",
      model: "mock-model",
    });
    const normal = await sessions.createSession({
      sessionId: `normal-${randomUUID()}`,
      parentSessionId: parent.sessionId,
      title: "Normal conversation",
      model: "mock-model",
    });
    const archived = new Set([parent.sessionId]);
    const dispose = registerSessionArchiveAdmission(bus, sessions, {
      isArchived: (id: string) => archived.has(id),
    });
    try {
      const rejected = await bus.dispatch<Record<string, unknown>>(
        "agent/pre-step",
        { sessionId: child.sessionId, marker: "child" }
      );
      expect(rejected).toEqual({ kind: "reject" });
      const forkStep = await bus.dispatch<Record<string, unknown>>(
        "agent/pre-step",
        { sessionId: fork.sessionId, marker: "fork" }
      );
      expect(forkStep).toMatchObject({ marker: "fork" });
      const normalStep = await bus.dispatch<Record<string, unknown>>(
        "agent/pre-step",
        { sessionId: normal.sessionId, marker: "normal" }
      );
      expect(normalStep).toMatchObject({ marker: "normal" });
    } finally {
      dispose();
    }
  });

  it("does not report a child that ends while the rest of the activity read awaits", async () => {
    const parent = await sessions.createSession({
      title: "Parent with child ending during next",
      model: "mock-model",
    });
    const child = await sessions.createSession({
      sessionId: `workflow-child-${randomUUID()}`,
      parentSessionId: parent.sessionId,
      origin: "workflow",
      title: "Ending during next",
      model: "mock-model",
    });
    const controller = new AbortController();
    const release = sessions.beginTurn(child.sessionId, controller);
    let releaseNext!: () => void;
    const nextGate = new Promise<void>((resolve) => (releaseNext = resolve));
    let markNext!: () => void;
    const nextStarted = new Promise<void>((resolve) => (markNext = resolve));
    const disposeNext = bus.register<{ sessionId: string; activity: unknown[] }>(
      WORKSPACE_SESSION_ACTIVITY_CHANNEL,
      "waterfall",
      async (payload, next) => {
        markNext();
        await nextGate;
        return next();
      }
    );
    const dispose = registerSessionArchiveAdmission(bus, sessions);
    try {
      const pending = bus.dispatch<{
        activity: Array<{ kind: string; items?: Array<{ id: string; label?: string }> }>;
      }>(WORKSPACE_SESSION_ACTIVITY_CHANNEL, {
        sessionId: parent.sessionId,
        activity: [],
      });
      await nextStarted;
      sessions.cancelRunningTurns(child.sessionId, "finished");
      release();
      releaseNext();
      const activity = await pending;
      expect(sessions.isTurnRunning(child.sessionId)).toBe(false);
      expect(activity.activity).toEqual([]);
    } finally {
      releaseNext();
      disposeNext();
      release();
      dispose();
    }
  });

  it("rejects a pre-step below an archived grandparent at depth two", async () => {
    const root = await sessions.createSession({
      title: "Archived root",
      model: "mock-model",
    });
    const child = await sessions.createSession({
      sessionId: `workflow-child-${randomUUID()}`,
      parentSessionId: root.sessionId,
      origin: "workflow",
      title: "Workflow child",
      model: "mock-model",
    });
    const grandchild = await sessions.createSession({
      sessionId: `workflow-grandchild-${randomUUID()}`,
      parentSessionId: child.sessionId,
      origin: "workflow",
      title: "Workflow grandchild",
      model: "mock-model",
    });
    const archived = new Set([root.sessionId]);
    const dispose = registerSessionArchiveAdmission(bus, sessions, {
      isArchived: (id: string) => archived.has(id),
    });
    try {
      const childStep = await bus.dispatch<Record<string, unknown>>(
        "agent/pre-step",
        { sessionId: child.sessionId, marker: "child" }
      );
      expect(childStep).toEqual({ kind: "reject" });
      const grandchildStep = await bus.dispatch<Record<string, unknown>>(
        "agent/pre-step",
        { sessionId: grandchild.sessionId, marker: "grandchild" }
      );
      expect(grandchildStep).toEqual({ kind: "reject" });
    } finally {
      dispose();
    }
  });

  it("terminates on a cycle before refusing a pre-step", async () => {
    const cycleAId = `cycle-a-${randomUUID()}`;
    const cycleBId = `cycle-b-${randomUUID()}`;
    await sessions.createSession({
      sessionId: cycleAId,
      parentSessionId: cycleBId,
      origin: "workflow",
      title: "Cycle A",
      model: "mock-model",
    });
    await sessions.createSession({
      sessionId: cycleBId,
      parentSessionId: cycleAId,
      origin: "workflow",
      title: "Cycle B",
      model: "mock-model",
    });
    const originalGet = sessions.getSession.bind(sessions);
    let reads = 0;
    sessions.getSession = (async (sessionId: string, ...args: unknown[]) => {
      reads += 1;
      if (reads > 20) throw new Error("cycle guard missing");
      return originalGet(sessionId, ...(args as never[]));
    }) as typeof sessions.getSession;
    const dispose = registerSessionArchiveAdmission(bus, sessions, {
      isArchived: () => false,
    });
    try {
      const step = await bus.dispatch<Record<string, unknown>>(
        "agent/pre-step",
        { sessionId: cycleAId, marker: "cycle" }
      );
      expect(step).toMatchObject({ marker: "cycle" });
      expect(reads).toBeLessThanOrEqual(4);
    } finally {
      sessions.getSession = originalGet;
      dispose();
    }
  });

  it("removes the pre-step refusal when the admission is disposed", async () => {
    const parent = await sessions.createSession({
      title: "Archived parent for disposal",
      model: "mock-model",
    });
    const child = await sessions.createSession({
      sessionId: `workflow-child-${randomUUID()}`,
      parentSessionId: parent.sessionId,
      origin: "workflow",
      title: "Child for disposal",
      model: "mock-model",
    });
    const archived = new Set([parent.sessionId]);
    const dispose = registerSessionArchiveAdmission(bus, sessions, {
      isArchived: (id: string) => archived.has(id),
    });
    const rejected = await bus.dispatch<Record<string, unknown>>(
      "agent/pre-step",
      { sessionId: child.sessionId, marker: "before-dispose" }
    );
    expect(rejected).toEqual({ kind: "reject" });
    dispose();
    const passed = await bus.dispatch<Record<string, unknown>>(
      "agent/pre-step",
      { sessionId: child.sessionId, marker: "after-dispose" }
    );
    expect(passed).toMatchObject({ marker: "after-dispose" });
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
    const byId = new Map(rows.map((row) => [row.sessionId, row]));
    const cancelled = new Set<string>();
    const fake = {
      runningSessionIds: vi.fn(() => ["child-1", "child-2"]),
      isTurnRunning: vi.fn(
        (id: string) => id === "child-1" || !cancelled.has(id)
      ),
      getSession: vi.fn(async (id: string) => byId.get(id)),
      cancelRunningTurns: vi.fn((id: string) => {
        if (id === "child-1") throw new Error("cancel refused");
        cancelled.add(id);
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
