/**
 * @module harness-browser/ui/helpers/install-flow
 * @description What the no-chrome screen shows and does, without Angular.
 */
import type {
  BrowserInstallFailureCode,
  BrowserInstallState,
  IBrowserInstallEvent,
  IBrowserInstallFeed,
  IBrowserNoChromeInfo,
} from "../../shared/protocol.js";

/** Install steps in which the job is running. */
type RunningState = Exclude<BrowserInstallState, "idle" | "ready" | "failed">;

/** Translation key of each running step. */
const STATE_KEYS: Readonly<Record<RunningState, string>> = {
  downloading: "browser.install.state.downloading",
  extracting: "browser.install.state.extracting",
  verifying: "browser.install.state.verifying",
  "installing-deps": "browser.install.state.installingDeps",
};

/** Translation key of each failure; `request` is a request the server did not answer. */
const FAILURE_KEYS: Readonly<Record<BrowserInstallFailureCode | "request", string>> = {
  "install-failed": "browser.install.failure.failed",
  "install-verify-failed": "browser.install.failure.verify",
  "install-timeout": "browser.install.failure.timeout",
  "install-too-large": "browser.install.failure.tooLarge",
  "unsupported-platform": "browser.install.failure.unsupported",
  request: "browser.install.failure.request",
};

/** Values of the confirmation line. */
export type InstallConfirmation = Readonly<Record<"browser" | "version" | "host" | "size", string>>;

/** Everything the no-chrome screen shows. */
export interface IInstallView {
  /** What the download fetches; absent when the server has no build to download. */
  readonly confirmation?: InstallConfirmation;
  readonly running: boolean;
  /** Label of the download button. */
  readonly downloadKey: string;
  /** Label of the running step. */
  readonly statusKey?: string;
  /** Download progress in percent; absent when the step reports none. */
  readonly percent?: number;
  readonly failureKey?: string;
  /** Command of the system-libraries step: being run by the server, or left to the user. */
  readonly libraries?: { readonly command: string; readonly manual: boolean };
  /** Commands that install a browser by hand. */
  readonly commands: readonly string[];
}

/** Size in the largest unit that keeps it readable. */
function sizeLabel(bytes: number): string {
  const gib = bytes / 1024 ** 3;
  return gib >= 1 ? `${Number(gib.toFixed(1))} GB` : `${Math.round(bytes / 1024 ** 2)} MB`;
}

/**
 * @description Compute what the no-chrome screen shows.
 * @param {IBrowserNoChromeInfo} info - payload of the no-chrome state.
 * @param {IBrowserInstallEvent} event - state of the install job.
 * @returns {IInstallView} view model with translation keys and values.
 * @function installView
 */
export function installView(info: IBrowserNoChromeInfo, event: IBrowserInstallEvent): IInstallView {
  const { download, commands } = info.install;
  const { state, progress, code, deps } = event;
  const running = state !== "idle" && state !== "ready" && state !== "failed";
  const command = state === "installing-deps" ? deps?.command : state === "ready" ? deps?.manualCommand : undefined;
  return {
    ...(download === undefined
      ? {}
      : {
          confirmation: {
            browser: download.browser,
            version: download.version,
            host: new URL(download.url).host,
            size: sizeLabel(download.maxBytes),
          },
        }),
    running,
    downloadKey: state === "failed" ? "browser.retry" : "browser.install.download",
    ...(running ? { statusKey: STATE_KEYS[state] } : {}),
    ...(state === "downloading" && progress !== undefined ? { percent: Math.round(progress * 100) } : {}),
    ...(state === "failed" ? { failureKey: FAILURE_KEYS[code ?? "request"] } : {}),
    ...(command === undefined || deps?.status === "installed"
      ? {}
      : { libraries: { command, manual: state === "ready" } }),
    commands,
  };
}

/** Actions of the no-chrome screen. */
export interface IInstallFlow {
  /** Starts the download, or starts it again after a failure. */
  download(): void;
  /** Cancels the running step. */
  cancel(): void;
  /** Stops following the job; the server goes on with it. */
  dispose(): void;
}

/**
 * @description Drive one install through its feed.
 * @summary Nothing is requested before `download`. A finished install calls `onReady` once,
 * except when the system libraries are still missing: the browser cannot open then, so the
 * screen stays with the command to run.
 * @param {IBrowserInstallFeed} feed - transport.
 * @param {object} listeners - `onEvent` receives every state, `onReady` the end of a usable install.
 * @returns {IInstallFlow} actions of the screen.
 * @function createInstallFlow
 */
export function createInstallFlow(
  feed: IBrowserInstallFeed,
  listeners: { onEvent(event: IBrowserInstallEvent): void; onReady(): void }
): IInstallFlow {
  let running = false;
  const receive = (event: IBrowserInstallEvent): void => {
    if (!running) return;
    running = event.state !== "idle" && event.state !== "ready" && event.state !== "failed";
    if (!running) feed.close();
    listeners.onEvent(event);
    if (event.state === "ready" && event.deps?.manualCommand === undefined) listeners.onReady();
  };
  return {
    download(): void {
      if (running) return;
      running = true;
      listeners.onEvent({ t: "install", state: "downloading" });
      feed.start({ onEvent: receive, onError: () => receive({ t: "install", state: "failed" }) });
    },
    cancel(): void {
      if (running) feed.cancel();
    },
    dispose(): void {
      running = false;
      feed.close();
    },
  };
}
