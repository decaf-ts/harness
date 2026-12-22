/**
 * @module harness-terminal/ui/helpers/terminal-session
 * @description Pure session state helpers for the terminal panel.
 * @summary Owns the PTY owner resolution, snapshot line normalization, status derivation from
 * backend frames and the state transitions the {@link TerminalComponent} renders. No
 * Angular or DOM dependency so the rules stay unit-testable through the Angular test runner.
 */
import type {
  TerminalPtySnapshotFrame,
  TerminalPtyStateFrame,
  TerminalPtyStatus,
} from "../../shared/contracts";

/** Default PTY owner when the host has no active session. */
export const DEFAULT_PTY_OWNER = "default";

/** Delay between reconnect snapshot polls while a PTY session is running. */
export const TERMINAL_POLL_INTERVAL_MS = 700;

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

/**
 * @description Resolve the PTY owner for the panel
 * @summary Trims the host session id and falls back to `"default"` when it is absent or
 * blank, matching `TerminalController.ownerOf`.
 * @param {string | null | undefined} sessionId - Host session id host input.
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
 * @param {TerminalPtyStatus} status - Process status from a snapshot or state frame.
 * @return {TerminalSessionStatus} Derived panel status.
 * @function sessionStatusOf
 */
export function sessionStatusOf(
  status: TerminalPtyStatus
): TerminalSessionStatus {
  if (status.kind === "running") return "connected";
  return status.state === "failed" ? "failed" : "exited";
}

/**
 * @description Extract the exit code from a process status
 * @param {TerminalPtyStatus} status - Process status from a snapshot or state frame.
 * @return {number | null} Exit code for an exited process, `null` while running or unknown.
 * @function exitCodeOf
 */
export function exitCodeOf(status: TerminalPtyStatus): number | null {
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
