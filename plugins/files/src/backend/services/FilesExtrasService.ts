import "reflect-metadata";
import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { Service, service, type MaybeContextualArg } from "@decaf-ts/core";
import { ExtraFailure, FilesConflictError, FilesError, FilesNotFoundError } from "../../shared/errors";
import {
  FILES_EXTRA_MAX_BYTES,
  FILES_EXTRA_TIMEOUT_MS,
  FILES_EXTRAS,
  type FilesExtra,
  type FilesExtraJob,
  type FilesExtraModule,
  type FilesExtraRemoval,
  type FilesExtraState,
  type FilesExtraSummary,
} from "../../shared/extras";
import { fetchArchive, readArchive } from "../extra-archive";

/** Written last: without it an install does not exist. */
const MARKER = "INSTALLED.json";

/** Settings of {@link FilesExtrasService}; tests use a local list and short limits. */
export interface FilesExtrasOptions {
  /** Install folder; default `<harness home>/externals/files`. */
  readonly directory?: string;
  /** Harness home given by the host (`ctx.harnessHome`); used when `directory` is absent. */
  readonly harnessHome?: string;
  readonly extras?: readonly FilesExtra[];
  readonly maxBytes?: number;
  readonly timeoutMs?: number;
}

interface Job {
  readonly id: string;
  readonly abort: AbortController;
  done: Promise<void>;
}

const sha256 = (bytes: Buffer): string => createHash("sha256").update(bytes).digest("hex");

function defaultDirectory(harnessHome: string | undefined): string {
  if (typeof harnessHome !== "string" || !harnessHome.trim()) {
    throw new FilesError(
      "The harness home is not configured for the files extras",
      "FilesError",
      500
    );
  }
  return resolve(harnessHome.trim(), "externals", "files");
}

/**
 * @description Install, serve and remove the optional extras of the files panel
 * @summary Registered as `harness-files-extras`. One install runs at a time,
 * into `<harness home>/externals/files/<id>/<list version>/`, through a sibling
 * folder renamed when complete, so a failed or cancelled install leaves nothing
 * and keeps the earlier one.
 * @class FilesExtrasService
 * @extends Service
 * @category Plugins
 */
@service("harness-files-extras")
export class FilesExtrasService extends Service {
  private options: FilesExtrasOptions = {};
  private job?: Job;
  private event: FilesExtraJob = { id: null, state: "idle" };
  private readonly listeners = new Map<(job: FilesExtraJob) => void, (() => void) | undefined>();

  constructor() {
    super();
  }

  /**
   * @description Set the folder, list and limits, forgetting the last job
   * @param {FilesExtrasOptions} [options] - empty for the defaults.
   * @returns {FilesExtrasService} this service.
   */
  configure(options: FilesExtrasOptions = {}): FilesExtrasService {
    this.job?.abort.abort();
    this.job = undefined;
    this.options = options;
    this.event = { id: null, state: "idle" };
    return this;
  }

  /**
   * @description List the extras with their state
   * @returns {Promise<FilesExtraSummary[]>} one row per extra of the list.
   */
  list(): Promise<FilesExtraSummary[]> {
    return Promise.all(
      this.extras().map(async (extra) => ({
        id: extra.id,
        version: extra.version,
        state: await this.state(extra),
        bytes: extra.bytes,
        host: extra.host,
        licence: extra.licence,
        files: modules(extra),
      }))
    );
  }

  /** The install job as it is now. */
  get current(): FilesExtraJob {
    return this.event;
  }

  /**
   * @description Follow the install job, starting with its present state
   * @param {function(FilesExtraJob): void} listener - called with every change.
   * @param {function(): void} [onEnd] - called when the plugin stops.
   * @returns {function(): void} disposer.
   */
  subscribe(listener: (job: FilesExtraJob) => void, onEnd?: () => void): () => void {
    this.listeners.set(listener, onEnd);
    listener(this.event);
    return () => {
      this.listeners.delete(listener);
    };
  }

  /**
   * @description Start installing one extra
   * @param {string} id - extra of the list.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<object>} `started` false when the same extra already installs.
   * @throws {FilesNotFoundError} (404) unknown extra.
   * @throws {FilesConflictError} (409) another extra installs.
   */
  async install(
    id: string,
    ...args: MaybeContextualArg<any>
  ): Promise<{ started: boolean; job: FilesExtraJob }> {
    const { log } = (await this.logCtx(args, "install", true)).for(this.install);
    const extra = this.extra(id);
    if (this.job) {
      if (this.job.id !== id) throw new FilesConflictError("Another extra is being installed");
      return { started: false, job: this.event };
    }
    const job: Job = { id, abort: new AbortController(), done: Promise.resolve() };
    this.job = job;
    this.emit({ id: extra.id, state: "downloading", progress: 0 });
    job.done = this.run(extra, job.abort).then(() => {
      log.info("The extra install ended", { id, state: this.event.state, code: this.event.code });
    });
    return { started: true, job: this.event };
  }

  /**
   * @description Cancel the running install of one extra
   * @param {string} id - extra of the list.
   * @returns {Promise<FilesExtraJob>} the state once nothing of it is left.
   * @throws {FilesNotFoundError} (404) unknown extra.
   */
  async cancel(id: string): Promise<FilesExtraJob> {
    this.extra(id);
    const { job } = this;
    if (job?.id === id) {
      job.abort.abort();
      await job.done;
    }
    return this.event;
  }

  /**
   * @description Remove an installed extra
   * @param {string} id - extra of the list.
   * @returns {Promise<FilesExtraRemoval>} its state afterwards.
   * @throws {FilesNotFoundError} (404) unknown extra.
   * @throws {FilesConflictError} (409) it is being installed.
   */
  async remove(id: string): Promise<FilesExtraRemoval> {
    const extra = this.extra(id);
    if (this.job?.id === id) throw new FilesConflictError("The extra is being installed");
    await rm(join(this.directory(), extra.id), { recursive: true, force: true });
    return { id: extra.id, state: "absent" };
  }

  /**
   * @description Bytes of one listed file of an installed extra
   * @param {string} id - extra of the list.
   * @param {string} name - flat file name of the list.
   * @returns {Promise<Buffer>} the bytes, equal to what was installed.
   * @throws {FilesNotFoundError} (404) unknown or not installed.
   * @throws {FilesConflictError} (409) the file changed since the install.
   */
  async file(id: string, name: string): Promise<Buffer> {
    const extra = this.extra(id);
    const listed = modules(extra).some((module) => module.name === name);
    const hashes = listed ? await this.marker(extra) : undefined;
    if (!hashes) throw new FilesNotFoundError(`No such file of the extra ${extra.id}`);
    const bytes = await readFile(join(this.folder(extra), name)).catch(() => undefined);
    if (!bytes || sha256(bytes) !== hashes[name]) {
      throw new FilesConflictError(`The extra ${extra.id} is damaged; install it again`);
    }
    return bytes;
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

  private extras(): readonly FilesExtra[] {
    return this.options.extras ?? FILES_EXTRAS;
  }

  private extra(id: string): FilesExtra {
    const found = this.extras().find((extra) => extra.id === id);
    if (!found) throw new FilesNotFoundError("Unknown extra");
    return found;
  }

  private directory(): string {
    return this.options.directory ?? defaultDirectory(this.options.harnessHome);
  }

  private folder(extra: FilesExtra): string {
    return join(this.directory(), extra.id, extra.version);
  }

  private async marker(extra: FilesExtra): Promise<Record<string, string> | undefined> {
    try {
      return JSON.parse(await readFile(join(this.folder(extra), MARKER), "utf8")).files;
    } catch {
      return undefined;
    }
  }

  private async state(extra: FilesExtra): Promise<FilesExtraState> {
    if (this.job?.id === extra.id) return "installing";
    const hashes = await this.marker(extra);
    if (!hashes) return "absent";
    for (const { name } of modules(extra)) {
      const bytes = await readFile(join(this.folder(extra), name)).catch(() => undefined);
      if (!bytes || sha256(bytes) !== hashes[name]) return "damaged";
    }
    return "installed";
  }

  private emit(event: FilesExtraJob): void {
    this.event = event;
    for (const listener of [...this.listeners.keys()]) listener(event);
  }

  /** The job ends before its last state is told, so a list made on it is current. */
  private finish(abort: AbortController, event: FilesExtraJob): void {
    if (this.job?.abort === abort) this.job = undefined;
    this.emit(event);
  }

  private async run(extra: FilesExtra, abort: AbortController): Promise<void> {
    const limit = this.options.maxBytes ?? FILES_EXTRA_MAX_BYTES;
    let expired = false;
    const timer = setTimeout(() => {
      expired = true;
      abort.abort();
    }, this.options.timeoutMs ?? FILES_EXTRA_TIMEOUT_MS);
    const temporary = join(this.directory(), extra.id, `.tmp-${randomUUID()}`);
    const { id } = extra;
    try {
      let received = 0;
      let unpacked = 0;
      let shown = 0;
      const hashes: Record<string, string> = {};
      await mkdir(temporary, { recursive: true });
      for (const archive of extra.packages) {
        const bytes = await fetchArchive(
          archive.url,
          archive.integrity,
          limit - received,
          abort.signal,
          (size) => {
            received += size;
            const progress = Math.min(99, Math.floor((received * 100) / extra.bytes));
            if (progress <= shown) return;
            shown = progress;
            this.emit({ id, state: "downloading", progress: progress / 100 });
          }
        );
        this.emit({ id, state: "verifying" });
        const files = readArchive(bytes, archive.files.map((file) => file.path), limit);
        for (const { name, path } of archive.files) {
          const content = files.get(path) as Buffer;
          unpacked += content.length;
          if (unpacked > limit) throw new ExtraFailure("too-large", "The extra is too large");
          await writeFile(join(temporary, name), content);
          hashes[name] = sha256(content);
        }
        abort.signal.throwIfAborted();
      }
      this.emit({ id, state: "installing" });
      await writeFile(join(temporary, MARKER), JSON.stringify({ files: hashes }));
      abort.signal.throwIfAborted();
      await rm(this.folder(extra), { recursive: true, force: true });
      await rename(temporary, this.folder(extra));
      this.finish(abort, { id, state: "ready" });
    } catch (error: unknown) {
      await rm(temporary, { recursive: true, force: true }).catch(() => undefined);
      const code = error instanceof ExtraFailure ? error.reason : "failed";
      if (expired) this.finish(abort, { id, state: "failed", code: "timeout" });
      else if (abort.signal.aborted) this.finish(abort, { id: null, state: "idle" });
      else this.finish(abort, { id, state: "failed", code });
    } finally {
      clearTimeout(timer);
    }
  }
}

/** The servable files of an extra. */
function modules(extra: FilesExtra): FilesExtraModule[] {
  return extra.packages.flatMap((archive) =>
    archive.files.map((file) => ({ ...file, package: archive.name }))
  );
}
