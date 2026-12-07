/**
 * Verification tests for SAA-2691 Phase 6.6 (UI-06) — terminal tabs.
 *
 * Scope (SAA-2751 exit assertion 1, pure half): the framework-free tab model in
 * `terminal-tabs.ts` — create/switch/close selection, snapshot screen restore,
 * incremental output append with stale-sequence drop, line bounding, and the
 * status/title derivations from PTY wire frames.
 *
 * These import the pure module directly; no Angular runtime or DOM is loaded.
 */
import {
  DEFAULT_MAX_TAB_LINES,
  activateTab,
  addTab,
  applyFrame,
  applyOutput,
  applySnapshot,
  applyState,
  boundLines,
  closeTab,
  creatingTab,
  emptyTabsState,
  findTab,
  findTabBySession,
  isLive,
  markStatus,
  nextActiveId,
  statusOfInfo,
  titleOfInfo,
  updateTab,
  type TerminalOutputLike,
  type TerminalPtyInfoLike,
  type TerminalSnapshotLike,
  type TerminalStateLike,
  type TerminalTab,
  type TerminalTabsState,
} from "../../../../src/client/app/pages/terminal/terminal-tabs";

function tab(overrides: Partial<TerminalTab> = {}): TerminalTab {
  return {
    id: "tab-1",
    sessionId: "session-1",
    title: "Terminal 1",
    status: "connected",
    writable: true,
    sequence: 1,
    lines: ["hello"],
    screen: "hello",
    totalLines: 1,
    createdAt: 1,
    ...overrides,
  };
}

function info(overrides: Partial<TerminalPtyInfoLike> = {}): TerminalPtyInfoLike {
  return {
    sessionId: "session-1",
    type: "shell",
    name: "Shell",
    status: { kind: "running", state: "running" },
    ...overrides,
  };
}

function snapshot(overrides: Partial<TerminalSnapshotLike> = {}): TerminalSnapshotLike {
  return {
    type: "snapshot",
    sequence: 5,
    screen: "line one\nline two",
    lines: ["line one", "line two"],
    totalLines: 2,
    info: info(),
    writable: true,
    ...overrides,
  };
}

function output(overrides: Partial<TerminalOutputLike> = {}): TerminalOutputLike {
  return {
    type: "output",
    sequence: 6,
    sessionId: "session-1",
    text: "next",
    totalLines: 4,
    lineBegin: 2,
    lineEnd: 3,
    truncated: false,
    ...overrides,
  };
}

describe("emptyTabsState", () => {
  it("starts with no tabs and no active selection", () => {
    expect(emptyTabsState()).toEqual({ tabs: [], activeId: null });
  });
});

describe("boundLines", () => {
  it("returns a copy when within the cap", () => {
    const lines = ["a", "b"];
    const bounded = boundLines(lines, 10);
    expect(bounded).toEqual(lines);
    expect(bounded).not.toBe(lines);
  });

  it("keeps only the newest lines when beyond the cap", () => {
    expect(boundLines(["1", "2", "3", "4"], 3)).toEqual(["2", "3", "4"]);
    expect(boundLines(["1", "2", "3"], 1)).toEqual(["3"]);
  });

  it("returns an empty array for a non-positive cap", () => {
    expect(boundLines(["1", "2"], 0)).toEqual([]);
    expect(boundLines(["1", "2"], -5)).toEqual([]);
  });

  it("defaults to the documented per-tab line cap", () => {
    expect(DEFAULT_MAX_TAB_LINES).toBe(4000);
    const lines = Array.from({ length: DEFAULT_MAX_TAB_LINES + 1 }, (_, index) =>
      String(index),
    );
    const bounded = boundLines(lines);
    expect(bounded).toHaveLength(DEFAULT_MAX_TAB_LINES);
    expect(bounded[0]).toBe("1");
    expect(bounded[bounded.length - 1]).toBe(String(DEFAULT_MAX_TAB_LINES));
  });
});

describe("statusOfInfo", () => {
  it("maps a running process to connected and writable", () => {
    expect(statusOfInfo(info())).toEqual({ status: "connected", writable: true });
  });

  it("maps an exited process to exited and not writable", () => {
    expect(
      statusOfInfo(
        info({
          status: { kind: "exited", state: "exited", exitCode: 0, signal: null },
        }),
      ),
    ).toEqual({ status: "exited", writable: false });
  });

  it("maps a failed process to failed and not writable", () => {
    expect(
      statusOfInfo(
        info({
          status: { kind: "exited", state: "failed", exitCode: 1, signal: "SIGKILL" },
        }),
      ),
    ).toEqual({ status: "failed", writable: false });
  });
});

describe("titleOfInfo", () => {
  it("uses the trimmed session name", () => {
    expect(titleOfInfo(info({ name: "  My Shell  " }))).toBe("My Shell");
  });

  it("falls back to the session id when the name is blank", () => {
    expect(titleOfInfo(info({ sessionId: "pty-9", name: "   " }))).toBe("pty-9");
    expect(titleOfInfo(info({ sessionId: "pty-9", name: undefined }))).toBe("pty-9");
  });
});

describe("findTab / findTabBySession", () => {
  const state: TerminalTabsState = {
    tabs: [tab({ id: "a", sessionId: "s-a" }), tab({ id: "b", sessionId: "s-b" })],
    activeId: "a",
  };

  it("finds a tab by local id", () => {
    expect(findTab(state, "b")?.sessionId).toBe("s-b");
    expect(findTab(state, "missing")).toBeUndefined();
  });

  it("finds a tab by server session id", () => {
    expect(findTabBySession(state, "s-a")?.id).toBe("a");
    expect(findTabBySession(state, "missing")).toBeUndefined();
  });
});

describe("addTab", () => {
  it("appends and activates a new tab by default", () => {
    const state = addTab(emptyTabsState(), tab({ id: "a" }));
    expect(state.tabs.map((entry) => entry.id)).toEqual(["a"]);
    expect(state.activeId).toBe("a");
  });

  it("replaces a tab with the same id instead of duplicating it", () => {
    const first = addTab(emptyTabsState(), tab({ id: "a", title: "one" }));
    const next = addTab(first, tab({ id: "a", title: "two" }));
    expect(next.tabs).toHaveLength(1);
    expect(next.tabs[0].title).toBe("two");
  });

  it("does not steal the active selection when activate is false", () => {
    const state = addTab(emptyTabsState(), tab({ id: "a" }), false);
    // First tab becomes active because nothing else was selected.
    expect(state.activeId).toBe("a");

    const more = addTab(state, tab({ id: "b" }), false);
    expect(more.tabs.map((entry) => entry.id)).toEqual(["a", "b"]);
    expect(more.activeId).toBe("a");
  });
});

describe("activateTab", () => {
  const state: TerminalTabsState = {
    tabs: [tab({ id: "a" }), tab({ id: "b" })],
    activeId: "a",
  };

  it("activates an existing tab", () => {
    const next = activateTab(state, "b");
    expect(next.activeId).toBe("b");
    expect(next.tabs).toBe(state.tabs);
  });

  it("returns the same state for an unknown id", () => {
    expect(activateTab(state, "missing")).toBe(state);
  });

  it("returns the same state when the tab is already active", () => {
    expect(activateTab(state, "a")).toBe(state);
  });
});

describe("nextActiveId", () => {
  const tabs = [tab({ id: "a" }), tab({ id: "b" }), tab({ id: "c" })];

  it("prefers the next tab when the active middle tab closes", () => {
    expect(nextActiveId(tabs, "b", "b")).toBe("c");
  });

  it("prefers the previous tab when the active last tab closes", () => {
    expect(nextActiveId(tabs, "c", "c")).toBe("b");
  });

  it("returns null when the last remaining tab closes", () => {
    expect(nextActiveId([tab({ id: "a" })], "a", "a")).toBeNull();
  });

  it("keeps the active tab when a non-active tab closes", () => {
    expect(nextActiveId(tabs, "a", "c")).toBe("a");
  });
});

describe("closeTab", () => {
  const state: TerminalTabsState = {
    tabs: [tab({ id: "a" }), tab({ id: "b" }), tab({ id: "c" })],
    activeId: "b",
  };

  it("removes the tab and moves the selection to the next neighbor", () => {
    const next = closeTab(state, "b");
    expect(next.tabs.map((entry) => entry.id)).toEqual(["a", "c"]);
    expect(next.activeId).toBe("c");
  });

  it("returns the same state for an unknown id", () => {
    expect(closeTab(state, "missing")).toBe(state);
  });
});

describe("updateTab", () => {
  const state: TerminalTabsState = {
    tabs: [tab({ id: "a", title: "one" }), tab({ id: "b", title: "two" })],
    activeId: "a",
  };

  it("replaces only the matching tab", () => {
    const next = updateTab(state, "b", (entry) => ({ ...entry, title: "changed" }));
    expect(next.tabs.map((entry) => entry.title)).toEqual(["one", "changed"]);
  });

  it("keeps state identity when the update returns the same tab", () => {
    expect(updateTab(state, "a", (entry) => entry)).toBe(state);
  });

  it("keeps state identity for an unknown id", () => {
    expect(updateTab(state, "missing", (entry) => ({ ...entry, title: "x" }))).toBe(state);
  });
});

describe("applySnapshot", () => {
  it("restores the full screen, sequence, status, and clears any error", () => {
    const next = applySnapshot(
      tab({ error: "old failure", sequence: 2, status: "disconnected", writable: false }),
      snapshot({
        sequence: 9,
        lines: ["$ pwd", "/workspace"],
        screen: "$ pwd\n/workspace",
        totalLines: 2,
        info: info({ sessionId: "fresh", name: "Fresh shell" }),
      }),
    );

    expect(next.sessionId).toBe("fresh");
    expect(next.title).toBe("Fresh shell");
    expect(next.status).toBe("connected");
    expect(next.writable).toBe(true);
    expect(next.sequence).toBe(9);
    expect(next.lines).toEqual(["$ pwd", "/workspace"]);
    expect(next.screen).toBe("$ pwd\n/workspace");
    expect(next.totalLines).toBe(2);
    expect(next.error).toBeUndefined();
    expect(next.exitCode).toBeUndefined();
    expect(next.signal).toBeUndefined();
  });

  it("maps an exited snapshot to exited + not-writable with its exit code", () => {
    const next = applySnapshot(
      tab(),
      snapshot({
        writable: false,
        info: info({
          status: { kind: "exited", state: "exited", exitCode: 0, signal: "SIGTERM" },
        }),
      }),
    );
    expect(next.status).toBe("exited");
    expect(next.writable).toBe(false);
    expect(next.exitCode).toBe(0);
    expect(next.signal).toBe("SIGTERM");
  });

  it("maps a failed snapshot to failed", () => {
    const next = applySnapshot(
      tab(),
      snapshot({
        writable: false,
        info: info({
          status: { kind: "exited", state: "failed", exitCode: 127, signal: null },
        }),
      }),
    );
    expect(next.status).toBe("failed");
    expect(next.writable).toBe(false);
    expect(next.exitCode).toBe(127);
  });

  it("bounds a large restored screen to the default cap", () => {
    const lines = Array.from({ length: DEFAULT_MAX_TAB_LINES + 10 }, (_, index) =>
      String(index),
    );
    const next = applySnapshot(tab(), snapshot({ lines }));
    expect(next.lines).toHaveLength(DEFAULT_MAX_TAB_LINES);
    expect(next.lines[0]).toBe("10");
  });
});

describe("applyOutput", () => {
  it("appends the incoming lines and advances the sequence", () => {
    const next = applyOutput(tab({ lines: ["hello"], sequence: 1 }), output({ text: "a\nb", sequence: 2 }));
    expect(next.lines).toEqual(["hello", "a", "b"]);
    expect(next.sequence).toBe(2);
    expect(next.totalLines).toBe(4);
  });

  it("drops a stale frame whose sequence is older than the tab", () => {
    const current = tab({ sequence: 10, lines: ["kept"] });
    const next = applyOutput(current, output({ sequence: 9, text: "stale" }));
    expect(next).toBe(current);
  });

  it("applies a frame at the same sequence", () => {
    const current = tab({ sequence: 10, lines: ["kept"] });
    const next = applyOutput(current, output({ sequence: 10, text: "equal" }));
    expect(next.lines).toEqual(["kept", "equal"]);
  });

  it("appends nothing for empty text but still advances the sequence", () => {
    const next = applyOutput(tab({ lines: ["kept"], sequence: 1 }), output({ text: "", sequence: 2 }));
    expect(next.lines).toEqual(["kept"]);
    expect(next.sequence).toBe(2);
  });

  it("trims the oldest lines beyond the supplied cap", () => {
    const next = applyOutput(
      tab({ lines: ["1", "2", "3"], sequence: 1 }),
      output({ text: "4\n5", sequence: 2 }),
      4,
    );
    expect(next.lines).toEqual(["2", "3", "4", "5"]);
  });
});

describe("applyState", () => {
  it("updates metadata without touching the screen or sequence", () => {
    const current = tab({ sequence: 3, lines: ["kept"], screen: "kept" });
    const frame: TerminalStateLike = {
      type: "state",
      info: info({
        status: { kind: "exited", state: "exited", exitCode: 0, signal: null },
      }),
      writable: false,
    };
    const next = applyState(current, frame);
    expect(next.status).toBe("exited");
    expect(next.writable).toBe(false);
    expect(next.exitCode).toBe(0);
    expect(next.sequence).toBe(3);
    expect(next.lines).toEqual(["kept"]);
    expect(next.screen).toBe("kept");
  });
});

describe("applyFrame", () => {
  it("dispatches snapshot, output, and state frames", () => {
    expect(applyFrame(tab(), snapshot({ sequence: 7 })).sequence).toBe(7);
    expect(
      applyFrame(tab({ sequence: 1 }), output({ sequence: 2, text: "x" })).lines,
    ).toContain("x");
    expect(
      applyFrame(
        tab(),
        {
          type: "state",
          info: info({
            status: { kind: "exited", state: "exited", exitCode: 0, signal: null },
          }),
          writable: false,
        },
      ).status,
    ).toBe("exited");
  });

  it("ignores an ack frame", () => {
    const current = tab();
    expect(
      applyFrame(current, {
        type: "ack",
        sessionId: "session-1",
        accepted: true,
      }),
    ).toBe(current);
  });
});

describe("markStatus", () => {
  it("forces a non-connected status to not-writable and records the error", () => {
    const next = markStatus(tab(), "disconnected", "socket closed");
    expect(next.status).toBe("disconnected");
    expect(next.writable).toBe(false);
    expect(next.error).toBe("socket closed");
  });

  it("keeps the existing error when none is supplied", () => {
    const next = markStatus(tab({ error: "previous" }), "disconnected");
    expect(next.error).toBe("previous");
  });

  it("preserves writability for a connected status", () => {
    const next = markStatus(tab({ writable: true }), "connected");
    expect(next.writable).toBe(true);
  });
});

describe("creatingTab", () => {
  it("builds a pending tab before the server session exists", () => {
    const created = creatingTab("tab-1", "Terminal 1", 1234);
    expect(created).toEqual({
      id: "tab-1",
      sessionId: null,
      title: "Terminal 1",
      status: "creating",
      writable: false,
      sequence: 0,
      lines: [],
      screen: "",
      totalLines: 0,
      createdAt: 1234,
    });
  });
});

describe("isLive", () => {
  it("is true only for a writable tab with a server session", () => {
    expect(isLive(tab())).toBe(true);
    expect(isLive(undefined)).toBe(false);
    expect(isLive(tab({ writable: false }))).toBe(false);
    expect(isLive(tab({ sessionId: null }))).toBe(false);
  });
});
