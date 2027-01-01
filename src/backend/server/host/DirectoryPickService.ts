import "reflect-metadata";
import { spawn } from "node:child_process";
import { stat } from "node:fs/promises";
import { posix, win32 } from "node:path";
import { Service, service, type MaybeContextualArg } from "@decaf-ts/core";
import { remoteVisitorOf } from "@decaf-ts/harness-plugin-sdk/shared";
import { isLoopbackAddress } from "../auth/remote-method.guard";
import { childEnvironment } from "../../core/tools/childEnvironment";
import { HostError } from "./errors";
import { resolveExecutableOnPath } from "./open-in-app/resolver";

/** Names of the environment a graphical folder chooser needs, language included. */
const GUI_ENVIRONMENT_ALLOWLIST = [
  "DISPLAY",
  "WAYLAND_DISPLAY",
  "XAUTHORITY",
  "DBUS_SESSION_BUS_ADDRESS",
  "XDG_RUNTIME_DIR",
  "SYSTEMROOT",
  "WINDIR",
  "TEMP",
  "TMP",
  "HOME",
  "LANG",
  "LANGUAGE",
  "LC_ALL",
  "LC_CTYPE",
  "LC_MESSAGES",
] as const;

/** Environment variable that carries the start folder to the Windows chooser script as data. */
const PICK_START_ENV = "DCF_PICK_START";

const MAC_SCRIPT = `try
  set chosen to choose folder with prompt "Choose a folder"
on error number -128
  return ""
end try
return POSIX path of chosen`;

const MAC_SCRIPT_WITH_START = `on run argv
  try
    set chosen to choose folder with prompt "Choose a folder" default location (POSIX file (item 1 of argv))
  on error number -128
    return ""
  end try
  return POSIX path of chosen
end run`;

const MAC_FILE_SCRIPT = `try
  set chosen to choose file with prompt "Choose a file"
on error number -128
  return ""
end try
return POSIX path of chosen`;

const MAC_FILE_SCRIPT_WITH_START = `on run argv
  try
    set chosen to choose file with prompt "Choose a file" default location (POSIX file (item 1 of argv))
  on error number -128
    return ""
  end try
  return POSIX path of chosen
end run`;

const WINDOWS_SCRIPT = [
  "[Console]::OutputEncoding = [System.Text.Encoding]::UTF8",
  "Add-Type -AssemblyName System.Windows.Forms",
  "$d = New-Object System.Windows.Forms.FolderBrowserDialog",
  `if ($env:${PICK_START_ENV}) { $d.SelectedPath = $env:${PICK_START_ENV} }`,
  "if ($d.ShowDialog() -eq [System.Windows.Forms.DialogResult]::OK) { [Console]::Out.Write($d.SelectedPath) }",
].join("; ");

const WINDOWS_FILE_SCRIPT = [
  "[Console]::OutputEncoding = [System.Text.Encoding]::UTF8",
  "Add-Type -AssemblyName System.Windows.Forms",
  "$d = New-Object System.Windows.Forms.OpenFileDialog",
  `if ($env:${PICK_START_ENV}) { $d.InitialDirectory = $env:${PICK_START_ENV} }`,
  "if ($d.ShowDialog() -eq [System.Windows.Forms.DialogResult]::OK) { [Console]::Out.Write($d.FileName) }",
].join("; ");

/** What the graphical chooser selects: a folder (default) or a file. */
export type DirectoryPickKind = "folder" | "file";

/**
 * @description Read the optional kind of a chooser request
 * @summary An absent or blank kind is `folder`; any other value than `folder`
 * or `file` is refused with `400`.
 * @param {unknown} value - the raw `kind` query or body value.
 * @return {DirectoryPickKind} the accepted kind.
 * @function parseDirectoryPickKind
 * @category Server
 */
export function parseDirectoryPickKind(value: unknown): DirectoryPickKind {
  if (value === undefined || value === null || value === "") return "folder";
  if (value === "folder" || value === "file") return value;
  throw new HostError(
    "HOST_BAD_REQUEST",
    "The chooser kind must be folder or file"
  );
}

/** One graphical chooser program and its fixed arguments. */
export interface DirectoryPickerPlan {
  /** Absolute program path resolved on the computer. */
  readonly command: string;
  /** Argument array passed to `spawn`; never read by a shell. */
  readonly args: readonly string[];
  /** Start folder passed as data (environment variable on Windows, argument elsewhere). */
  readonly startPath?: string;
  /** Source environment the child keeps only the window variables from. */
  readonly source: NodeJS.ProcessEnv;
}

/** Exit status and standard output of one chooser run. */
export interface DirectoryPickerOutcome {
  /** Exit code of the chooser, or `null` when it ended by a signal. */
  readonly code: number | null;
  /** Text printed by the chooser (the chosen folder, when accepted). */
  readonly stdout: string;
}

/** Runner of one chooser program; replaceable in tests. */
export type DirectoryPickerRun = (
  plan: DirectoryPickerPlan,
  signal: AbortSignal
) => Promise<DirectoryPickerOutcome>;

/** Options that override the computer probes of the service. */
export interface DirectoryPickerOptions {
  readonly platform?: NodeJS.Platform;
  readonly env?: Readonly<Record<string, string | undefined>>;
  readonly resolveExecutable?: (name: string) => Promise<string | null>;
  readonly isDirectory?: (path: string) => Promise<boolean>;
  readonly isFile?: (path: string) => Promise<boolean>;
  readonly run?: DirectoryPickerRun;
}

/** Request facts the local-person rule reads; the remote entry marks `headers`. */
export interface PickCallerRequest {
  readonly headers?: Record<string | symbol, unknown>;
  readonly socket?: { readonly remoteAddress?: string };
}

/** Abort callbacks of the folder choosers that are open in this process. */
const openPickers = new Set<() => void>();

/**
 * @description Whether a request comes from a person at this computer
 * @summary A remote device (any access) is refused, even when the server
 * presents it as the local peer for the other local-only rules; a caller whose
 * socket address is not loopback is refused too. The visitor mark is read from
 * the headers, so only the remote entry can set it.
 * @param {PickCallerRequest | undefined} request - the request to judge.
 * @return {boolean} `true` for a local caller without a remote visitor mark.
 * @function isLocalPersonRequest
 * @category Server
 */
export function isLocalPersonRequest(
  request: PickCallerRequest | undefined
): boolean {
  if (!request) return false;
  if (remoteVisitorOf(request) !== undefined) return false;
  return isLoopbackAddress(request.socket?.remoteAddress);
}

/**
 * @description End every folder chooser open in this process
 * @summary Called when the server stops; a chooser that is still waiting is
 * aborted so the request settles and the child program ends.
 * @return {void}
 * @function endDirectoryPickers
 * @category Server
 */
export function endDirectoryPickers(): void {
  for (const stop of [...openPickers]) stop();
}

function isAbsoluteFor(path: string, platform: NodeJS.Platform): boolean {
  return (platform === "win32" ? win32 : posix).isAbsolute(path);
}

function resolveFor(path: string, platform: NodeJS.Platform): string {
  return (platform === "win32" ? win32 : posix).resolve(path);
}

async function defaultIsDirectory(path: string): Promise<boolean> {
  try {
    return (await stat(path)).isDirectory();
  } catch {
    return false;
  }
}

async function defaultIsFile(path: string): Promise<boolean> {
  try {
    return (await stat(path)).isFile();
  } catch {
    return false;
  }
}

/**
 * @description Graphical folder or file chooser of the operating system
 * @summary Opens the chooser window of the computer on the request of the
 * person sitting at it: on Linux `zenity` or else `kdialog`, only with a
 * graphical session; on macOS `osascript`; on Windows PowerShell
 * `FolderBrowserDialog` or `OpenFileDialog` for a file. Programs are resolved
 * like open-in-app and spawned with an argument array and a filtered
 * environment; the start folder is an existing absolute directory (a file
 * start of a file chooser uses its folder) and travels as data. One chooser
 * runs at a time (`409` for a second); it ends when its request is dropped and
 * when the server stops. The answer is validated as an existing folder, or an
 * existing file for the `file` kind.
 * @class DirectoryPickerService
 * @extends Service
 * @category Server
 */
@service("harness-host-directory-pick")
export class DirectoryPickerService extends Service {
  private options: DirectoryPickerOptions = {};
  private active = false;

  constructor() {
    super();
  }

  /**
   * @description Override the computer probes and runner of the service
   * @param {DirectoryPickerOptions} options - platform, environment, executable
   * resolution, directory probe and chooser runner.
   * @return {DirectoryPickerService} this service, for chaining.
   * @method
   */
  configure(options: DirectoryPickerOptions): DirectoryPickerService {
    this.options = { ...this.options, ...options };
    return this;
  }

  /**
   * @description Restore the real computer probes
   * @return {DirectoryPickerService} this service, for chaining.
   * @method
   */
  reset(): DirectoryPickerService {
    this.options = {};
    return this;
  }

  private platform(): NodeJS.Platform {
    return this.options.platform ?? process.platform;
  }

  private environment(): Readonly<Record<string, string | undefined>> {
    return this.options.env ?? process.env;
  }

  private async resolve(name: string): Promise<string | null> {
    if (this.options.resolveExecutable) {
      return this.options.resolveExecutable(name);
    }
    return resolveExecutableOnPath(name, this.platform(), this.environment());
  }

  private async isDirectory(path: string): Promise<boolean> {
    return (this.options.isDirectory ?? defaultIsDirectory)(path);
  }

  private async isFile(path: string): Promise<boolean> {
    return (this.options.isFile ?? defaultIsFile)(path);
  }

  private async plan(
    kind: DirectoryPickKind,
    startPath?: string
  ): Promise<DirectoryPickerPlan | null> {
    const platform = this.platform();
    const env = this.environment();
    const source = env as NodeJS.ProcessEnv;
    const file = kind === "file";
    if (platform === "linux") {
      if (!env.DISPLAY && !env.WAYLAND_DISPLAY) return null;
      const zenity = await this.resolve("zenity");
      if (zenity) {
        const directory = startPath
          ? startPath.endsWith("/")
            ? startPath
            : `${startPath}/`
          : undefined;
        return {
          command: zenity,
          args: [
            "--file-selection",
            ...(file ? [] : ["--directory"]),
            ...(directory ? [`--filename=${directory}`] : []),
          ],
          ...(startPath === undefined ? {} : { startPath }),
          source,
        };
      }
      const kdialog = await this.resolve("kdialog");
      if (kdialog) {
        return {
          command: kdialog,
          args: [
            file ? "--getopenfilename" : "--getexistingdirectory",
            ...(startPath ? [startPath] : []),
          ],
          ...(startPath === undefined ? {} : { startPath }),
          source,
        };
      }
      return null;
    }
    if (platform === "darwin") {
      const osascript = await this.resolve("osascript");
      if (!osascript) return null;
      const script = file
        ? startPath
          ? MAC_FILE_SCRIPT_WITH_START
          : MAC_FILE_SCRIPT
        : startPath
          ? MAC_SCRIPT_WITH_START
          : MAC_SCRIPT;
      return {
        command: osascript,
        args: ["-e", script, ...(startPath ? [startPath] : [])],
        ...(startPath === undefined ? {} : { startPath }),
        source,
      };
    }
    if (platform === "win32") {
      const powershell =
        (await this.resolve("powershell")) ?? (await this.resolve("pwsh"));
      if (!powershell) return null;
      return {
        command: powershell,
        args: ["-NoProfile", "-STA", "-Command", file ? WINDOWS_FILE_SCRIPT : WINDOWS_SCRIPT],
        ...(startPath === undefined ? {} : { startPath }),
        source,
      };
    }
    return null;
  }

  /**
   * @description Whether a graphical folder or file chooser can be opened on this computer
   * @summary A graphical session and the chooser program of the platform must
   * exist. The person calling it decides separately whether the caller is local.
   * @param {DirectoryPickKind} [kind="folder"] - what the chooser selects.
   * @param {...MaybeContextualArg<any>} args - trailing decaf context arguments.
   * @return {Promise<boolean>} `true` when a chooser is available.
   * @method
   */
  async available(
    kind: DirectoryPickKind = "folder",
    ...args: MaybeContextualArg<any>
  ): Promise<boolean> {
    const { log } = this.logCtx(args, this.available);
    const plan = await this.plan(kind);
    log.debug("Checked the chooser availability", {
      kind,
      available: plan !== null,
      platform: this.platform(),
    });
    return plan !== null;
  }

  /**
   * @description Open the folder or file chooser of the computer and wait for its answer
   * @summary A second chooser while one runs is refused with `409`. An absent
   * or invalid start folder is refused with `400`; for the `file` kind an
   * existing absolute file start uses its folder. A cancelled chooser or a
   * dropped request answers `{ path: null }`; an answer that is not an existing
   * absolute folder (or file for the `file` kind) also answers `null`.
   * @param {DirectoryPickKind} [kind="folder"] - what the chooser selects.
   * @param {string | undefined} startPath - optional existing absolute folder to open at.
   * @param {AbortSignal} signal - aborts the chooser when its request is dropped.
   * @param {...MaybeContextualArg<any>} args - trailing decaf context arguments.
   * @return {Promise<{ path: string | null }>} chosen folder or file, or `null` when cancelled.
   * @method
   */
  async pick(
    kind: DirectoryPickKind = "folder",
    startPath: string | undefined,
    signal: AbortSignal | undefined,
    ...args: MaybeContextualArg<any>
  ): Promise<{ path: string | null }> {
    const { log } = this.logCtx(args, this.pick);
    const platform = this.platform();
    const noun = kind === "file" ? "file" : "folder";
    let start: string | undefined;
    const requested = typeof startPath === "string" ? startPath.trim() : "";
    if (requested) {
      const target = isAbsoluteFor(requested, platform)
        ? resolveFor(requested, platform)
        : "";
      if (kind === "file") {
        if (target && (await this.isDirectory(target))) start = target;
        else if (target && (await this.isFile(target))) {
          start = (platform === "win32" ? win32 : posix).dirname(target);
        }
      } else if (target && (await this.isDirectory(target))) {
        start = target;
      }
      if (!start) {
        throw new HostError(
          "HOST_BAD_REQUEST",
          kind === "file"
            ? "The file chooser start path must be an existing absolute folder or file"
            : "The folder chooser start path must be an existing absolute directory"
        );
      }
    }
    if (signal?.aborted) return { path: null };
    if (this.active) {
      throw new HostError(
        "HOST_CONFLICT",
        `Another ${noun} chooser is already open`
      );
    }
    this.active = true;
    const controller = new AbortController();
    const abort = (): void => controller.abort();
    const stop = (): void => controller.abort();
    try {
      const plan = await this.plan(kind, start);
      if (!plan) {
        throw new HostError(
          "HOST_UNAVAILABLE",
          `No ${noun} chooser is available on this computer`
        );
      }
      if (signal) {
        if (signal.aborted) controller.abort();
        else signal.addEventListener("abort", abort, { once: true });
      }
      openPickers.add(stop);
      const run =
        this.options.run ??
        ((chosenPlan: DirectoryPickerPlan, runSignal: AbortSignal) =>
          this.spawnPicker(chosenPlan, runSignal));
      const runPromise = run(plan, controller.signal);
      const aborted = new Promise<undefined>((resolveAborted) => {
        if (controller.signal.aborted) {
          resolveAborted(undefined);
          return;
        }
        controller.signal.addEventListener(
          "abort",
          () => resolveAborted(undefined),
          { once: true }
        );
      });
      const settled = await Promise.race([
        runPromise.then(
          (outcome) => ({ outcome }),
          (failure: unknown) => ({ failure })
        ),
        aborted.then(() => undefined),
      ]);
      if (settled === undefined || controller.signal.aborted) {
        void runPromise.catch(() => undefined);
        return { path: null };
      }
      if ("failure" in settled) throw settled.failure;
      const outcome = settled.outcome;
      if (outcome.code === 1) return { path: null };
      if (outcome.code !== 0) {
        throw new HostError(
          "HOST_OPEN_FAILED",
          `The ${noun} chooser failed with exit code ${outcome.code ?? "unknown"}`
        );
      }
      const chosen = outcome.stdout.replace(/\r?\n$/, "");
      if (!chosen || !isAbsoluteFor(chosen, platform)) {
        return { path: null };
      }
      const canonical = resolveFor(chosen, platform);
      const valid =
        kind === "file"
          ? await this.isFile(canonical)
          : await this.isDirectory(canonical);
      if (!valid) return { path: null };
      log.info(`Chose a ${noun} with the host chooser`, { platform });
      return { path: canonical };
    } finally {
      openPickers.delete(stop);
      signal?.removeEventListener("abort", abort);
      this.active = false;
    }
  }

  /** Starts the chooser program and reads the folder it prints. */
  private spawnPicker(
    plan: DirectoryPickerPlan,
    signal: AbortSignal
  ): Promise<DirectoryPickerOutcome> {
    const env = childEnvironment(
      plan.startPath ? { [PICK_START_ENV]: plan.startPath } : {},
      {
        source: plan.source,
        allowlist: GUI_ENVIRONMENT_ALLOWLIST,
        filter: [],
      }
    );
    return new Promise<DirectoryPickerOutcome>(
      (resolvePromise, rejectPromise) => {
        const child = spawn(plan.command, [...plan.args], {
          env,
          stdio: ["ignore", "pipe", "ignore"],
          windowsHide: false,
        });
        let stdout = "";
        let settled = false;
        const settle = (
          error: HostError | null,
          outcome: DirectoryPickerOutcome
        ): void => {
          if (settled) return;
          settled = true;
          signal.removeEventListener("abort", onAbort);
          if (error) rejectPromise(error);
          else resolvePromise(outcome);
        };
        const onAbort = (): void => {
          try {
            child.kill();
          } catch {
            // already gone
          }
          settle(null, { code: 1, stdout: "" });
        };
        if (signal.aborted) {
          onAbort();
          return;
        }
        signal.addEventListener("abort", onAbort, { once: true });
        child.stdout?.setEncoding("utf8");
        child.stdout?.on("data", (chunk: string) => {
          if (stdout.length < 4096) stdout += chunk;
        });
        child.once("error", (error: Error) => {
          settle(
            new HostError(
              "HOST_OPEN_FAILED",
              `Failed to open the chooser: ${error.message}`
            ),
            { code: null, stdout: "" }
          );
        });
        child.once("close", (code: number | null) => {
          settle(null, { code, stdout });
        });
      }
    );
  }
}
