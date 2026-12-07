/**
 * Verification tests for SAA-2691 Phase 6.6 (UI-06) — terminal tabs.
 *
 * Scope (SAA-2751 exit assertion 1, controller half): the owner-scoped
 * `TerminalTabsController` driven through its injectable `TerminalPtyTransport`
 * and `TerminalTabsScheduler` seams. No Angular, no DOM, no real timers — only
 * an in-memory fake transport and a counting scheduler, so the full tab
 * lifecycle (create/switch/close, reconnect/screen restore, input refresh) and
 * the "no leaks on close" guarantees are asserted deterministically.
 */
import {
  TerminalTabsController,
  type TerminalPtyTransport,
  type TerminalTabsScheduler,
} from "../../../../src/client/app/pages/terminal/terminal-tabs.controller";
import type {
  TerminalAckLike,
  TerminalOutputLike,
  TerminalPtyInfoLike,
  TerminalSnapshotLike,
  TerminalStateLike,
  TerminalTab,
  TerminalTabsState,
} from "../../../../src/client/app/pages/terminal/terminal-tabs";

const OWNER = "alice";

function runningInfo(sessionId: string, name?: string): TerminalPtyInfoLike {
  return {
    sessionId,
    type: "shell",
    name,
    status: { kind: "running", state: "running" },
  };
}

function exitedInfo(sessionId: string, exitCode = 0): TerminalPtyInfoLike {
  return {
    sessionId,
    type: "shell",
    name: sessionId,
    status: { kind: "exited", state: "exited", exitCode, signal: null },
  };
}

interface SnapshotOptions {
  screen?: string;
  lines?: string[];
  sequence?: number;
  info?: TerminalPtyInfoLike;
  writable?: boolean;
}

function snapshotFor(sessionId: string, options: SnapshotOptions = {}): TerminalSnapshotLike {
  const lines = options.lines ?? [`screen ${sessionId}`];
  return {
    type: "snapshot",
    sequence: options.sequence ?? 1,
    screen: options.screen ?? lines.join("\n"),
    lines,
    totalLines: lines.length,
    info: options.info ?? runningInfo(sessionId),
    writable: options.writable ?? true,
  };
}

/** Counting, manually-fired interval scheduler — never advances real time. */
class FakeScheduler implements TerminalTabsScheduler {
  private nextHandle = 1;
  private readonly intervals = new Map<number, () => void>();
  private clock = 1_000;

  setInterval(callback: () => void, _ms: number): unknown {
    const handle = this.nextHandle++;
    this.intervals.set(handle, callback);
    return handle;
  }

  clearInterval(handle: unknown): void {
    this.intervals.delete(handle as number);
  }

  now(): number {
    return this.clock;
  }

  /** Number of intervals that are currently live. */
  get liveCount(): number {
    return this.intervals.size;
  }

  /** Handles of every live interval, in creation order. */
  liveHandles(): number[] {
    return Array.from(this.intervals.keys());
  }

  /** Fire one interval's callback once. */
  fire(handle: number): void {
    this.intervals.get(handle)?.();
  }

  /** Fire every live interval once. */
  fireAll(): void {
    for (const callback of Array.from(this.intervals.values())) callback();
  }
}

interface FakeTransport extends TerminalPtyTransport {
  sessions: TerminalPtyInfoLike[];
  openCalls: Array<{ owner: string; request?: Record<string, unknown> }>;
  reconnectCalls: Array<{ owner: string; sessionId: string }>;
  inputCalls: Array<{ owner: string; sessionId: string; data: string; submit?: boolean }>;
  resizeCalls: Array<{ owner: string; sessionId: string; cols: number; rows: number }>;
  closeCalls: Array<{ owner: string; sessionId: string; reason?: string }>;
  readCalls: Array<{ owner: string; sessionId: string }>;
  openImpl: (request?: Record<string, unknown>) => Promise<TerminalSnapshotLike>;
  reconnectImpl: (sessionId: string) => Promise<TerminalSnapshotLike>;
}

function makeTransport(): FakeTransport {
  let opened = 0;
  const transport: FakeTransport = {
    sessions: [],
    openCalls: [],
    reconnectCalls: [],
    inputCalls: [],
    resizeCalls: [],
    closeCalls: [],
    readCalls: [],
    openImpl: async () => {
      opened += 1;
      return snapshotFor(`sess-${opened}`);
    },
    reconnectImpl: async (sessionId) => snapshotFor(sessionId),

    async listSessions(owner) {
      void owner;
      return transport.sessions;
    },
    async open(owner, request) {
      transport.openCalls.push({ owner, request });
      return transport.openImpl(request);
    },
    async reconnect(owner, sessionId) {
      transport.reconnectCalls.push({ owner, sessionId });
      return transport.reconnectImpl(sessionId);
    },
    async read(owner, sessionId): Promise<TerminalOutputLike> {
      transport.readCalls.push({ owner, sessionId });
      return {
        type: "output",
        sequence: 1,
        sessionId,
        text: "",
        totalLines: 0,
        lineBegin: 0,
        lineEnd: 0,
        truncated: false,
      };
    },
    async input(owner, sessionId, data, submit): Promise<TerminalAckLike> {
      transport.inputCalls.push({ owner, sessionId, data, submit });
      return { type: "ack", sessionId, accepted: true };
    },
    async resize(owner, sessionId, cols, rows): Promise<TerminalStateLike> {
      transport.resizeCalls.push({ owner, sessionId, cols, rows });
      return { type: "state", info: runningInfo(sessionId), writable: true };
    },
    async close(owner, sessionId, reason): Promise<TerminalStateLike> {
      transport.closeCalls.push({ owner, sessionId, reason });
      return { type: "state", info: exitedInfo(sessionId), writable: false };
    },
  };
  return transport;
}

function setup(): {
  controller: TerminalTabsController;
  transport: FakeTransport;
  scheduler: FakeScheduler;
} {
  const transport = makeTransport();
  const scheduler = new FakeScheduler();
  const controller = new TerminalTabsController({
    owner: OWNER,
    transport,
    scheduler,
    pollIntervalMs: 900,
  });
  return { controller, transport, scheduler };
}

function flush(): Promise<void> {
  return new Promise((resolve) => setImmediate(resolve));
}

function tabById(state: TerminalTabsState, id: string): TerminalTab {
  const tab = state.tabs.find((entry) => entry.id === id);
  if (!tab) throw new Error(`missing tab ${id}`);
  return tab;
}

describe("TerminalTabsController create/switch/close", () => {
  it("create opens a session, activates the new tab, and starts one poller", async () => {
    const { controller, transport, scheduler } = setup();

    const first = await controller.create();

    expect(transport.openCalls).toEqual([{ owner: OWNER, request: {} }]);
    expect(first.sessionId).toBe("sess-1");
    expect(first.status).toBe("connected");
    expect(first.writable).toBe(true);
    expect(controller.getState().activeId).toBe(first.id);
    expect(scheduler.liveCount).toBe(1);
  });

  it("a second create adds a tab, activates it, and adds a second poller", async () => {
    const { controller, transport, scheduler } = setup();

    const first = await controller.create();
    const second = await controller.create();

    expect(transport.openCalls).toHaveLength(2);
    expect(controller.getState().tabs.map((tab) => tab.id)).toEqual([first.id, second.id]);
    expect(controller.getState().activeId).toBe(second.id);
    expect(first.id).not.toBe(second.id);
    expect(scheduler.liveCount).toBe(2);
  });

  it("switch activates an existing tab without reconnecting a live one", async () => {
    const { controller, transport, scheduler } = setup();

    const first = await controller.create();
    await controller.create();
    transport.reconnectCalls.length = 0;

    await controller.switch(first.id);

    expect(controller.getState().activeId).toBe(first.id);
    expect(transport.reconnectCalls).toEqual([]);
    // The existing poller is reused, not duplicated.
    expect(scheduler.liveCount).toBe(2);
  });

  it("close removes the tab, selects the neighbor, and closes the server session", async () => {
    const { controller, transport, scheduler } = setup();

    const first = await controller.create();
    const second = await controller.create();
    const third = await controller.create();
    await controller.switch(second.id);

    const before = scheduler.liveCount;
    await controller.close(second.id);

    expect(controller.getState().tabs.map((tab) => tab.id)).toEqual([first.id, third.id]);
    expect(controller.getState().activeId).toBe(third.id);
    expect(transport.closeCalls).toEqual([
      { owner: OWNER, sessionId: second.sessionId, reason: "client closed tab" },
    ]);
    // Only the closed tab's interval is gone; the surviving tabs keep theirs.
    expect(scheduler.liveCount).toBe(before - 1);
  });

  it("closing the last tab leaves no active selection and no live interval", async () => {
    const { controller, scheduler } = setup();
    const only = await controller.create();

    await controller.close(only.id);

    expect(controller.getState().tabs).toEqual([]);
    expect(controller.getState().activeId).toBeNull();
    expect(scheduler.liveCount).toBe(0);
  });

  it("close on a never-opened tab is a no-op", async () => {
    const { controller, transport, scheduler } = setup();
    await controller.create();

    await controller.close("tab-missing");

    expect(transport.closeCalls).toEqual([]);
    expect(controller.getState().tabs).toHaveLength(1);
    expect(scheduler.liveCount).toBe(1);
  });
});

describe("TerminalTabsController reconnect and screen restore", () => {
  it("reconnect restores lines/screen/sequence/status and clears a prior error", async () => {
    const { controller, transport, scheduler } = setup();
    const tab = await controller.create();

    // Drive the tab into a disconnected + error state via a failed poll.
    transport.reconnectImpl = async () => {
      throw new Error("idle timeout");
    };
    scheduler.fire(scheduler.liveHandles()[0]);
    await flush();

    const failed = tabById(controller.getState(), tab.id);
    expect(failed.status).toBe("disconnected");
    expect(failed.error).toBe("idle timeout");
    expect(scheduler.liveCount).toBe(0);

    // A successful reconnect replaces the screen and clears the error.
    transport.reconnectImpl = async (sessionId) =>
      snapshotFor(sessionId, {
        screen: "$ ls\nfile.txt",
        lines: ["$ ls", "file.txt"],
        sequence: 42,
      });
    await controller.reconnect(tab.id);

    const restored = tabById(controller.getState(), tab.id);
    expect(restored.status).toBe("connected");
    expect(restored.writable).toBe(true);
    expect(restored.sequence).toBe(42);
    expect(restored.lines).toEqual(["$ ls", "file.txt"]);
    expect(restored.screen).toBe("$ ls\nfile.txt");
    expect(restored.totalLines).toBe(2);
    expect(restored.error).toBeUndefined();
    expect(transport.reconnectCalls.at(-1)).toEqual({
      owner: OWNER,
      sessionId: tab.sessionId,
    });
  });

  it("switch to a disconnected tab reconnects it and replaces its screen", async () => {
    const { controller, transport, scheduler } = setup();
    const first = await controller.create();
    const second = await controller.create();

    // Disconnect only the first tab.
    transport.reconnectImpl = async (sessionId) => {
      if (sessionId === first.sessionId) throw new Error("gone");
      return snapshotFor(sessionId);
    };
    scheduler.fireAll();
    await flush();

    expect(tabById(controller.getState(), first.id).status).toBe("disconnected");
    transport.reconnectCalls.length = 0;

    transport.reconnectImpl = async (sessionId) =>
      snapshotFor(sessionId, {
        screen: "restored screen",
        lines: ["restored screen"],
        sequence: 7,
      });
    await controller.switch(first.id);

    const restored = tabById(controller.getState(), first.id);
    expect(controller.getState().activeId).toBe(first.id);
    expect(restored.status).toBe("connected");
    expect(restored.sequence).toBe(7);
    expect(restored.lines).toEqual(["restored screen"]);
    expect(restored.screen).toBe("restored screen");
    expect(transport.reconnectCalls).toEqual([
      { owner: OWNER, sessionId: first.sessionId },
    ]);
    expect(scheduler.liveCount).toBe(2);
    void second;
  });

  it("restore rehydrates listSessions rows as tabs and restores the active screen", async () => {
    const { controller, transport, scheduler } = setup();
    const names: Record<string, string> = { "s-1": "Shell one", "s-2": "Shell two" };
    transport.sessions = [
      runningInfo("s-1", names["s-1"]),
      runningInfo("s-2", names["s-2"]),
    ];
    transport.reconnectImpl = async (sessionId) =>
      snapshotFor(sessionId, {
        screen: `screen ${sessionId}`,
        lines: [`screen ${sessionId}`],
        info: runningInfo(sessionId, names[sessionId]),
      });

    await controller.restore();

    const state = controller.getState();
    expect(state.tabs.map((tab) => tab.sessionId)).toEqual(["s-1", "s-2"]);
    expect(state.tabs.map((tab) => tab.title)).toEqual(["Shell one", "Shell two"]);
    expect(state.activeId).toBe(state.tabs[0].id);
    // The active tab was selected and reconnected (screen restored).
    expect(state.tabs[0].status).toBe("connected");
    expect(state.tabs[0].screen).toBe("screen s-1");
    expect(transport.reconnectCalls).toEqual([{ owner: OWNER, sessionId: "s-1" }]);
    expect(scheduler.liveCount).toBe(1);
  });
});

describe("TerminalTabsController input and output", () => {
  it("sendInput posts {data, submit} to the session and refreshes output", async () => {
    const { controller, transport } = setup();
    const tab = await controller.create();

    transport.reconnectImpl = async (sessionId) =>
      snapshotFor(sessionId, {
        screen: "echo hi\nhi",
        lines: ["echo hi", "hi"],
        sequence: 9,
      });

    await controller.sendInput(tab.id, "echo hi", true);
    await flush();

    expect(transport.inputCalls).toEqual([
      { owner: OWNER, sessionId: tab.sessionId, data: "echo hi", submit: true },
    ]);
    const refreshed = tabById(controller.getState(), tab.id);
    expect(refreshed.sequence).toBe(9);
    expect(refreshed.screen).toBe("echo hi\nhi");
    expect(refreshed.lines).toEqual(["echo hi", "hi"]);
  });

  it("sendInput is a no-op for a tab that is no longer live", async () => {
    const { controller, transport, scheduler } = setup();
    const tab = await controller.create();

    transport.reconnectImpl = async () => {
      throw new Error("connection reset");
    };
    scheduler.fire(scheduler.liveHandles()[0]);
    await flush();
    expect(tabById(controller.getState(), tab.id).writable).toBe(false);

    await controller.sendInput(tab.id, "ignored", false);

    expect(transport.inputCalls).toEqual([]);
  });
});

describe("TerminalTabsController leak safety", () => {
  it("create starts exactly one poller per tab", async () => {
    const { controller, scheduler } = setup();

    await controller.create();
    expect(scheduler.liveCount).toBe(1);

    await controller.create();
    expect(scheduler.liveCount).toBe(2);

    await controller.create();
    expect(scheduler.liveCount).toBe(3);
  });

  it("close clears the tab's interval and stops an in-flight read from resurrecting it", async () => {
    const { controller, transport, scheduler } = setup();
    const tab = await controller.create();

    let resolveReconnect: (snapshot: TerminalSnapshotLike) => void = () => undefined;
    transport.reconnectImpl = (sessionId) =>
      new Promise<TerminalSnapshotLike>((resolve) => {
        resolveReconnect = () => resolve(
          snapshotFor(sessionId, {
            screen: "resurrected",
            lines: ["resurrected"],
            sequence: 99,
          }),
        );
      });

    // Kick off a poll that will remain in flight until we resolve it.
    scheduler.fire(scheduler.liveHandles()[0]);
    await flush();

    await controller.close(tab.id);
    expect(controller.getState().tabs).toEqual([]);
    expect(scheduler.liveCount).toBe(0);

    // Resolve the in-flight read after the close: the generation bump must
    // prevent any state commit that would resurrect the closed tab.
    resolveReconnect(snapshotFor(tab.sessionId ?? "sess-1", { screen: "resurrected" }));
    await flush();

    expect(controller.getState().tabs).toEqual([]);
    expect(controller.getState().activeId).toBeNull();
  });

  it("dispose clears every interval and drops all listeners", async () => {
    const { controller, scheduler } = setup();

    await controller.create();
    await controller.create();
    expect(scheduler.liveCount).toBe(2);

    let notifications = 0;
    controller.subscribe(() => {
      notifications += 1;
    });

    controller.dispose();
    expect(scheduler.liveCount).toBe(0);

    // A post-dispose commit (create still records its pending tab) must not
    // notify the cleared listener set.
    const before = notifications;
    await controller.create();
    expect(notifications).toBe(before);
  });
});
