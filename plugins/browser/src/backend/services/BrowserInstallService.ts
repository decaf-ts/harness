/**
 * @module harness-browser/backend/services/BrowserInstallService
 * @description In-app download of the browser the plugin drives.
 */
import "reflect-metadata";
import { execFile } from "node:child_process";
import { existsSync, readdirSync } from "node:fs";
import { mkdir, readdir, readFile, rm, stat } from "node:fs/promises";
import { join } from "node:path";
import { type MaybeContextualArg, Service, service } from "@decaf-ts/core";
import { BrowserError, BrowserInstallError } from "../../shared/errors.js";
import type { IBrowserInstallDeps, IBrowserInstallEvent } from "../../shared/protocol.js";
import type { IBrowserConfig } from "../config.js";
import type { IChromeProbe } from "../browser/chrome-probe.js";
import { untilAborted } from "../browser/lifetime.js";
import { withContext } from "../context.js";
import type { IChromeInstaller } from "../install/installer.js";
import type { IChromePrivilegeRunner } from "../install/privilege-runner.js";
import {
  answersVersionFlag,
  CHROMIUM_VERSION,
  INSTALLATION_MARKER,
  chromeBuild,
  externalsBuildDir,
  installedBuilds,
  linuxDepsPlan,
  missesSharedLibrary,
  normalizeArch,
} from "../platform.js";

/** Longest duration of one version check, in ms. */
export const VERSION_TIMEOUT_MS = 10_000;

/** Time between two measures of the install folder, in ms. */
const SIZE_SAMPLE_MS = 1_000;

/** Result of running the installed browser once. */
export interface IVersionCheck {
  /** Version it reported; absent when it did not run. */
  readonly version?: string;
  /** What it printed. */
  readonly output: string;
}

/** Collaborators of the install job. */
export interface IBrowserInstallOptions {
  readonly config: IBrowserConfig;
  readonly installer: IChromeInstaller;
  readonly privilege: IChromePrivilegeRunner;
  /** The browser discovery: what it already finds needs no download. */
  readonly chrome: { resolve(): Promise<{ chrome?: unknown }>; invalidate(): void };
  /** Launch check, for the systems where the browser does not answer `--version`. */
  readonly probe: IChromeProbe;
  /** Playwright CLI, run as root for the Linux libraries. */
  readonly cli: string;
  readonly platform?: string;
  readonly arch?: string;
  readonly checkVersion?: (executable: string) => Promise<IVersionCheck>;
  /** Contents of `/etc/os-release`, when there is one. */
  readonly osRelease?: () => Promise<string | undefined>;
}

/** Answer of an install request. */
export interface IBrowserInstallStart {
  /** Whether this request started the job. */
  readonly started: boolean;
  readonly event: IBrowserInstallEvent;
}

/** Collaborators with the machine they work for. */
type InstallHost = IBrowserInstallOptions & { platform: string; arch: string };

/** One install request, from the search for a browser to the end of the download. */
interface IInstallJob {
  readonly host: InstallHost;
  /** Folder of the browser version. */
  readonly directory: string;
  /** Ends the whole job. */
  readonly abort: AbortController;
  /** Ends the root step only. */
  privilege?: AbortController;
  /** Settles when it is known whether a download is needed. */
  decided: Promise<boolean>;
  done: Promise<void>;
}

const IDLE: IBrowserInstallEvent = { t: "install", state: "idle" };

/** Runs `<executable> --version` without a shell. */
function runVersion(executable: string): Promise<IVersionCheck> {
  return new Promise((resolve) => {
    execFile(executable, ["--version"], { timeout: VERSION_TIMEOUT_MS, windowsHide: true }, (error, stdout, stderr) => {
      const version = /\d+(\.\d+){3}/.exec(stdout)?.[0];
      resolve({ output: `${stdout}${stderr}`, ...(error !== null || version === undefined ? {} : { version }) });
    });
  });
}

/** Bytes a folder takes. A file that disappears meanwhile counts as nothing. */
async function sizeOf(directory: string): Promise<number> {
  const entries = await readdir(directory, { recursive: true, withFileTypes: true }).catch(() => []);
  const sizes = await Promise.all(
    entries
      .filter((entry) => entry.isFile())
      .map((entry) =>
        stat(join(entry.parentPath, entry.name)).then(
          ({ size }) => size,
          () => 0
        )
      )
  );
  return sizes.reduce((total, size) => total + size, 0);
}

/**
 * @description The single install job of the server.
 * @summary Registered as `harness-browser-install`. It downloads the portable build into the
 * externals folder, checks that it runs, and on Linux tries to install the system libraries it
 * misses. The browser stays installed when that last step does not succeed: the panel then shows
 * the command to run by hand. A failed or cancelled download leaves nothing behind, except a
 * complete build that was there before it.
 * @class BrowserInstallService
 * @extends Service
 * @category Plugins
 */
@service("harness-browser-install")
export class BrowserInstallService extends Service {
  private options: IBrowserInstallOptions | undefined;
  /** Set when the plugin stops: no job starts until the next {@link configure}. */
  private stopped = false;
  private event: IBrowserInstallEvent = IDLE;
  private job: IInstallJob | undefined;
  /** Followers of the job, each with what to do when the service stops. */
  private readonly listeners = new Map<(event: IBrowserInstallEvent) => void, (() => void) | undefined>();

  constructor() {
    super();
  }

  /**
   * @description Set the collaborators and forget the last job.
   * @param {IBrowserInstallOptions} options - collaborators.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   */
  configure(options: IBrowserInstallOptions, ...args: MaybeContextualArg<any>): void {
    this.logCtx(withContext(args), this.configure).log.debug("Configured the browser install");
    this.job?.abort.abort();
    this.options = options;
    this.stopped = false;
    this.event = IDLE;
    this.job = undefined;
    this.releaseListeners();
  }

  /** The job as it is now. */
  get current(): IBrowserInstallEvent {
    return this.event;
  }

  /**
   * @description Follow the job, starting with its current state.
   * @param {Function} listener - called with every change.
   * @param {Function} [onEnd] - called when the service stops, so that the follower ends too.
   * @returns {Function} disposer.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   */
  subscribe(listener: (event: IBrowserInstallEvent) => void, onEnd?: () => void, ...args: MaybeContextualArg<any>): () => void {
    this.logCtx(withContext(args), this.subscribe).log.silly("Following the install");
    this.listeners.set(listener, onEnd);
    listener(this.event);
    return () => {
      this.listeners.delete(listener);
    };
  }

  /**
   * @description Start the install, unless one runs or the server already has a browser.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<IBrowserInstallStart>} whether it started, and the state.
   * @throws {BrowserInstallError} `unsupported-platform` when no build exists for this machine.
   */
  async start(...args: MaybeContextualArg<any>): Promise<IBrowserInstallStart> {
    const { log } = (await this.logCtx(args, "start", true)).for(this.start);
    if (this.job !== undefined) {
      // A request that arrives while the first one looks for a browser waits for its answer.
      await this.job.decided;
      return { started: false, event: this.event };
    }
    const host = this.host();
    const { platform, arch, config } = host;
    if (chromeBuild(platform, arch) === undefined) {
      throw new BrowserInstallError("unsupported-platform", `No browser build exists for ${platform} ${arch}`);
    }
    // The job exists before the search, so that a cancel or the end of the plugin finds it.
    const directory = externalsBuildDir(config.externalsDir, platform, arch, CHROMIUM_VERSION);
    const abort = new AbortController();
    const job: IInstallJob = {
      host,
      directory,
      abort,
      decided: this.decide(host, abort.signal),
      done: Promise.resolve(),
    };
    this.job = job;
    job.done = job.decided
      .then((needed) => (needed ? this.run(job) : undefined))
      .catch(() => undefined)
      .finally(() => {
        if (this.job === job) this.job = undefined;
        const { state, code, deps } = this.event;
        log.info("The browser install ended", { state, code, deps: deps?.status });
      });
    const started = await job.decided;
    return { started, event: this.event };
  }

  /**
   * @description Cancel the install; during the root step only that step is cancelled.
   * @returns {Promise<IBrowserInstallEvent>} the state once nothing of what was cancelled is left.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   */
  async cancel(...args: MaybeContextualArg<any>): Promise<IBrowserInstallEvent> {
    const { job } = this;
    if (job === undefined) return this.event;
    if (job.privilege !== undefined) job.privilege.abort();
    else job.abort.abort();
    // Aborted first: nothing waits for a log context before a cancel takes effect.
    const { log } = (await this.logCtx(args, "cancel", true)).for(this.cancel);
    log.info("Cancelling the browser install");
    await job.done;
    return this.event;
  }

  /**
   * Stops the job and its followers with the plugin.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   */
  async dispose(...args: MaybeContextualArg<any>): Promise<void> {
    const { job } = this;
    this.stopped = true;
    job?.privilege?.abort();
    job?.abort.abort();
    const { log } = (await this.logCtx(args, "dispose", true)).for(this.dispose);
    log.debug("Stopping the browser install");
    await job?.done;
    this.releaseListeners();
  }

  private releaseListeners(): void {
    const ends = [...this.listeners.values()];
    this.listeners.clear();
    for (const end of ends) end?.();
  }

  private host(): InstallHost {
    if (this.options === undefined || this.stopped) throw new BrowserError("The browser install is not available");
    const { platform = process.platform, arch = process.arch } = this.options;
    return { ...this.options, platform, arch: normalizeArch(arch) };
  }

  /**
   * Tells whether a download is needed, and says so to the followers: `downloading` when it is,
   * `ready` when a browser is there. A cancelled search changes nothing.
   */
  private async decide(host: InstallHost, signal: AbortSignal): Promise<boolean> {
    // A finished install counts even when its libraries are missing.
    const installed = this.event.state === "ready" && this.executable(host) !== undefined;
    let found: { chrome?: unknown };
    try {
      found = installed ? { chrome: true } : await untilAborted(host.chrome.resolve(), signal);
    } catch (error) {
      if (signal.aborted) return false;
      throw error;
    }
    // The cancel or the end of the plugin may have come while the search answered.
    if (signal.aborted) return false;
    if (found.chrome === undefined) this.emit({ t: "install", state: "downloading", progress: 0 });
    else if (this.event.state !== "ready") this.emit({ t: "install", state: "ready" });
    return found.chrome === undefined;
  }

  /** Executable of the complete build, when there is one. */
  private executable({ platform, arch, config }: InstallHost): string | undefined {
    const directory = externalsBuildDir(config.externalsDir, platform, arch, CHROMIUM_VERSION);
    const fs = { list: (path: string) => (existsSync(path) ? readdirSync(path) : []), exists: existsSync };
    return installedBuilds(directory, platform, arch, fs).find((path) => existsSync(path));
  }

  private emit(event: IBrowserInstallEvent): void {
    this.event = event;
    for (const listener of [...this.listeners.keys()]) listener(event);
  }

  private async run(job: IInstallJob): Promise<void> {
    const { host, directory } = job;
    // For example a build that waits for its Linux libraries: a new install must not cost it.
    const complete = this.executable(host) !== undefined;
    try {
      const deps = await this.download(job);
      // The discovery must look again, or it would keep answering that there is no browser.
      host.chrome.invalidate();
      this.emit({ t: "install", state: "ready", ...(deps === undefined ? {} : { deps }) });
    } catch (error) {
      const { failure, detail } =
        error instanceof BrowserInstallError ? error : new BrowserInstallError("install-failed", "The install failed");
      const cancelled = job.abort.signal.aborted;
      const broken = !cancelled && failure === "install-verify-failed";
      await (complete && !broken ? removeUnfinished(directory) : removeAll(directory)).catch(() => undefined);
      this.emit(cancelled ? IDLE : { t: "install", state: "failed", code: failure, error: detail });
    }
  }

  /** Downloads and checks the build; returns how the Linux libraries step ended, if it ran. */
  private async download(job: IInstallJob): Promise<IBrowserInstallDeps | undefined> {
    const { host, directory } = job;
    const { config, installer } = host;
    // The marker is written last: without it, what is there comes from an interrupted install.
    if (this.executable(host) === undefined) await removeAll(directory);
    await mkdir(directory, { recursive: true });
    job.abort.signal.throwIfAborted();

    const limit = new AbortController();
    const signal = AbortSignal.any([job.abort.signal, limit.signal]);
    const timer = setTimeout(
      () => limit.abort(new BrowserInstallError("install-timeout", "The install took too long")),
      config.installTimeoutMs
    );
    let measuring = false;
    const sampler = setInterval(() => {
      if (measuring) return;
      measuring = true;
      void checkSize(directory, config.installMaxBytes)
        .catch((error: unknown) => limit.abort(error))
        .finally(() => (measuring = false));
    }, SIZE_SAMPLE_MS);
    try {
      let shown = 0;
      await installer
        .install({
          directory,
          maxBytes: config.installMaxBytes,
          signal,
          onProgress: (progress) => {
            if (progress <= shown || this.event.state !== "downloading") return;
            shown = progress;
            this.emit({ t: "install", state: "downloading", progress });
          },
          onExtracting: () => this.emit({ t: "install", state: "extracting" }),
        })
        .catch((error: unknown) => {
          // The reason of the stop says more than the way the download ended.
          signal.throwIfAborted();
          throw error;
        });
      signal.throwIfAborted();
      await checkSize(directory, config.installMaxBytes);
      signal.throwIfAborted();
      if (this.event.state === "downloading") this.emit({ t: "install", state: "extracting" });
      this.emit({ t: "install", state: "verifying" });
      const executable = this.executable(host);
      if (executable === undefined) throw unverified();
      const missing = await verify(host, executable);
      signal.throwIfAborted();
      if (!missing) return undefined;
      clearTimeout(timer);
      return await this.installLibraries(job, executable);
    } finally {
      clearTimeout(timer);
      clearInterval(sampler);
    }
  }

  /** Installs the libraries as root, with the user's consent. The browser stays whatever happens here. */
  private async installLibraries(job: IInstallJob, executable: string): Promise<IBrowserInstallDeps> {
    const { privilege, cli, config, osRelease = readOsRelease } = job.host;
    // Set before any wait: from here on a cancel ends this step and keeps the browser.
    const abort = new AbortController();
    job.privilege = abort;
    // The privileged process starts in another folder with another PATH: the paths must be absolute.
    const { argv, command, manualCommand } = linuxDepsPlan(await osRelease(), process.execPath, cli);
    if (abort.signal.aborted) return { status: "declined", manualCommand };
    let expired = false;
    const timer = setTimeout(() => {
      expired = true;
      abort.abort();
    }, config.installTimeoutMs);
    this.emit({ t: "install", state: "installing-deps", deps: { status: "running", command, manualCommand } });
    try {
      const outcome = await privilege.run(argv, { signal: abort.signal });
      const complete = outcome === "installed" && !(await verify(job.host, executable).catch(() => true));
      if (complete) return { status: "installed" };
      return { status: outcome === "installed" || expired ? "failed" : outcome, manualCommand };
    } finally {
      clearTimeout(timer);
      delete job.privilege;
    }
  }
}

const removeAll = (directory: string): Promise<void> => rm(directory, { recursive: true, force: true, maxRetries: 3 });

/** Removes what an install left without its marker, and keeps the complete builds. */
async function removeUnfinished(directory: string): Promise<void> {
  const unfinished = (await readdir(directory))
    .map((name) => join(directory, name))
    .filter((path) => !existsSync(join(path, INSTALLATION_MARKER)));
  await Promise.all(unfinished.map(removeAll));
}

async function checkSize(directory: string, maxBytes: number): Promise<void> {
  if ((await sizeOf(directory)) > maxBytes) {
    throw new BrowserInstallError("install-too-large", "The browser build is larger than allowed");
  }
}

/** Runs the build once: true when a system library is missing. Any other failure is thrown. */
async function verify(host: InstallHost, executable: string): Promise<boolean> {
  const { version, output } = await (host.checkVersion ?? versionCheck(host))(executable);
  if (version === CHROMIUM_VERSION) return false;
  if (missesSharedLibrary(output)) return true;
  throw unverified();
}

function versionCheck({ platform, probe }: InstallHost): (executable: string) => Promise<IVersionCheck> {
  if (answersVersionFlag(platform)) return runVersion;
  return async (executable) => {
    const { version } = await probe.probe(executable);
    return { output: "", ...(version === undefined ? {} : { version }) };
  };
}

function unverified(): BrowserInstallError {
  return new BrowserInstallError("install-verify-failed", "The downloaded browser did not pass its check");
}

function readOsRelease(): Promise<string | undefined> {
  return readFile("/etc/os-release", "utf8").catch(() => undefined);
}
