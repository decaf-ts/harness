/**
 * @module harness/core/externals/ExternalInstallerService
 * @description Runs the install plans plugins register
 * @summary A download plan is built in a sibling folder, checked, marked and renamed into its
 * place, so a failed or cancelled install leaves nothing and keeps the earlier one. A plan
 * of system packages runs through `pkexec`, one at a time.
 */
import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { access, mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { userInfo } from "node:os";
import { dirname, join } from "node:path";
import { Service, service, type MaybeContextualArg } from "@decaf-ts/core";
import type { InstallErrorCode, InstallState } from "../../../shared/externals";
import { HarnessError } from "../../../shared/errors";
import { harnessExternalsPath } from "../config";
import { downloadFile, fileName, InstallFailure, isHttps, isInside, unpack } from "./download";
import {
  isInstallScript,
  packageCommand,
  runPrivileged,
  scriptCommand,
  type InstallSpawn,
} from "./privileged";
import type { ExternalInstaller, InstallPlan } from "./types";

/** Written last: without it an install does not exist. */
const MARKER = "INSTALLED.json";
const PACKAGE_NAME = /^[a-z0-9][a-z0-9+._-]*$/;

type DownloadPlan = Extract<InstallPlan, { downloads: unknown }>;
type PackagePlan = Extract<InstallPlan, { packages: unknown }>;
type ScriptPlan = Extract<InstallPlan, { script: unknown }>;
type PrivilegedPlan = PackagePlan | ScriptPlan;

/** Settings of {@link ExternalInstallerService}; tests give fakes. */
export interface ExternalInstallerOptions {
  readonly fetch?: typeof fetch;
  /** Launcher of the privileged command. */
  readonly spawn?: InstallSpawn;
  readonly platform?: NodeJS.Platform;
  readonly osRelease?: () => Promise<string>;
  /** User of the process of the server, carried by the privileged scripts; tests give a fake. */
  readonly user?: string;
  /** Whether the privileged process of an id belongs to root (dialog closed); tests give a fake. */
  readonly authorized?: (pid: number) => boolean;
}

interface Job {
  readonly abort: AbortController;
  done: Promise<void>;
}

interface Entry {
  readonly plan: InstallPlan;
  job?: Job;
  /** State of the running job, or the last one that ended. */
  last?: InstallState;
}

function refuse(reason: string): never {
  throw new HarnessError(`The install plan is refused: ${reason}`, "InstallPlanError", 400);
}

function check(plan: InstallPlan): void {
  if (!plan.id) refuse("no id");
  if ("script" in plan) {
    if (!isInstallScript(plan.script)) refuse("script");
    return;
  }
  if ("packages" in plan) {
    const names = [plan.packages.apt, plan.packages.dnf, plan.packages.pacman].flatMap((list) => list ?? []);
    if (!names.length) refuse("no package");
    if (!names.every((name) => PACKAGE_NAME.test(name))) refuse("package name");
    return;
  }
  const root = harnessExternalsPath();
  if (!isInside(root, plan.destination)) refuse("destination");
  const folder = join(root, plan.destination);
  if (!plan.downloads.length) refuse("no download");
  for (const download of plan.downloads) {
    if (!isHttps(download.url)) refuse("address");
    if ("checksumsUrl" in download.hash && !isHttps(download.hash.checksumsUrl)) refuse("address");
    if (download.into !== undefined && !isInside(folder, download.into)) refuse("folder");
    if (!(download.keep ?? []).every((path) => isInside(folder, path))) refuse("kept file");
    const name = fileName(download);
    if (!download.archive && (!isInside(folder, name) || name !== name.split(/[\\/]/).pop() || name === MARKER)) {
      refuse("file name");
    }
  }
}

/**
 * @description The installer of everything external
 * @summary Registered as `harness-external-installer` and given to plugins as
 * `ctx.installer`. There is no way to hand it a command.
 * @class ExternalInstallerService
 * @extends Service
 * @category Core
 */
@service("harness-external-installer")
export class ExternalInstallerService extends Service implements ExternalInstaller {
  private options: ExternalInstallerOptions = {};
  private readonly entries = new Map<string, Entry>();
  /** Id of the plan whose privileged process is still alive. */
  private privileged?: string;

  constructor() {
    super();
  }

  /**
   * @description Sets the collaborators, forgetting every plan
   * @param {ExternalInstallerOptions} [options] - empty for the real ones.
   * @return {ExternalInstallerService} this service.
   */
  configure(options: ExternalInstallerOptions = {}): ExternalInstallerService {
    for (const entry of this.entries.values()) entry.job?.abort.abort();
    this.entries.clear();
    this.privileged = undefined;
    this.options = options;
    return this;
  }

  /**
   * @description Adds a plan written in code
   * @param {InstallPlan} plan - what to install.
   * @return {function(): void} disposer: stops the job and removes the plan.
   * @throws {HarnessError} (400) an address that is not `https`, a path that leaves
   * `externals`, a bad package name; (409) the id is taken.
   */
  register(plan: InstallPlan): () => void {
    check(plan);
    if (this.entries.has(plan.id)) {
      throw new HarnessError(`Install plan "${plan.id}" already exists`, "InstallPlanError", 409);
    }
    const entry: Entry = { plan };
    this.entries.set(plan.id, entry);
    return () => {
      entry.job?.abort.abort();
      if (this.entries.get(plan.id) === entry) this.entries.delete(plan.id);
    };
  }

  /**
   * @description Path inside `externals`
   * @param {...string} segments - path segments.
   * @return {string} the absolute path.
   */
  path(...segments: string[]): string {
    return harnessExternalsPath(...segments);
  }

  /**
   * @description Starts the plan of an id; a running one is not started again
   * @param {string} id - plan id.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments, for the job.
   * @return {InstallState} the state of the job.
   * @throws {HarnessError} (404) unknown plan; (409) another system install runs.
   */
  start(id: string, ...args: MaybeContextualArg<any>): InstallState {
    const entry = this.entry(id);
    if (entry.job) return { ...(entry.last as InstallState) };
    const { plan } = entry;
    const privileged = "packages" in plan || "script" in plan;
    if (privileged && this.privileged) {
      throw new HarnessError("Another system install is running", "InstallBusyError", 409);
    }
    const job: Job = { abort: new AbortController(), done: Promise.resolve() };
    entry.job = job;
    entry.last = privileged ? { id, state: "authorizing" } : { id, state: "downloading", progress: 0 };
    const started = { ...entry.last };
    if (privileged) this.privileged = id;
    job.done = (
      privileged
        ? this.runPrivilegedPlan(entry, plan as PrivilegedPlan, job)
        : this.runDownloads(entry, plan as DownloadPlan, job)
    ).then(() => {
      entry.job = undefined;
      return this.report(entry, args);
    });
    return started;
  }

  /**
   * @description Stops the job of a plan
   * @param {string} id - plan id.
   * @return {Promise<InstallState>} the state once nothing of the job is left.
   * @throws {HarnessError} (404) unknown plan.
   */
  async cancel(id: string): Promise<InstallState> {
    const { job } = this.entry(id);
    if (job) {
      job.abort.abort();
      await job.done;
    }
    return this.state(id);
  }

  /**
   * @description The state of a plan now; what is installed is read from the disk
   * @param {string} id - plan id.
   * @return {Promise<InstallState>} the state.
   * @throws {HarnessError} (404) unknown plan.
   */
  async state(id: string): Promise<InstallState> {
    const entry = this.entry(id);
    const { plan, last } = entry;
    if (entry.job || (last && (last.state === "failed" || !("downloads" in plan)))) {
      return { ...(last as InstallState) };
    }
    if ("downloads" in plan && (await this.installed(plan))) return { id, state: "ready" };
    return { id, state: "absent", ...(last?.code && { code: last.code }) };
  }

  /** Stops every job and forgets the plans, when the server stops. */
  async dispose(): Promise<void> {
    const jobs = [...this.entries.values()].flatMap((entry) => (entry.job ? [entry.job] : []));
    this.entries.clear();
    for (const job of jobs) job.abort.abort();
    await Promise.all(jobs.map((job) => job.done));
  }

  /** Logs how a job ended: its id, state and code, never a path. */
  private async report(entry: Entry, args: MaybeContextualArg<any>): Promise<void> {
    const { log } = (await this.logCtx(args, "report", true)).for(this.report);
    log.info("The install ended", { id: entry.plan.id, state: entry.last?.state, code: entry.last?.code });
  }

  private entry(id: string): Entry {
    const entry = this.entries.get(id);
    if (!entry) throw new HarnessError("Unknown install plan", "InstallPlanNotFoundError", 404);
    return entry;
  }

  private async installed(plan: DownloadPlan): Promise<boolean> {
    try {
      const marker = await readFile(this.path(plan.destination, MARKER), "utf8");
      return JSON.parse(marker).id === plan.id;
    } catch {
      return false;
    }
  }

  private async runDownloads(entry: Entry, plan: DownloadPlan, job: Job): Promise<void> {
    const { signal } = job.abort;
    const { id } = plan;
    const target = this.path(plan.destination);
    const temporary = join(dirname(target), `.tmp-${randomUUID()}`);
    const work = `${temporary}.work`;
    const request = this.options.fetch ?? fetch;
    const count = plan.downloads.length;
    // Published only after the cleanup: a final state means nothing of the job is left.
    let end: InstallState | undefined;
    try {
      await mkdir(temporary, { recursive: true });
      await mkdir(work, { recursive: true });
      for (const [index, download] of plan.downloads.entries()) {
        const folder = join(temporary, download.into ?? "");
        await mkdir(folder, { recursive: true });
        const file = download.archive ? join(work, `archive-${index}`) : join(folder, fileName(download));
        entry.last = { id, state: "downloading", progress: index / count };
        await downloadFile(download, file, request, signal, (share) => {
          entry.last = { id, state: "downloading", progress: (index + share) / count };
          if (share === 1) entry.last = { id, state: "verifying" };
        });
        if (download.archive) {
          entry.last = { id, state: "extracting" };
          await unpack(download, file, join(work, `unpacked-${index}`), folder);
        }
        signal.throwIfAborted();
      }
      entry.last = { id, state: "verifying" };
      await plan.verify?.(temporary).catch(() => {
        throw new InstallFailure("verify");
      });
      await rm(join(temporary, MARKER), { force: true });
      await writeFile(join(temporary, MARKER), JSON.stringify({ id }));
      signal.throwIfAborted();
      await this.replace(temporary, target, `${temporary}.old`);
      end = { id, state: "ready" };
    } catch (error: unknown) {
      if (signal.aborted) {
        // Over an older install the state is read from the disk again: `ready`.
        end = (await this.installed(plan)) ? undefined : { id, state: "absent", code: "cancelled" };
      } else {
        const code: InstallErrorCode = error instanceof InstallFailure ? error.reason : "failed";
        end = { id, state: "failed", code };
      }
    } finally {
      for (const folder of [temporary, work]) {
        await rm(folder, { recursive: true, force: true }).catch(() => undefined);
      }
      entry.last = end;
    }
  }

  /** Puts the new folder in place, giving the old one back when that fails. */
  private async replace(temporary: string, target: string, backup: string): Promise<void> {
    const older = await access(target).then(
      () => true,
      () => false
    );
    if (older) await rename(target, backup);
    try {
      await rename(temporary, target);
    } catch (error: unknown) {
      if (older) await rename(backup, target);
      throw error;
    }
    await rm(backup, { recursive: true, force: true }).catch(() => undefined);
  }

  private async runPrivilegedPlan(entry: Entry, plan: PrivilegedPlan, job: Job): Promise<void> {
    const { id } = plan;
    let argv: string[] | undefined;
    let running = false;
    const fail = (code: InstallErrorCode): void => {
      const manual =
        code === "no-curl"
          ? "sudo apt-get install -y curl"
          : argv && !("script" in plan)
            ? `sudo ${argv.join(" ")}`
            : undefined;
      entry.last = { id, state: "failed", code, ...(manual ? { manualCommand: manual } : {}) };
    };
    try {
      const platform = this.options.platform ?? process.platform;
      const osRelease =
        this.options.osRelease ?? (() => readFile("/etc/os-release", "utf8").catch(() => ""));
      const release = await osRelease();
      let user = this.options.user;
      if (user === undefined) {
        try {
          user = userInfo().username;
        } catch {
          user = "";
        }
      }
      argv =
        platform !== "linux"
          ? undefined
          : "packages" in plan
            ? packageCommand(plan.packages, release)
            : scriptCommand(plan.script, { osRelease: release, platform, user: user ?? "" });
      if (job.abort.signal.aborted) {
        entry.last = { id, state: "absent", code: "cancelled" };
        return;
      }
      if (!argv) return fail("unsupported");
      const run = runPrivileged(
        argv,
        this.options.spawn,
        this.options.authorized ? { authorized: this.options.authorized } : {}
      );
      running = true;
      // The slot and the job are free only once the process is gone: root cannot be signalled.
      void run.closed.then(() => (this.privileged = undefined));
      void run.authorized.then(() => {
        if (entry.job === job && entry.last?.state === "authorizing") {
          entry.last = { id, state: "installing" };
        }
      });
      job.abort.signal.addEventListener("abort", run.stop, { once: true });
      const code = await run.outcome;
      if (code === "cancelled") entry.last = { id, state: "absent", code };
      else if (code) fail(code);
      else {
        entry.last = { id, state: "verifying" };
        const verified = await (plan.verify?.() ?? Promise.resolve()).then(
          () => true,
          () => false
        );
        if (verified) entry.last = { id, state: "ready" };
        else fail("verify");
      }
      // A timed-out root command keeps its job and its place until the process closes.
      if (running) await run.closed;
    } catch {
      fail("failed");
    } finally {
      if (!running) this.privileged = undefined;
    }
  }
}
