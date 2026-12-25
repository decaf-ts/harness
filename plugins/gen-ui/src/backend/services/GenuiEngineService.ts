import "reflect-metadata";
import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { Service, service, type MaybeContextualArg } from "@decaf-ts/core";
import { GenuiEngineFailure, GenuiNotFoundError } from "../../shared/errors";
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
  readonly engines?: readonly GenuiEngine[];
  readonly maxBytes?: number;
  readonly timeoutMs?: number;
}

interface Job {
  readonly id: GenuiEngineId;
  readonly abort: AbortController;
  done: Promise<void>;
}

const sha256 = (bytes: Buffer): string => createHash("sha256").update(bytes).digest("hex");

function defaultDirectory(env: NodeJS.ProcessEnv = process.env): string {
  const home = env["HARNESS__HOME"]?.trim() || join(homedir(), ".decaf-harness");
  return resolve(home.replace(/^~(?=$|\/)/, homedir()), "externals", "genui");
}

/**
 * @description Install, serve and remove the rendering engines of the generated UI
 * @summary Registered as `harness-genui-engines`. One install runs at a time, into
 * `<harness home>/externals/genui/<id>/<version>/`, through a sibling folder renamed when
 * complete, so a failed or cancelled install leaves nothing and keeps the earlier one.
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
  /** Wakes the automatic install loop when a job or a removal changes what is missing. */
  private wake?: () => void;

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
    const job: Job = { id: engine.id, abort: new AbortController(), done: Promise.resolve() };
    this.job = job;
    this.emit({ id: engine.id, state: "downloading", progress: 0 });
    job.done = this.run(engine, job.abort).then(() => {
      log.info("The engine install ended", { id, state: this.event.state, code: this.event.code });
    });
    return { started: true, job: this.event };
  }

  /**
   * @description Install every engine that is absent or damaged, one after the other
   * @summary Started when the plugin is turned on. A failure of one engine leaves the others to
   * install; the next activation tries the missing ones again.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<void>} resolves when every engine was tried.
   */
  async installMissing(...args: MaybeContextualArg<any>): Promise<void> {
    for (const engine of this.engines()) {
      if (this.job) return;
      if ((await this.state(engine)) === "installed") continue;
      try {
        await this.install(engine.id, ...args);
        await this.waitForJob();
      } catch {
        // The failed job has told the screen why; the next engine is tried.
      }
    }
  }

  /** Waits until the running install job ends, if any. */
  private async waitForJob(): Promise<void> {
    while (this.job) await this.job.done;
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
    await rm(join(this.directory(), engine.id), { recursive: true, force: true });
    return { id: engine.id, state: "absent" };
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
    this.wake?.();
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
    return this.options.directory ?? defaultDirectory();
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
  private finish(abort: AbortController, event: GenuiEngineJob): void {
    if (this.job?.abort === abort) this.job = undefined;
    this.emit(event);
    this.wake?.();
  }

  private async run(engine: GenuiEngine, abort: AbortController): Promise<void> {
    const limit = this.options.maxBytes ?? GENUI_ENGINE_MAX_BYTES;
    let expired = false;
    const timer = setTimeout(() => {
      expired = true;
      abort.abort();
    }, this.options.timeoutMs ?? GENUI_ENGINE_TIMEOUT_MS);
    const temporary = join(this.directory(), engine.id, `.tmp-${randomUUID()}`);
    const { id } = engine;
    try {
      let received = 0;
      let unpacked = 0;
      let shown = 0;
      const hashes: Record<string, string> = {};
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
      this.finish(abort, { id, state: "ready" });
    } catch (error: unknown) {
      await rm(temporary, { recursive: true, force: true }).catch(() => undefined);
      const code = error instanceof GenuiEngineFailure ? error.reason : "failed";
      if (expired) this.finish(abort, { id, state: "failed", code: "timeout" });
      else if (abort.signal.aborted) this.finish(abort, { id: null, state: "idle" });
      else this.finish(abort, { id, state: "failed", code });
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
