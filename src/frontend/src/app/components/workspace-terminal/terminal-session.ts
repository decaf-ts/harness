/**
 * @module app/components/workspace-terminal/terminal-session
 * @description Pure session state helpers for the Workspace right-panel terminal.
 * @summary Owns the PTY owner resolution, snapshot line normalization, status derivation from
 * backend frames and the state transitions the {@link WorkspaceTerminalComponent} renders. No
 * Angular or DOM dependency so the rules stay unit-testable through the Angular test runner.
 */

/** Default PTY owner when the host has no active Workspace session. */
export const DEFAULT_PTY_OWNER = "default";

/** Delay between reconnect snapshot polls while a PTY session is running. */
export const TERMINAL_POLL_INTERVAL_MS = 700;

/** Status of one PTY process as reported by the backend `info.status`. */
export type TerminalPtyProcessStatus =
  | { kind: "running"; state: "running" }
  | {
      kind: "exited";
      state: "exited" | "failed";
      exitCode: number | null;
      signal?: string | null;
    };

/** Owner-visible metadata carried by PTY snapshot and state frames. */
export interface TerminalPtyInfo {
  /** Backend PTY session id. */
  sessionId: string;
  /** Session type reported by the PTY runtime. */
  type?: string;
  /** Optional human-readable session name. */
  name?: string;
  /** Optional process id. */
  pid?: number;
  /** Current process status. */
  status: TerminalPtyProcessStatus;
}

/** Complete rendered screen returned by the open and reconnect routes. */
export interface TerminalPtySnapshotFrame {
  /** Frame discriminator. */
  type: "snapshot";
  /** Monotonic screen revision used to skip unchanged polls. */
  sequence: number;
  /** Last rendered screen text reported by the runtime. */
  screen: string;
  /** Rendered screen lines; joined with CRLF before an emulator reset. */
  lines: readonly string[];
  /** Total scrollback line count reported by the runtime. */
  totalLines?: number;
  /** Session metadata and process status. */
  info: TerminalPtyInfo;
  /** Whether the backend accepts input for the session. */
  writable: boolean;
  /** Optional message of the day included by `open`. */
  motd?: string;
}

/** State frame returned by resize and close requests. */
export interface TerminalPtyStateFrame {
  /** Frame discriminator. */
  type: "state";
  /** Session metadata and process status. */
  info: TerminalPtyInfo;
  /** Whether the backend accepts input for the session. */
  writable: boolean;
}

/** Acknowledgement frame returned by input requests. */
export interface TerminalPtyAckFrame {
  /** Frame discriminator. */
  type: "ack";
  /** Session the input was written to. */
  sessionId: string;
  /** Whether the backend accepted the write. */
  accepted: boolean;
  /** Optional signal echoed by the runtime. */
  signal?: string;
  /** Optional target process group echoed by the runtime. */
  targetPgid?: number;
}

/** Render status of the terminal panel. */
export type TerminalSessionStatus =
  | "loading"
  | "connected"
  | "disconnected"
  | "exited"
  | "failed";

/** Reactive state of one panel terminal session. */
export interface TerminalSessionState {
  /** Current panel status. */
  status: TerminalSessionStatus;
  /** Backend PTY session id, or `null` before the open request resolves. */
  sessionId: string | null;
  /** Last applied screen sequence, or `-1` before the first snapshot. */
  sequence: number;
  /** Whether the emulator should accept stdin. */
  writable: boolean;
  /** Process exit code for an exited session, or `null` when unknown. */
  exitCode: number | null;
  /** Last transport failure message, or `null`. */
  error: string | null;
}

/** Transport seam used by the terminal panel to drive the PTY REST routes. */
export interface TerminalPtyTransport {
  /**
   * Open a new persistent PTY session for one owner.
   * @param {string} owner - PTY owner resolved from the Workspace session id.
   * @param {object} [request] - Optional spawn request body; sent as `{}` when absent.
   * @returns {Promise<TerminalPtySnapshotFrame>} Initial snapshot frame.
   */
  open(
    owner: string,
    request?: Record<string, unknown>
  ): Promise<TerminalPtySnapshotFrame>;
  /**
   * Read the current rendered screen of a session.
   * @param {string} owner - PTY owner.
   * @param {string} id - Backend PTY session id.
   * @returns {Promise<TerminalPtySnapshotFrame>} Current snapshot frame.
   */
  reconnect(owner: string, id: string): Promise<TerminalPtySnapshotFrame>;
  /**
   * Write raw input to a session.
   * @param {string} owner - PTY owner.
   * @param {string} id - Backend PTY session id.
   * @param {string} data - Raw bytes from the emulator data event.
   * @param {boolean} [submit] - Whether the backend appends a newline; defaults to `false`.
   * @returns {Promise<TerminalPtyAckFrame>} Acknowledgement frame.
   */
  input(
    owner: string,
    id: string,
    data: string,
    submit?: boolean
  ): Promise<TerminalPtyAckFrame>;
  /**
   * Resize the PTY screen grid.
   * @param {string} owner - PTY owner.
   * @param {string} id - Backend PTY session id.
   * @param {number} cols - Integer column count.
   * @param {number} rows - Integer row count.
   * @returns {Promise<TerminalPtyStateFrame>} State frame after the resize.
   */
  resize(
    owner: string,
    id: string,
    cols: number,
    rows: number
  ): Promise<TerminalPtyStateFrame>;
  /**
   * Close a session and terminate its process.
   * @param {string} owner - PTY owner.
   * @param {string} id - Backend PTY session id.
   * @returns {Promise<TerminalPtyStateFrame>} Exited state frame.
   */
  close(owner: string, id: string): Promise<TerminalPtyStateFrame>;
}

/**
 * @description Resolve the PTY owner for the panel
 * @summary Trims the Workspace session id and falls back to `"default"` when it is absent or
 * blank, matching `TerminalController.ownerOf`.
 * @param {string | null | undefined} sessionId - Active Workspace session id host input.
 * @return {string} The trimmed owner or `"default"`.
 * @function resolveOwner
 */
export function resolveOwner(sessionId: string | null | undefined): string {
  const trimmed = typeof sessionId === "string" ? sessionId.trim() : "";
  return trimmed.length > 0 ? trimmed : DEFAULT_PTY_OWNER;
}

/**
 * @description Join snapshot lines for the emulator reset
 * @summary `TerminalEmulatorComponent.reset` writes the screen verbatim into xterm without
 * inserting CR characters, so snapshot lines are joined with CRLF.
 * @param {readonly string[]} lines - Snapshot lines reported by the backend.
 * @return {string} Screen text with CRLF line endings.
 * @function snapshotScreen
 */
export function snapshotScreen(lines: readonly string[]): string {
  return lines.join("\r\n");
}

/**
 * @description Create the initial loading state of a terminal panel session
 * @return {TerminalSessionState} State with no session and read-only input.
 * @function createTerminalSessionState
 */
export function createTerminalSessionState(): TerminalSessionState {
  return {
    status: "loading",
    sessionId: null,
    sequence: -1,
    writable: false,
    exitCode: null,
    error: null,
  };
}

/**
 * @description Derive the panel status from a backend process status
 * @summary A running process maps to `connected`; an exited process with failed state maps to
 * `failed`; a normally exited process maps to `exited`.
 * @param {TerminalPtyProcessStatus} status - Process status from a snapshot or state frame.
 * @return {TerminalSessionStatus} Derived panel status.
 * @function sessionStatusOf
 */
export function sessionStatusOf(
  status: TerminalPtyProcessStatus
): TerminalSessionStatus {
  if (status.kind === "running") return "connected";
  return status.state === "failed" ? "failed" : "exited";
}

/**
 * @description Extract the exit code from a process status
 * @param {TerminalPtyProcessStatus} status - Process status from a snapshot or state frame.
 * @return {number | null} Exit code for an exited process, `null` while running or unknown.
 * @function exitCodeOf
 */
export function exitCodeOf(status: TerminalPtyProcessStatus): number | null {
  return status.kind === "exited" ? (status.exitCode ?? null) : null;
}

/**
 * @description Apply a snapshot frame to the panel state
 * @summary Clears any previous error and updates session id, sequence, writable flag, derived
 * status and exit code. An exited process always leaves the emulator read-only.
 * @param {TerminalSessionState} state - Current panel state.
 * @param {TerminalPtySnapshotFrame} frame - Snapshot frame returned by open or reconnect.
 * @return {TerminalSessionState} Next panel state.
 * @function applySnapshot
 */
export function applySnapshot(
  state: TerminalSessionState,
  frame: TerminalPtySnapshotFrame
): TerminalSessionState {
  const status = sessionStatusOf(frame.info.status);
  const running = frame.info.status.kind === "running";
  return {
    ...state,
    status,
    sessionId: frame.info.sessionId || state.sessionId,
    sequence: frame.sequence,
    writable: running ? frame.writable : false,
    exitCode: exitCodeOf(frame.info.status),
    error: null,
  };
}

/**
 * @description Apply a state frame to the panel state
 * @summary Updates status, writable flag and exit code from a resize or close state frame while
 * keeping the last snapshot sequence and session id.
 * @param {TerminalSessionState} state - Current panel state.
 * @param {TerminalPtyStateFrame} frame - State frame returned by resize or close.
 * @return {TerminalSessionState} Next panel state.
 * @function applyState
 */
export function applyState(
  state: TerminalSessionState,
  frame: TerminalPtyStateFrame
): TerminalSessionState {
  const status = sessionStatusOf(frame.info.status);
  const running = frame.info.status.kind === "running";
  return {
    ...state,
    status,
    sessionId: frame.info.sessionId || state.sessionId,
    writable: running ? frame.writable : false,
    exitCode: exitCodeOf(frame.info.status),
    error: null,
  };
}

/**
 * @description Mark the panel disconnected after a transport failure
 * @summary Keeps the last applied screen and session id, clears writable, and records the
 * failure message for the alert.
 * @param {TerminalSessionState} state - Current panel state.
 * @param {string} error - Failure detail shown to the user.
 * @return {TerminalSessionState} Disconnected panel state.
 * @function markDisconnected
 */
export function markDisconnected(
  state: TerminalSessionState,
  error: string
): TerminalSessionState {
  return {
    ...state,
    status: "disconnected",
    writable: false,
    error,
  };
}

/**
 * @description Decide whether a snapshot requires an emulator reset
 * @summary Compares the frame sequence, derived status and exit code against the last applied
 * state; unchanged polls keep the current emulator screen.
 * @param {TerminalSessionState} state - Current panel state.
 * @param {TerminalPtySnapshotFrame} frame - Snapshot frame returned by a reconnect poll.
 * @return {boolean} `true` when the sequence, status or exit code changed.
 * @function shouldResetEmulator
 */
export function shouldResetEmulator(
  state: TerminalSessionState,
  frame: TerminalPtySnapshotFrame
): boolean {
  const next = applySnapshot(state, frame);
  return (
    frame.sequence !== state.sequence ||
    next.status !== state.status ||
    next.exitCode !== state.exitCode
  );
}
