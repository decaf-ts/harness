/**
 * Pure, framework-free model for the harness terminal tabs.
 *
 * The controller in `terminal-tabs.controller.ts` owns the runtime (HTTP,
 * polling, sockets); this module holds only data and pure reducers so the tab
 * lifecycle — create, switch, close, reconnect/screen restore, input/output
 * merging — can be unit-tested without Angular or a DOM.
 */

/** Wire vocabulary of the terminal plugin PTY parity contract. */
export interface TerminalPtyInfoLike {
  sessionId: string;
  type: string;
  name?: string;
  pid?: number;
  status:
    | { kind: "running"; state: "running" }
    | {
        kind: "exited";
        state: "exited" | "failed";
        exitCode: number | null;
        signal: string | null;
      };
}

export interface TerminalSnapshotLike {
  type: "snapshot";
  sequence: number;
  screen: string;
  lines: readonly string[];
  totalLines: number;
  info: TerminalPtyInfoLike;
  writable: boolean;
  motd?: string;
}

export interface TerminalOutputLike {
  type: "output";
  sequence: number;
  sessionId: string;
  text: string;
  totalLines: number;
  lineBegin: number;
  lineEnd: number;
  truncated: boolean;
}

export interface TerminalStateLike {
  type: "state";
  info: TerminalPtyInfoLike;
  writable: boolean;
}

export interface TerminalAckLike {
  type: "ack";
  sessionId: string;
  accepted: boolean;
  signal?: string;
  targetPgid?: number;
}

export type TerminalFrameLike =
  | TerminalSnapshotLike
  | TerminalOutputLike
  | TerminalStateLike
  | TerminalAckLike;

/** Lifecycle status of one local terminal tab. */
export type TerminalTabStatus =
  | "idle"
  | "creating"
  | "connecting"
  | "connected"
  | "disconnected"
  | "exited"
  | "failed"
  | "closed";

/** One client terminal tab. */
export interface TerminalTab {
  /** Stable local tab identity; survives a failed create. */
  id: string;
  /** Server PTY session id once the session is open. */
  sessionId: string | null;
  /** Display title. */
  title: string;
  /** Lifecycle status. */
  status: TerminalTabStatus;
  /** Whether input may be sent. */
  writable: boolean;
  /** Last observed frame sequence. */
  sequence: number;
  /** Current rendered screen lines. */
  lines: string[];
  /** Current rendered screen text. */
  screen: string;
  /** Total scrollback lines reported by the server. */
  totalLines: number;
  /** Process exit code when the session ended. */
  exitCode?: number | null;
  /** Termination signal when the session ended. */
  signal?: string | null;
  /** Last failure message, cleared on a successful reconnect. */
  error?: string;
  /** Creation timestamp in epoch milliseconds. */
  createdAt: number;
}

/** Whole tab-strip state. */
export interface TerminalTabsState {
  tabs: TerminalTab[];
  activeId: string | null;
}

/** Empty tab-strip state. */
export function emptyTabsState(): TerminalTabsState {
  return { tabs: [], activeId: null };
}

/** Total lines retained per tab before the oldest are dropped. */
export const DEFAULT_MAX_TAB_LINES = 4000;

/**
 * Truncate `lines` to the newest `maxLines`, keeping chronological order.
 *
 * @param {Array} lines - the lines to truncate.
 * @param {number} [maxLines=DEFAULT_MAX_TAB_LINES] - the retention cap.
 * @return {Array} the retained lines.
 */
export function boundLines(lines: readonly string[], maxLines = DEFAULT_MAX_TAB_LINES): string[] {
  if (maxLines <= 0) return [];
  return lines.length > maxLines ? lines.slice(lines.length - maxLines) : lines.slice();
}

/** Derive the tab lifecycle status and writability from a PTY info frame. */
export function statusOfInfo(info: TerminalPtyInfoLike): {
  status: TerminalTabStatus;
  writable: boolean;
} {
  if (info.status.kind === "running") {
    return { status: "connected", writable: true };
  }
  return {
    status: info.status.state === "failed" ? "failed" : "exited",
    writable: false,
  };
}

/** Derive a display title from a PTY info frame. */
export function titleOfInfo(info: TerminalPtyInfoLike): string {
  const name = typeof info.name === "string" ? info.name.trim() : "";
  return name.length > 0 ? name : info.sessionId;
}

/** Find a tab by local id. */
export function findTab(state: TerminalTabsState, id: string): TerminalTab | undefined {
  return state.tabs.find((tab) => tab.id === id);
}

/** Find a tab by server session id. */
export function findTabBySession(
  state: TerminalTabsState,
  sessionId: string,
): TerminalTab | undefined {
  return state.tabs.find((tab) => tab.sessionId === sessionId);
}

/** Append a tab, replacing any existing tab with the same id. */
export function addTab(state: TerminalTabsState, tab: TerminalTab, activate = true): TerminalTabsState {
  const without = state.tabs.filter((entry) => entry.id !== tab.id);
  return {
    tabs: [...without, tab],
    activeId: activate ? tab.id : state.activeId ?? tab.id,
  };
}

/** Make an existing tab active; unknown ids leave the state unchanged. */
export function activateTab(state: TerminalTabsState, id: string): TerminalTabsState {
  if (!state.tabs.some((tab) => tab.id === id)) return state;
  return state.activeId === id ? state : { ...state, activeId: id };
}

/**
 * Pick the tab that should become active after closing `closingId`.
 *
 * @param {Array} tabs - the current tab list.
 * @param {string|null} activeId - the active tab id.
 * @param {string} closingId - the tab being closed.
 * @return {string|null} the next active id.
 */
export function nextActiveId(
  tabs: readonly TerminalTab[],
  activeId: string | null,
  closingId: string,
): string | null {
  const index = tabs.findIndex((tab) => tab.id === closingId);
  const remaining = tabs.filter((tab) => tab.id !== closingId);
  if (remaining.length === 0) return null;
  if (activeId !== closingId) {
    return remaining.some((tab) => tab.id === activeId) ? activeId : remaining[0].id;
  }
  const neighborIndex = Math.min(Math.max(index, 0), remaining.length - 1);
  return remaining[neighborIndex].id;
}

/** Remove a tab and move the active selection to a neighbor. */
export function closeTab(state: TerminalTabsState, id: string): TerminalTabsState {
  if (!state.tabs.some((tab) => tab.id === id)) return state;
  return {
    tabs: state.tabs.filter((tab) => tab.id !== id),
    activeId: nextActiveId(state.tabs, state.activeId, id),
  };
}

/** Replace one tab by id using a pure update function. */
export function updateTab(
  state: TerminalTabsState,
  id: string,
  update: (tab: TerminalTab) => TerminalTab,
): TerminalTabsState {
  let changed = false;
  const tabs = state.tabs.map((tab) => {
    if (tab.id !== id) return tab;
    const next = update(tab);
    if (next !== tab) changed = true;
    return next;
  });
  return changed ? { ...state, tabs } : state;
}

/** Apply a snapshot (open/reconnect) frame to a tab: full screen restore. */
export function applySnapshot(tab: TerminalTab, frame: TerminalSnapshotLike): TerminalTab {
  const { status, writable } = statusOfInfo(frame.info);
  return {
    ...tab,
    sessionId: frame.info.sessionId,
    title: titleOfInfo(frame.info),
    status,
    writable,
    sequence: frame.sequence,
    lines: boundLines(frame.lines),
    screen: frame.screen,
    totalLines: frame.totalLines,
    exitCode: frame.info.status.kind === "exited" ? frame.info.status.exitCode : undefined,
    signal: frame.info.status.kind === "exited" ? frame.info.status.signal : undefined,
    error: undefined,
  };
}

/**
 * Apply an incremental output frame: append the frame's lines, ignoring a
 * stale frame whose sequence is older than the tab's last observation.
 */
export function applyOutput(
  tab: TerminalTab,
  frame: TerminalOutputLike,
  maxLines = DEFAULT_MAX_TAB_LINES,
): TerminalTab {
  if (frame.sequence < tab.sequence) return tab;
  const incoming = frame.text.length > 0 ? frame.text.split("\n") : [];
  return {
    ...tab,
    sequence: frame.sequence,
    lines: boundLines([...tab.lines, ...incoming], maxLines),
    totalLines: frame.totalLines,
  };
}

/** Apply a state frame: metadata only (resize/close settle). */
export function applyState(tab: TerminalTab, frame: TerminalStateLike): TerminalTab {
  const { status, writable } = statusOfInfo(frame.info);
  return {
    ...tab,
    status,
    writable,
    exitCode: frame.info.status.kind === "exited" ? frame.info.status.exitCode : undefined,
    signal: frame.info.status.kind === "exited" ? frame.info.status.signal : undefined,
  };
}

/** Dispatch any PTY frame against a tab. */
export function applyFrame(tab: TerminalTab, frame: TerminalFrameLike): TerminalTab {
  switch (frame.type) {
    case "snapshot":
      return applySnapshot(tab, frame);
    case "output":
      return applyOutput(tab, frame);
    case "state":
      return applyState(tab, frame);
    default:
      return tab;
  }
}

/** Record a status transition and optional error on a tab. */
export function markStatus(
  tab: TerminalTab,
  status: TerminalTabStatus,
  error?: string,
): TerminalTab {
  const writable = status === "connected" ? tab.writable : false;
  return {
    ...tab,
    status,
    writable,
    ...(error === undefined ? {} : { error }),
  };
}

/**
 * Build a new local tab in the `creating` state before the server returns the
 * session snapshot. `id` is the local identity; `sessionId` starts null.
 */
export function creatingTab(id: string, title: string, createdAt = Date.now()): TerminalTab {
  return {
    id,
    sessionId: null,
    title,
    status: "creating",
    writable: false,
    sequence: 0,
    lines: [],
    screen: "",
    totalLines: 0,
    createdAt,
  };
}

/**
 * Whether a tab is the active, live terminal that should receive input.
 *
 * @param {Object} [tab] - the tab to test.
 * @return {boolean} whether the tab is live.
 */
export function isLive(tab: TerminalTab | undefined): tab is TerminalTab {
  return tab !== undefined && tab.writable && tab.sessionId !== null;
}
