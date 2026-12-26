/**
 * @module harness-terminal/shared/live
 * @description Contracts of the live terminal routes, the updates item and the terminal tab settings.
 * @summary Shared by the server routes and the Angular client. Every live terminal has its own id (the
 * tab id minted by the page), lives in the server's in-memory table and sends its raw output as pieces
 * of the `Terminal` updates item of its page. This module declares the requests, responses and stream
 * events without any Node, Nest or Angular dependency.
 */
import type { Model } from "@decaf-ts/decorator-validation";
import { TERMINAL_DEFAULTS } from "./constants/defaults";
import type { TerminalSettings } from "./models/TerminalSettings";

/** Update item of the live terminals of one page; the item is the page client id. */
export const TERMINAL_UPDATES = "Terminal";

/**
 * @description Limits and defaults of the live terminal surface
 * @summary One value per tunable bound; the server environment overrides them through `TERMINAL__LIVE__*`.
 * @const TERMINAL_LIVE_LIMITS
 * @category Plugins
 * @memberOf module:harness-terminal
 */
export const TERMINAL_LIVE_LIMITS = TERMINAL_DEFAULTS.live;

/** Start of the id of the terminal in the bottom part of the page; the id of its workspace follows. */
export const BOTTOM_TERMINAL_PREFIX = "bottom.";

/**
 * @description Whether a terminal is the one of the bottom part of the page
 * @summary It belongs to its workspace and not to the conversation it was opened in: the end of a
 * conversation leaves it running and it takes none of the places of one.
 * @param {string} id - terminal id.
 * @returns {boolean} true for the terminal of the bottom part.
 */
export function isBottomTerminal(id: string): boolean {
  return id.startsWith(BOTTOM_TERMINAL_PREFIX);
}

/** Lifecycle state of one live terminal process. */
export type TerminalState =
  | "attached"
  | "parked"
  | "grace"
  | "exited"
  | "closed";

/** Whether a terminal belongs to the user or to the agent tools. */
export type TerminalKind = "user" | "agent";

/** Scope of a pinned terminal; `null` means not pinned. */
export type TerminalPinScope = "workspace" | "global";

/** Active agent wait shown on the terminal tab. */
export interface TerminalWaiting {
  /** Pattern the agent's `terminal_wait_for` is looking for. */
  needle: string;
  /** Epoch milliseconds when the wait started. */
  since: number;
}

/**
 * @description Owner-visible description of one live terminal
 * @summary Returned by attach and pin, and carried by every `list` stream event. It never carries the
 * raw transcript; output travels on `replay` and `data` stream events only.
 * @interface TerminalInfo
 * @category Plugins
 * @memberOf module:harness-terminal
 */
export interface TerminalInfo {
  /** Client-minted tab id, stable for the shell's lifetime. */
  id: string;
  /** Owner surface: the right-panel user tab or an agent terminal. */
  kind: TerminalKind;
  /** Display title: the agent's label, or the shell name for a user tab. */
  title: string;
  /** Command written after spawn for an agent terminal; empty otherwise. */
  command: string;
  /** Resolved shell executable. */
  shell: string;
  /** Display name derived from the shell executable. */
  shellName: string;
  /** Current lifecycle state. */
  state: TerminalState;
  /** Exit code once the program ended; `null` while running. */
  exitCode: number | null;
  /** Exit signal name once the program ended; `null` while running. */
  signal: string | null;
  /** Process id while the program runs. */
  pid?: number;
  /** Current column count of the process terminal. */
  cols: number;
  /** Current row count of the process terminal. */
  rows: number;
  /** Registered workspace the shell runs in, when known. */
  workspaceId: string | null;
  /** Durable session that owns the terminal, once known. */
  sessionId: string | null;
  /** Pin scope keeping the terminal listed in other sessions, or `null`. */
  pinned: TerminalPinScope | null;
  /** Active agent wait, or `null` when idle. */
  waiting: TerminalWaiting | null;
  /** Epoch milliseconds when the terminal was created. */
  createdAt: number;
}

/**
 * @description Availability of the native terminal backend
 * @summary Answer of `GET /terminal/status`. When `available` is `false`, `cause` describes the failed
 * load and `command` is the repair command the terminal notice offers to copy.
 * @interface TerminalStatus
 * @category Plugins
 * @memberOf module:harness-terminal
 */
export interface TerminalStatus {
  /** Whether a real terminal can be opened right now. */
  available: boolean;
  /** Resolved shell executable (useful even when unavailable). */
  shell: string;
  /** Display name of the resolved shell. */
  shellName: string;
  /** Failure description of the native module load, when unavailable. */
  cause?: string;
  /** Repair command for the failed native module, when unavailable. */
  command?: string;
}

/**
 * @description Flat settings document of the terminal plugin
 * @summary The fields of {@link TerminalSettings}: answer of `GET`/`PUT /terminal/settings` and payload of the `settings` stream event.
 * @typedef {object} TerminalSettingsData
 * @category Plugins
 * @memberOf module:harness-terminal
 */
export type TerminalSettingsData = Omit<TerminalSettings, keyof Model>;

/** Fields of {@link TerminalSettingsData} a `PUT /terminal/settings` may change. */
export type TerminalSettingsPatch = Partial<Omit<TerminalSettingsData, "id">>;

/** Body of `POST /terminal/live/:client/attach`. Extra fields such as `cwd` are ignored. */
export interface TerminalAttachRequest {
  /** Client-minted terminal id. */
  id: string;
  /** Registered workspace whose root becomes the folder. */
  workspaceId?: string;
  /** Durable session that owns the terminal; assigned only when it has none. */
  sessionId?: string;
  /** Initial columns; defaults to {@link TERMINAL_LIVE_LIMITS.cols.default}. */
  cols?: number;
  /** Initial rows; defaults to {@link TERMINAL_LIVE_LIMITS.rows.default}. */
  rows?: number;
}

/** Output kept for one terminal and its description, read without attaching a page to its shell. */
export interface TerminalTranscript {
  /** Terminal as the server describes it, including its state and exit code. */
  readonly info: TerminalInfo;
  /** Bounded raw transcript kept by the server. */
  readonly transcript: string;
}

/** Body of `POST /terminal/live/:client/watch`. */
export interface TerminalWatchRequest {
  /** Workspace whose sessions the page watches. */
  workspaceId?: string;
  /** Session whose terminals and guests the page watches. */
  sessionId?: string;
}

/** Body of `POST /terminal/live/:client/pin`. */
export interface TerminalPinRequest {
  /** Terminal id to pin or unpin. */
  id: string;
  /** Pin scope, or `null` to unpin. */
  scope: TerminalPinScope | null;
}

/** Answer of `POST /terminal/live/:client/skip-wait`. */
export interface TerminalSkipWaitResult {
  /** Number of active waits marked skipped. */
  skipped: number;
}

/** Answer of `POST /terminal/live/:client/resize`. */
export interface TerminalResizeResult {
  /** Columns actually applied after clamping. */
  cols: number;
  /** Rows actually applied after clamping. */
  rows: number;
}

/** First stream event: the stream is open and accepted commands. */
export interface TerminalReadyEvent {
  type: "ready";
  /** Client id the stream belongs to. */
  client: string;
}

/** Raw transcript of a terminal, sent on attach before any live `data` event of that attach. */
export interface TerminalReplayEvent {
  type: "replay";
  /** Terminal id. */
  id: string;
  /** Bounded raw transcript kept by the server (at most 1 MiB). */
  data: string;
}

/** Raw output chunk of a terminal. */
export interface TerminalDataEvent {
  type: "data";
  /** Terminal id. */
  id: string;
  /** Raw output bytes as received from the terminal. */
  data: string;
}

/** The program of a terminal ended. */
export interface TerminalExitEvent {
  type: "exit";
  /** Terminal id. */
  id: string;
  /** Exit code, when reported. */
  exitCode: number | null;
  /** Exit signal name, when killed by a signal. */
  signal: string | null;
}

/** Terminals visible to the page's watched scope after a change. */
export interface TerminalListEvent {
  type: "list";
  /** Terminals visible to the watched scope. */
  terminals: TerminalInfo[];
  /** Running terminals of the user one session may hold. */
  limit: number;
  /** Workspace of the watched scope, when set. */
  workspaceId?: string;
  /** Session of the watched scope, when set. */
  sessionId?: string;
}

/** The terminal settings changed. */
export interface TerminalSettingsEvent {
  type: "settings";
  /** Settings after the change. */
  settings: TerminalSettingsData;
}

/** Every event carried as a piece of the `Terminal` updates item of a page. */
export type TerminalStreamEvent =
  | TerminalReadyEvent
  | TerminalReplayEvent
  | TerminalDataEvent
  | TerminalExitEvent
  | TerminalListEvent
  | TerminalSettingsEvent;

/**
 * @description Callbacks and cancellation for the multiplexed terminal stream
 * @summary Passed to {@link TerminalPtyTransport.stream}; the client stops the
 * stream with `signal` and reconnects on its own.
 * @interface TerminalStreamOptions
 * @category Plugins
 * @memberOf module:harness-terminal
 */
export interface TerminalStreamOptions {
  /** Aborts the stream: it stops observing the item and settles. */
  signal: AbortSignal;
  /** Called for every piece of the item. */
  onEvent: (event: TerminalStreamEvent) => void;
  /** Called when the item is followed (the entry's `changed()`). */
  onOpen?: () => void;
  /** Called on a lost connection, with its reason. */
  onError?: (error: unknown) => void;
  /** Called when the stream ends without cancellation. */
  onClose?: () => void;
}
