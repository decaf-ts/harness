import "reflect-metadata";
import { createHash, randomUUID } from "node:crypto";
import { link, mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { Service, service, type MaybeContextualArg } from "@decaf-ts/core";
import { GenuiEngineFailure, GenuiError, GenuiNotFoundError } from "../../shared/errors";
import {
  GENUI_ENGINE_MAX_BYTES,
  GENUI_ENGINE_TIMEOUT_MS,
  GENUI_ENGINES,
  type GenuiEngine,
  type GenuiEngineId,
  type GenuiEngineJob,
  type GenuiEngineModule,
  type GenuiEngineRemoval,
  type GenuiEngineState,
  type GenuiEngineSummary,
} from "../../shared/engines";
import { fetchEngineArchive, readEngineArchive } from "../engine-archive";

/** Written last: without it an install does not exist. */
const MARKER = "INSTALLED.json";

/** Settings of {@link GenuiEngineService}; tests use a local list and short limits. */
export interface GenuiEngineOptions {
  /** Install folder; default `<harness home>/externals/genui`. */
  readonly directory?: string;
  /** Harness home given by the host (`ctx.harnessHome`); used when `directory` is absent. */
  readonly harnessHome?: string;
  readonly engines?: readonly GenuiEngine[];
  readonly maxBytes?: number;
  readonly timeoutMs?: number;
}

interface Job {
  readonly id: GenuiEngineId;
  readonly abort: AbortController;
  done: Promise<GenuiEngineJob>;
}

interface HeldLock {
  release(): Promise<void>;
}

interface LockContent {
  readonly pid?: unknown;
  readonly token?: unknown;
  readonly at?: unknown;
}

const sha256 = (bytes: Buffer): string => createHash("sha256").update(bytes).digest("hex");

const sleep = (ms: number): Promise<void> =>
  new Promise((done) => setTimeout(done, ms));

function defaultDirectory(harnessHome: string | undefined): string {
  if (typeof harnessHome !== "string" || !harnessHome.trim()) {
    throw new GenuiError(
      "The harness home is not configured for the rendering engines",
      "GenuiError",
      500
    );
  }
  return resolve(harnessHome.trim(), "externals", "genui");
}

/**
 * @description Install, serve and remove the rendering engines of the generated UI
 * @summary Registered as `harness-genui-engines`. One install runs at a time, into
 * `<harness home>/externals/genui/<id>/<version>/`, through a sibling folder renamed when
 * complete, so a failed or cancelled install leaves nothing and keeps the earlier one.
 * `ensure` prepares one engine on first drawing use and shares that install across tabs and
 * servers on the same folder through an atomic per-engine lock; `install` remains for the
 * settings screen.
 * @class GenuiEngineService
 * @extends Service
 * @category Plugins
 */
@service("harness-genui-engines")
export class GenuiEngineService extends Service {
  private options: GenuiEngineOptions = {};
  private job?: Job;
  private event: GenuiEngineJob = { id: null, state: "idle" };
  private readonly listeners = new Map<(job: GenuiEngineJob) => void, (() => void) | undefined>();

  constructor() {
    super();
  }

  /**
   * @description Set the folder, list and limits, forgetting the last job
   * @param {GenuiEngineOptions} [options] - empty for the defaults.
   * @returns {GenuiEngineService} this service.
   */
  configure(options: GenuiEngineOptions = {}): GenuiEngineService {
    this.job?.abort.abort();
    this.job = undefined;
    this.options = options;
    this.event = { id: null, state: "idle" };
    return this;
  }

  /**
   * @description List the engines with their state
   * @returns {Promise<GenuiEngineSummary[]>} one row per engine of the list.
   */
  list(): Promise<GenuiEngineSummary[]> {
    return Promise.all(
      this.engines().map(async (engine) => ({
        id: engine.id,
        version: engine.version,
        state: await this.state(engine),
        bytes: engine.bytes,
        host: engine.host,
        licence: engine.licence,
        files: modules(engine),
      }))
    );
  }

  /** The install job as it is now. */
  get current(): GenuiEngineJob {
    return this.event;
  }

  /**
   * @description Follow the install job, starting with its present state
   * @param {function(GenuiEngineJob): void} listener - called with every change.
   * @param {function(): void} [onEnd] - called when the plugin stops.
   * @returns {function(): void} disposer.
   */
  subscribe(listener: (job: GenuiEngineJob) => void, onEnd?: () => void): () => void {
    this.listeners.set(listener, onEnd);
    listener(this.event);
    return () => {
      this.listeners.delete(listener);
    };
  }

  /**
   * @description Start installing one engine
   * @param {string} id - engine of the list.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<{ started: boolean; job: GenuiEngineJob }>} `started` false when it already installs.
   * @throws {GenuiNotFoundError} (404) unknown engine.
   * @throws {GenuiEngineFailure} when another engine installs.
   */
  async install(
    id: string,
    ...args: MaybeContextualArg<any>
  ): Promise<{ started: boolean; job: GenuiEngineJob }> {
    const { log } = (await this.logCtx(args, "install", true)).for(this.install);
    const engine = this.engine(id);
    if (this.job) {
      if (this.job.id !== id) throw new GenuiEngineFailure("failed", "Another engine is being installed");
      return { started: false, job: this.event };
    }
    this.start(engine, false, log);
    return { started: true, job: this.event };
  }

  /**
   * @description Make sure one engine is installed, for a drawing that needs it
   * @summary Starts the download of this one engine only when it is not already installed. Concurrent
   * callers, other tabs and other servers sharing the folder join the single install; the returned job
   * is the final one. A failed job is returned, not thrown.
   * @param {string} id - engine of the list.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<GenuiEngineJob>} the final job state (`ready` or `failed`).
   * @throws {GenuiNotFoundError} (404) unknown engine.
   */
  async ensure(
    id: string,
    ...args: MaybeContextualArg<any>
  ): Promise<GenuiEngineJob> {
    const { log } = (await this.logCtx(args, "ensure", true)).for(this.ensure);
    const engine = this.engine(id);
    for (;;) {
      if ((await this.diskState(engine)) === "installed") {
        return { id: engine.id, state: "ready" };
      }
      const running = this.job;
      if (running) {
        if (running.id !== engine.id) {
          await running.done;
          continue;
        }
        return running.done;
      }
      const job = this.start(engine, true, log);
      return job.done;
    }
  }

  private start(
    engine: GenuiEngine,
    reuse: boolean,
    log: { info(message: string, meta?: Record<string, unknown>): void }
  ): Job {
    const job: Job = {
      id: engine.id,
      abort: new AbortController(),
      done: Promise.resolve({ id: null, state: "idle" }),
    };
    this.job = job;
    this.emit({ id: engine.id, state: "downloading", progress: 0 });
    job.done = this.run(engine, job.abort, reuse).then((final) => {
      log.info("The engine install ended", {
        id: engine.id,
        state: final.state,
        code: final.code,
      });
      return final;
    });
    return job;
  }

  /**
   * @description Cancel the running install of one engine
   * @param {string} id - engine of the list.
   * @returns {Promise<GenuiEngineJob>} the state once nothing of it is left.
   * @throws {GenuiNotFoundError} (404) unknown engine.
   */
  async cancel(id: string): Promise<GenuiEngineJob> {
    this.engine(id);
    const { job } = this;
    if (job?.id === id) {
      job.abort.abort();
      await job.done;
    }
    return this.event;
  }

  /**
   * @description Remove an installed engine
   * @param {string} id - engine of the list.
   * @returns {Promise<GenuiEngineRemoval>} its state afterwards.
   * @throws {GenuiNotFoundError} (404) unknown engine.
   * @throws {GenuiEngineFailure} when it is being installed.
   */
  async remove(id: string): Promise<GenuiEngineRemoval> {
    const engine = this.engine(id);
    if (this.job?.id === id) throw new GenuiEngineFailure("failed", "The engine is being installed");
    let lock = await this.tryLock(engine, randomUUID());
    if (!lock) {
      const raw = await readFile(this.lockFile(engine), "utf8").catch(() => undefined);
      if (raw !== undefined && (await this.breakStaleLock(engine, raw))) {
        lock = await this.tryLock(engine, randomUUID());
      }
    }
    if (!lock) throw new GenuiEngineFailure("failed", "The engine is being installed");
    try {
      await rm(join(this.directory(), engine.id), { recursive: true, force: true });
      return { id: engine.id, state: "absent" };
    } finally {
      await lock.release();
    }
  }

  /**
   * @description Bytes of one kept file of an installed engine
   * @param {string} id - engine of the list.
   * @param {string} name - flat file name of the list.
   * @returns {Promise<Buffer>} the bytes, equal to what was installed.
   * @throws {GenuiNotFoundError} (404) unknown or not installed.
   * @throws {GenuiEngineFailure} when the file changed since the install.
   */
  async file(id: string, name: string): Promise<Buffer> {
    const engine = this.engine(id);
    const listed = modules(engine).some((module) => module.name === name);
    const hashes = listed ? await this.marker(engine) : undefined;
    if (!hashes) throw new GenuiNotFoundError(`No such file of the engine ${engine.id}`);
    const bytes = await readFile(join(this.folder(engine), name)).catch(() => undefined);
    if (!bytes || sha256(bytes) !== hashes[name]) {
      throw new GenuiEngineFailure("failed", `The engine ${engine.id} is damaged; install it again`);
    }
    return bytes;
  }

  /** Whether an engine of the list has the kept file `name`. */
  keeps(name: string): GenuiEngineId | undefined {
    return this.engines().find((engine) =>
      modules(engine).some((module) => module.name === name)
    )?.id;
  }

  /** Stops the job and the followers with the plugin. */
  async dispose(): Promise<void> {
    const { job } = this;
    job?.abort.abort();
    await job?.done;
    const ends = [...this.listeners.values()];
    this.listeners.clear();
    for (const end of ends) end?.();
  }

  private engines(): readonly GenuiEngine[] {
    return this.options.engines ?? GENUI_ENGINES;
  }

  private engine(id: string): GenuiEngine {
    const found = this.engines().find((engine) => engine.id === id);
    if (!found) throw new GenuiNotFoundError("Unknown engine");
    return found;
  }

  private directory(): string {
    return this.options.directory ?? defaultDirectory(this.options.harnessHome);
  }

  private folder(engine: GenuiEngine): string {
    return join(this.directory(), engine.id, engine.version);
  }

  private async marker(engine: GenuiEngine): Promise<Record<string, string> | undefined> {
    try {
      return JSON.parse(await readFile(join(this.folder(engine), MARKER), "utf8")).files;
    } catch {
      return undefined;
    }
  }

  private async state(engine: GenuiEngine): Promise<GenuiEngineState> {
    if (this.job?.id === engine.id) return "installing";
    return this.diskState(engine);
  }

  private async diskState(
    engine: GenuiEngine
  ): Promise<Exclude<GenuiEngineState, "installing">> {
    const hashes = await this.marker(engine);
    if (!hashes) return "absent";
    for (const { name } of modules(engine)) {
      const bytes = await readFile(join(this.folder(engine), name)).catch(() => undefined);
      if (!bytes || sha256(bytes) !== hashes[name]) return "damaged";
    }
    return "installed";
  }

  private emit(event: GenuiEngineJob): void {
    this.event = event;
    for (const listener of [...this.listeners.keys()]) listener(event);
  }

  /** The job ends before its last state is told, so a list made on it is current. */
  private finish(abort: AbortController, event: GenuiEngineJob): GenuiEngineJob {
    if (this.job?.abort === abort) this.job = undefined;
    this.emit(event);
    return event;
  }

  private lockDirectory(): string {
    return join(this.directory(), ".locks");
  }

  private lockFile(engine: GenuiEngine): string {
    return join(this.lockDirectory(), `${engine.id}.lock`);
  }

  /**
   * Creates the per-engine exclusive lock atomically. `link` publishes a complete
   * file, so another process never reads a half-written holder; a stale lock whose
   * process is gone (or whose time passed) is broken after a second look.
   */
  private async tryLock(engine: GenuiEngine, token: string): Promise<HeldLock | undefined> {
    const directory = this.lockDirectory();
    const path = this.lockFile(engine);
    const draft = join(directory, `.${token}`);
    await mkdir(directory, { recursive: true });
    await writeFile(
      draft,
      JSON.stringify({ pid: process.pid, token, at: Date.now() }),
      { mode: 0o600, flag: "wx" }
    );
    try {
      await link(draft, path);
    } catch (error: unknown) {
      if ((error as NodeJS.ErrnoException).code === "EEXIST") return undefined;
      throw error;
    } finally {
      await rm(draft, { force: true });
    }
    let released = false;
    return {
      release: async () => {
        if (released) return;
        released = true;
        try {
          const raw = await readFile(path, "utf8").catch(() => undefined);
          if (raw !== undefined && this.lockToken(raw) === token) {
            await rm(path, { force: true }).catch(() => undefined);
          }
        } catch {
          // The lock is already gone; nothing to release.
        }
      },
    };
  }

  private lockToken(raw: string): string | undefined {
    try {
      const parsed = JSON.parse(raw) as LockContent;
      return typeof parsed.token === "string" ? parsed.token : undefined;
    } catch {
      return undefined;
    }
  }

  private async lockIsStale(engine: GenuiEngine, raw: string): Promise<boolean> {
    let parsed: LockContent;
    try {
      parsed = JSON.parse(raw) as LockContent;
    } catch {
      return false;
    }
    const timeout = this.options.timeoutMs ?? GENUI_ENGINE_TIMEOUT_MS;
    if (typeof parsed.at === "number" && Date.now() - parsed.at > timeout + 60_000) {
      return true;
    }
    if (typeof parsed.pid !== "number" || !Number.isSafeInteger(parsed.pid)) return false;
    if (parsed.pid === process.pid) return false;
    try {
      process.kill(parsed.pid, 0);
      return false;
    } catch (error: unknown) {
      if ((error as NodeJS.ErrnoException).code === "ESRCH") return true;
      return false;
    }
  }

  private async breakStaleLock(engine: GenuiEngine, raw: string): Promise<boolean> {
    if (!(await this.lockIsStale(engine, raw))) return false;
    const path = this.lockFile(engine);
    const again = await readFile(path, "utf8").catch(() => undefined);
    if (again !== raw) return false;
    await rm(path, { force: true }).catch(() => undefined);
    return true;
  }

  /**
   * Waits for the per-engine lock, joining an install another server already runs.
   * With `joinExisting`, an installed engine is reused and a failed foreign install
   * is returned instead of starting the same download a second time.
   */
  private async acquireLock(
    engine: GenuiEngine,
    joinExisting: boolean,
    signal?: AbortSignal
  ): Promise<HeldLock | { result: GenuiEngineJob }> {
    const timeout = this.options.timeoutMs ?? GENUI_ENGINE_TIMEOUT_MS;
    const deadline = Date.now() + timeout;
    const token = randomUUID();
    let waited: boolean | undefined;
    for (;;) {
      if (signal?.aborted) signal.throwIfAborted();
      if (joinExisting && (await this.diskState(engine)) === "installed") {
        return { result: { id: engine.id, state: "ready" } };
      }
      const lock = await this.tryLock(engine, token);
      if (lock) {
        if (joinExisting && (await this.diskState(engine)) === "installed") {
          await lock.release();
          return { result: { id: engine.id, state: "ready" } };
        }
        return lock;
      }
      waited = true;
      const path = this.lockFile(engine);
      const raw = await readFile(path, "utf8").catch(() => undefined);
      if (raw !== undefined && (await this.breakStaleLock(engine, raw))) {
        continue;
      }
      if (joinExisting && (await this.diskState(engine)) === "installed") {
        return { result: { id: engine.id, state: "ready" } };
      }
      if (Date.now() >= deadline) {
        if (joinExisting) {
          return { result: { id: engine.id, state: "failed", code: "timeout" } };
        }
        throw new GenuiEngineFailure("timeout", "The engine install timed out");
      }
      await sleep(100);
      if (signal?.aborted) signal.throwIfAborted();
      if (joinExisting) {
        if ((await this.diskState(engine)) === "installed") {
          return { result: { id: engine.id, state: "ready" } };
        }
        const still = await readFile(path, "utf8").catch(() => undefined);
        if (still === undefined && waited) {
          return { result: { id: engine.id, state: "failed", code: "failed" } };
        }
      }
    }
  }

  private async download(engine: GenuiEngine, abort: AbortController): Promise<GenuiEngineJob> {
    const limit = this.options.maxBytes ?? GENUI_ENGINE_MAX_BYTES;
    const temporary = join(this.directory(), engine.id, `.tmp-${randomUUID()}`);
    const { id } = engine;
    let received = 0;
    let unpacked = 0;
    let shown = 0;
    const hashes: Record<string, string> = {};
    try {
      await mkdir(temporary, { recursive: true });
      for (const archive of engine.packages) {
        const bytes = await fetchEngineArchive(
          archive.url,
          archive.integrity,
          limit - received,
          abort.signal,
          (size) => {
            received += size;
            const progress = Math.min(99, Math.floor((received * 100) / engine.bytes));
            if (progress <= shown) return;
            shown = progress;
            this.emit({ id, state: "downloading", progress: progress / 100 });
          }
        );
        this.emit({ id, state: "verifying" });
        const files = readEngineArchive(
          bytes,
          archive.files.map((file) => file.path),
          limit
        );
        for (const { name, path } of archive.files) {
          const content = files.get(path) as Buffer;
          unpacked += content.length;
          if (unpacked > limit) throw new GenuiEngineFailure("too-large", "The engine is too large");
          await writeFile(join(temporary, name), content);
          hashes[name] = sha256(content);
        }
        abort.signal.throwIfAborted();
      }
      this.emit({ id, state: "installing" });
      await writeFile(join(temporary, MARKER), JSON.stringify({ files: hashes }));
      abort.signal.throwIfAborted();
      await rm(this.folder(engine), { recursive: true, force: true });
      await rename(temporary, this.folder(engine));
      return { id, state: "ready" };
    } finally {
      await rm(temporary, { recursive: true, force: true }).catch(() => undefined);
    }
  }

  private async run(
    engine: GenuiEngine,
    abort: AbortController,
    joinExisting: boolean
  ): Promise<GenuiEngineJob> {
    let expired = false;
    const timer = setTimeout(() => {
      expired = true;
      abort.abort();
    }, this.options.timeoutMs ?? GENUI_ENGINE_TIMEOUT_MS);
    try {
      let outcome: GenuiEngineJob;
      try {
        const acquired = await this.acquireLock(engine, joinExisting, abort.signal);
        if ("result" in acquired) {
          outcome = acquired.result;
        } else {
          try {
            outcome = await this.download(engine, abort);
          } finally {
            await acquired.release();
          }
        }
      } catch (error: unknown) {
        if (expired) outcome = { id: engine.id, state: "failed", code: "timeout" };
        else if (abort.signal.aborted) outcome = { id: null, state: "idle" };
        else {
          const code = error instanceof GenuiEngineFailure ? error.reason : "failed";
          outcome = { id: engine.id, state: "failed", code };
        }
      }
      return this.finish(abort, outcome);
    } finally {
      clearTimeout(timer);
    }
  }
}

/** The servable files of an engine. */
function modules(engine: GenuiEngine): GenuiEngineModule[] {
  return engine.packages.flatMap((archive) =>
    archive.files.map((file) => ({ ...file, package: archive.name }))
  );
}
