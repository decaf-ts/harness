/**
 * @module harness-browser/shared/protocol
 * @description Frame, event and command protocol types shared by the browser panel and backend.
 * @summary A browser view is addressed by its view id alone: its events travel as pieces of the
 * `BrowserView` updates item and commands go to `/browser/view/:viewId/:command`. The session is
 * an optional association carried in the item when a session is open; the panel works without it.
 */
import type { BrowserPermissionSetting } from "./permissions.js";

/** Viewer status shown by the panel. */
export type BrowserViewerStatus =
  | "connecting"
  | "live"
  | "reconnecting"
  | "lost"
  | "gone"
  | "no-chrome"
  | "launch-failed"
  | "unavailable"
  | "unauthorized";

/** Server state event. */
export interface IBrowserStateEvent {
  readonly t: "state";
  readonly url: string;
  readonly title: string;
  readonly loading: boolean;
  readonly canBack: boolean;
  readonly canForward: boolean;
}

/** One browser tab in the tab list event. */
export interface IBrowserTab {
  readonly id: string;
  readonly title: string;
  readonly url: string;
  readonly active: boolean;
}

/** Tab list event. */
export interface IBrowserTabsEvent {
  readonly t: "tabs";
  readonly tabs: readonly IBrowserTab[];
}

/** One tab of the browser of a session, as `GET /browser/sessions/:sessionId/tabs` lists it. */
export interface IBrowserSessionTab extends IBrowserTab {
  /** Whether it has no loaded page; it loads when it is selected. */
  readonly stopped: boolean;
}

/** Agent-busy event. */
export interface IBrowserAgentEvent {
  readonly t: "agent";
  readonly busy: boolean;
}

/** SSE frame event carrying one base64-encoded JPEG. */
export interface IBrowserFrameEvent {
  readonly t: "frame";
  readonly seq: number;
  readonly w: number;
  readonly h: number;
  readonly jpeg: string;
}

/** JS dialog event. */
export interface IBrowserDialogEvent {
  readonly t: "dialog";
  readonly kind: string;
  readonly message: string;
  readonly defaultPrompt?: string;
}

/** HTTP auth challenge event. */
export interface IBrowserAuthEvent {
  readonly t: "auth";
  readonly origin: string;
  readonly realm: string;
}

/** HTTP auth end event. */
export interface IBrowserAuthEndEvent {
  readonly t: "auth-end";
}

/** One native select option. */
export interface IBrowserSelectOption {
  readonly label: string;
  readonly value: string;
  readonly disabled: boolean;
}

/** Native select popup event. */
export interface IBrowserSelectEvent {
  readonly t: "select";
  readonly options: readonly IBrowserSelectOption[];
  readonly selected: string;
  readonly rect: { readonly x: number; readonly y: number; readonly width: number; readonly height: number };
}

/** CSS cursor event. */
export interface IBrowserCursorEvent {
  readonly t: "cursor";
  readonly cursor: string;
}

/** Inspection mode event. */
export interface IBrowserInspectEvent {
  readonly t: "inspect";
  readonly on: boolean;
}

/** One inspected page element. */
export interface IBrowserSelectionItem {
  readonly selector: string;
  readonly tag: string;
  readonly text: string;
  readonly html: string;
  readonly rect: { readonly x: number; readonly y: number; readonly width: number; readonly height: number };
  readonly styles: Readonly<Record<string, string>>;
}

/** Inspect pick event. */
export interface IBrowserInspectPickEvent {
  readonly t: "inspect-pick";
  readonly item: IBrowserSelectionItem;
}

/** One permission row state. */
export interface IBrowserPermRowState {
  readonly id: string;
  readonly setting: BrowserPermissionSetting;
  readonly supported: boolean;
}

/** Permission state event. */
export interface IBrowserPermStateEvent {
  readonly t: "perm-state";
  readonly origin: string;
  readonly shared: boolean;
  readonly insecure: boolean;
  readonly items: readonly IBrowserPermRowState[];
}

/** Pending permission ask event. */
export interface IBrowserPermAskEvent {
  readonly t: "perm-ask";
  readonly id: number;
  readonly origin: string;
  readonly permission: string;
}

/** Pending permission ask end event. */
export interface IBrowserPermAskEndEvent {
  readonly t: "perm-ask-end";
  readonly id: number;
}

/** Result of checking one Chrome candidate during discovery. */
export type BrowserCandidateOutcome = "unset" | "missing" | "not-executable" | "launch-failed" | "ok";

/** Family of places the discovery found (or looked for) a browser in. */
export type BrowserChromeSource =
  | "exec-path"
  | "externals"
  | "configured"
  | "env"
  | "system"
  | "playwright-cache"
  | "none";

/** One candidate checked by the Chrome discovery, in discovery order. */
export interface IBrowserSearchedCandidate {
  readonly source: BrowserChromeSource;
  /** Path that was checked, or the name of the key that is not set. */
  readonly candidate: string;
  readonly outcome: BrowserCandidateOutcome;
}

/** The build the in-app installer downloads for this platform. */
export interface IBrowserInstallDownload {
  readonly browser: string;
  readonly version: string;
  readonly url: string;
  /** Largest size, in bytes, the install may reach on disk. */
  readonly maxBytes: number;
}

/** Structured, secret-free payload of the no-chrome state. */
export interface IBrowserNoChromeInfo {
  readonly state: "no-chrome";
  readonly platform: string;
  readonly arch: string;
  readonly searched: readonly IBrowserSearchedCandidate[];
  readonly install: {
    /** Manual commands of the platform, unverified suggestions included. */
    readonly commands: readonly string[];
    readonly note: string;
    /** Absent when the platform has no downloadable build. */
    readonly download?: IBrowserInstallDownload;
  };
}

/** State of the in-app browser install job. */
export type BrowserInstallState =
  | "idle"
  | "downloading"
  | "extracting"
  | "verifying"
  | "installing-deps"
  | "ready"
  | "failed";

/** Failure code of the in-app browser install job. */
export type BrowserInstallFailureCode =
  | "install-failed"
  | "install-verify-failed"
  | "install-timeout"
  | "install-too-large"
  | "unsupported-platform";

/** Outcome of the Linux system-libraries step. */
export type BrowserInstallDepsStatus = "running" | "installed" | "declined" | "unavailable" | "failed";

/** Linux system-libraries step of the install job. */
export interface IBrowserInstallDeps {
  readonly status: BrowserInstallDepsStatus;
  /** Exact command the server runs through the system permission dialog. */
  readonly command?: string;
  /** Command the user can run in a terminal instead. */
  readonly manualCommand?: string;
}

/** Install job snapshot, also the payload of the `install` SSE event. */
export interface IBrowserInstallEvent {
  readonly t: "install";
  readonly state: BrowserInstallState;
  /** Download progress between 0 and 1, best effort. */
  readonly progress?: number;
  readonly error?: string;
  readonly code?: BrowserInstallFailureCode;
  readonly deps?: IBrowserInstallDeps;
}

/** Handlers a panel passes to an install feed. */
export interface IBrowserInstallFeedHandlers {
  /** Called for every install state change, the current one included. */
  onEvent(event: IBrowserInstallEvent): void;
  /** Called when a request or the stream fails. */
  onError?(message: string): void;
}

/** Transport of the in-app browser install used by the panel. */
export interface IBrowserInstallFeed {
  /** Asks the server to start the install, then follows its progress. */
  start(handlers: IBrowserInstallFeedHandlers): void;
  /** Asks the server to cancel the running install. */
  cancel(): void;
  /** Stops following the install without cancelling it. */
  close(): void;
}

/** Stream error event. */
export interface IBrowserErrorEvent {
  readonly t: "error";
  readonly code: string;
  readonly message?: string;
  /** Present when `code` is `no-chrome`. */
  readonly noChrome?: IBrowserNoChromeInfo;
}

/** Last event of a view stream: the view ended with this close code. */
export interface IBrowserCloseEvent {
  readonly t: "close";
  readonly code: number;
  readonly reason?: string;
  /** Present when the view closed because no browser was found. */
  readonly noChrome?: IBrowserNoChromeInfo;
}

/** Event carried by the view's updates item: a view event or the close that ends it. */
export type BrowserViewEvent = BrowserServerEvent | IBrowserCloseEvent;

/** Any server event pushed to the panel. */
export type BrowserServerEvent =
  | IBrowserStateEvent
  | IBrowserTabsEvent
  | IBrowserAgentEvent
  | IBrowserFrameEvent
  | IBrowserDialogEvent
  | IBrowserAuthEvent
  | IBrowserAuthEndEvent
  | IBrowserSelectEvent
  | IBrowserCursorEvent
  | IBrowserInspectEvent
  | IBrowserInspectPickEvent
  | IBrowserPermStateEvent
  | IBrowserPermAskEvent
  | IBrowserPermAskEndEvent
  | IBrowserErrorEvent;

/** Pointer button names accepted by the CDP input mapping. */
export type BrowserPointerButton = "left" | "middle" | "right" | "none";

/** Open command: attaches a view and sends its measured panel size. */
export interface IBrowserOpenCommand {
  readonly t: "open";
  readonly url: string;
  readonly w: number;
  readonly h: number;
  readonly dpr: number;
  readonly allowedLoopback?: string;
}

/** Navigation command. */
export interface IBrowserNavCommand {
  readonly t: "nav";
  readonly url: string;
}

/** Back command. */
export interface IBrowserBackCommand {
  readonly t: "back";
}

/** Forward command. */
export interface IBrowserForwardCommand {
  readonly t: "forward";
}

/** Reload command. */
export interface IBrowserReloadCommand {
  readonly t: "reload";
}

/** Panel resize command. */
export interface IBrowserResizeCommand {
  readonly t: "resize";
  readonly w: number;
  readonly h: number;
  readonly dpr: number;
  readonly fixed: boolean;
}

/** Tab selection command. */
export interface IBrowserTabSelectCommand {
  readonly t: "tab-select";
  readonly id: string;
}

/** New tab command. */
export interface IBrowserTabNewCommand {
  readonly t: "tab-new";
}

/** Close tab command. */
export interface IBrowserTabCloseCommand {
  readonly t: "tab-close";
  readonly id: string;
}

/** Live streaming pause/resume command. */
export interface IBrowserLiveCommand {
  readonly t: "live";
  readonly on: boolean;
}

/** Inspection toggle command. */
export interface IBrowserInspectCommand {
  readonly t: "inspect";
  readonly on: boolean;
}

/** Dialog answer command. */
export interface IBrowserDialogAnswerCommand {
  readonly t: "dialog-answer";
  readonly accept: boolean;
  readonly text?: string;
}

/** Auth answer command. */
export interface IBrowserAuthAnswerCommand {
  readonly t: "auth-answer";
  readonly username: string;
  readonly password: string;
}

/** Auth cancel command. */
export interface IBrowserAuthCancelCommand {
  readonly t: "auth-cancel";
}

/** Select answer command. */
export interface IBrowserSelectAnswerCommand {
  readonly t: "select-answer";
  readonly value: string;
}

/** Permission list request command. */
export interface IBrowserPermListCommand {
  readonly t: "perm-list";
}

/** Permission set command. */
export interface IBrowserPermSetCommand {
  readonly t: "perm-set";
  readonly id: string;
  readonly setting: BrowserPermissionSetting;
}

/** Permission reset command. */
export interface IBrowserPermResetCommand {
  readonly t: "perm-reset";
}

/** Permission ask answer command. */
export interface IBrowserPermAnswerCommand {
  readonly t: "perm-answer";
  readonly id: number;
  readonly allow: boolean;
}

/** Mouse input command. */
export interface IBrowserMouseCommand {
  readonly t: "mouse";
  readonly k: "move" | "down" | "up";
  readonly x: number;
  readonly y: number;
  readonly button: BrowserPointerButton;
  readonly buttons: number;
  readonly clicks: number;
  readonly mods: number;
}

/** Wheel input command. */
export interface IBrowserWheelCommand {
  readonly t: "wheel";
  readonly x: number;
  readonly y: number;
  readonly dx: number;
  readonly dy: number;
  readonly mods: number;
}

/** Key input command. */
export interface IBrowserKeyCommand {
  readonly t: "key";
  readonly k: "down" | "up";
  readonly key: string;
  readonly code: string;
  readonly mods: number;
}

/** Text input command (paste/IME). */
export interface IBrowserTextCommand {
  readonly t: "text";
  readonly text: string;
}

/** Any command sent from the panel to the backend. */
export type BrowserClientCommand =
  | IBrowserOpenCommand
  | IBrowserNavCommand
  | IBrowserBackCommand
  | IBrowserForwardCommand
  | IBrowserReloadCommand
  | IBrowserResizeCommand
  | IBrowserTabSelectCommand
  | IBrowserTabNewCommand
  | IBrowserTabCloseCommand
  | IBrowserLiveCommand
  | IBrowserInspectCommand
  | IBrowserDialogAnswerCommand
  | IBrowserAuthAnswerCommand
  | IBrowserAuthCancelCommand
  | IBrowserSelectAnswerCommand
  | IBrowserPermListCommand
  | IBrowserPermSetCommand
  | IBrowserPermResetCommand
  | IBrowserPermAnswerCommand
  | IBrowserMouseCommand
  | IBrowserWheelCommand
  | IBrowserKeyCommand
  | IBrowserTextCommand;

/** Parsed binary/SSE frame header and payload. */
export interface IBrowserFrameHeader {
  readonly seq: number;
  readonly w: number;
  readonly h: number;
  readonly jpeg: Uint8Array;
}

/** Permission data needed by protocol types. */
export type { BrowserPermissionSetting };

/** What the panel menu needs to know about the host. */
export interface IBrowserHostSettings {
  /** True while the browser runs without a visible window. */
  readonly headless: boolean;
  /** False on a host that cannot show a window. */
  readonly display: boolean;
}
