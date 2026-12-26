import "reflect-metadata";
import { watch, type FSWatcher } from "node:fs";
import { lstat, realpath } from "node:fs/promises";
import { basename, isAbsolute, join, relative, sep } from "node:path";
import { Service, service, type MaybeContextualArg } from "@decaf-ts/core";
import {
  FilesForbiddenError,
  FilesStreamLimitError,
  FilesValidationError,
} from "../../shared/errors";
import { WORKSPACE_FILES_CHANGE_LIMITS } from "../../shared/workspace-files";
import { resolveRegisteredWorkspaceRoot } from "../workspace-root";

/**
 * @description Stream of directory change frames
 * @summary Returned by {@link FileWatchService.openChanges}. `onDirsChanged`
 * registers the listener that receives coalesced `{ dirs }` changes; `close`
 * unsubscribes every directory and closes the `fs.watch` handles whose last
 * subscriber left.
 * @interface FileWatchStream
 * @memberOf module:harness-files
 */
export interface FileWatchStream {
  /** Workspace id the stream watches. */
  readonly workspaceId: string;
  /** Normalized workspace-relative directories the stream names. */
  readonly dirs: readonly string[];
  /**
   * Register a listener for coalesced change frames.
   * @param {function(readonly string[]): void} listener - receives the changed directory names.
   * @returns {() => void} a disposer that removes the listener.
   */
  onDirsChanged(listener: (dirs: readonly string[]) => void): () => void;
  /** Close the stream and release its directory subscriptions. */
  close(): void;
}

interface WatchSubscription {
  readonly relative: string;
  readonly stream: WatchStream;
}

interface DirectoryWatch {
  readonly path: string;
  readonly watcher: FSWatcher;
  readonly subscribers: Set<WatchSubscription>;
  closed: boolean;
}

/**
 * @description Watch seam used by {@link FileWatchService}
 * @summary Defaults to `node:fs.watch`; injectable through
 * {@link FileWatchService.configure} so tests can count handles and closes.
 * @typedef {Function} FileWatchFn
 * @memberOf module:harness-files
 */
export type FileWatchFn = (
  path: string,
  options: { persistent: boolean },
  listener: (event: string, filename: string | Buffer | null) => void
) => FSWatcher;

/**
 * @description Injectable overrides of {@link FileWatchService}
 * @interface FileWatchServiceOptions
 * @memberOf module:harness-files
 */
export interface FileWatchServiceOptions {
  /** Directory watch function; defaults to `node:fs.watch`. */
  readonly watch?: FileWatchFn;
}

function insideRoot(root: string, target: string): boolean {
  const confined = relative(root, target);
  return (
    confined === "" ||
    (confined !== ".." &&
      !confined.startsWith(`..${sep}`) &&
      !isAbsolute(confined))
  );
}

function normalizeWatchDir(value: string): string {
  if (value.includes("\0")) {
    throw new FilesValidationError("A dir value must not contain NUL");
  }
  const trimmed = value.trim();
  if (trimmed.length === 0) {
    throw new FilesValidationError("A dir value must not be empty");
  }
  const slashed = trimmed.replace(/\\/g, "/");
  if (
    isAbsolute(trimmed) ||
    isAbsolute(slashed) ||
    /^(?:\/|~|[A-Za-z]:)/.test(slashed)
  ) {
    throw new FilesValidationError(
      `The dir value "${value}" must be workspace-relative`
    );
  }
  const segments = slashed
    .split("/")
    .filter((segment) => segment !== "" && segment !== ".");
  if (segments.some((segment) => segment === "..")) {
    throw new FilesValidationError(
      `The dir value "${value}" must not contain '..'`
    );
  }
  return segments.length === 0 ? "." : segments.join("/");
}

/**
 * @description Validate and normalize the directories of a change stream
 * @summary Accepts one string or a list of 1 to 64 values; refuses an empty
 * list, an empty value, an absolute value, NUL, a `..` segment and more than
 * 64 values with a 400 {@link FilesValidationError}. `.` names the root;
 * duplicates collapse in first-seen order.
 * @param {unknown} raw - one directory or a list of them.
 * @returns {string[]} normalized workspace-relative directories (`.` for the root).
 * @throws {FilesValidationError} when a value is invalid.
 * @function normalizeWatchDirs
 * @memberOf module:harness-files
 */
export function normalizeWatchDirs(raw: unknown): string[] {
  const values =
    raw === undefined || raw === null
      ? []
      : typeof raw === "string"
        ? [raw]
        : Array.isArray(raw)
          ? raw
          : (() => {
              throw new FilesValidationError(
                "The dir parameter must be a string or a list of strings"
              );
            })();
  if (values.length === 0) {
    throw new FilesValidationError(
      "At least one dir parameter is required"
    );
  }
  if (values.length > WORKSPACE_FILES_CHANGE_LIMITS.maxDirs) {
    throw new FilesValidationError(
      `At most ${WORKSPACE_FILES_CHANGE_LIMITS.maxDirs} dir values are allowed`
    );
  }
  const dirs: string[] = [];
  const seen = new Set<string>();
  for (const value of values) {
    if (typeof value !== "string") {
      throw new FilesValidationError("Every dir value must be a string");
    }
    const dir = normalizeWatchDir(value);
    if (seen.has(dir)) continue;
    seen.add(dir);
    dirs.push(dir);
  }
  return dirs;
}

class WatchStream implements FileWatchStream {
  private readonly listeners = new Set<(dirs: readonly string[]) => void>();
  private readonly releases: Array<() => void> = [];
  private readonly pending = new Set<string>();
  private timer: ReturnType<typeof setTimeout> | undefined;
  private closed = false;

  constructor(
    readonly workspaceId: string,
    readonly dirs: readonly string[],
    private readonly onClose: () => void
  ) {}

  attach(release: () => void): void {
    this.releases.push(release);
  }

  notify(relativeDir: string): void {
    if (this.closed) return;
    this.pending.add(relativeDir);
    if (this.timer !== undefined) return;
    this.timer = setTimeout(() => {
      this.timer = undefined;
      if (this.closed) return;
      const dirs = [...this.pending].sort();
      this.pending.clear();
      for (const listener of [...this.listeners]) listener(dirs);
    }, WORKSPACE_FILES_CHANGE_LIMITS.coalesceMs);
    this.timer.unref?.();
  }

  onDirsChanged(listener: (dirs: readonly string[]) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  close(): void {
    if (this.closed) return;
    this.closed = true;
    if (this.timer !== undefined) clearTimeout(this.timer);
    this.timer = undefined;
    this.pending.clear();
    for (const release of this.releases) release();
    this.releases.length = 0;
    this.listeners.clear();
    this.onClose();
  }
}

/**
 * @description Workspace directory watcher
 * @summary Registered as `harness-files-watch`. Holds one non-recursive
 * `fs.watch` handle per named directory with `persistent: false`, shared by
 * every subscriber and closed when the last one unsubscribes. Each stream
 * coalesces changes over 200 ms and names the normalized workspace-relative
 * directories that changed. A directory that disappears drops its watch
 * without ending the stream.
 * @class FileWatchService
 * @extends Service
 * @category Plugins
 * @example
 * ```typescript
 * import { Service } from "@decaf-ts/core";
 * import type { FileWatchService } from "@decaf-ts/harness-files";
 *
 * const watch = Service.get<FileWatchService>("harness-files-watch");
 * const stream = await watch.openChanges("w1", ["."]);
 * stream.onDirsChanged((dirs) => console.log(dirs));
 * ```
 */
/**
 * @description Check the directories of a change stream before it opens
 * @summary Resolves the workspace root through `harness-workspace-registry`
 * (`requireRoot`, 404) and checks that every directory's realpath stays
 * inside the canonical workspace root (403).
 * @param {string} workspaceId - registered workspace id.
 * @param {readonly string[]} dirs - normalized workspace-relative directories.
 * @returns {Promise<Array<{relative: string; path?: string}>>} the confined targets.
 * @throws {WorkspaceError} (404) for an unknown workspace.
 * @throws {FilesForbiddenError} (403) when a directory resolves outside the workspace.
 * @function validateWatchDirs
 * @memberOf module:harness-files
 */
export async function validateWatchDirs(
  workspaceId: string,
  dirs: readonly string[]
): Promise<Array<{ relative: string; path?: string }>> {
  const root = await resolveRegisteredWorkspaceRoot(workspaceId);
  const targets: Array<{ relative: string; path?: string }> = [];
  for (const dir of dirs) {
    const target = dir === "." ? root : join(root, ...dir.split("/"));
    let canonical: string | undefined;
    try {
      canonical = await realpath(target);
    } catch {
      canonical = undefined;
    }
    if (canonical !== undefined && !insideRoot(root, canonical)) {
      throw new FilesForbiddenError(
        `The directory "${dir}" escapes the workspace`
      );
    }
    targets.push({ relative: dir, path: canonical });
  }
  return targets;
}

@service("harness-files-watch")
export class FileWatchService extends Service {
  private readonly watchers = new Map<string, DirectoryWatch>();
  private readonly streamsByWorkspace = new Map<string, Set<WatchStream>>();
  private options: FileWatchServiceOptions = {};

  constructor() {
    super();
  }

  /**
   * @description Replace the injectable dir-watch seam
   * @param {FileWatchServiceOptions} options - overrides merged into the current options.
   * @returns {FileWatchService} this service for chaining.
   */
  configure(options: FileWatchServiceOptions): FileWatchService {
    this.options = { ...this.options, ...options };
    return this;
  }

  /**
   * @description Reset every injected seam to its default
   * @returns {FileWatchService} this service for chaining.
   */
  reset(): FileWatchService {
    this.options = {};
    return this;
  }

  /**
   * @description Open one change stream for the named workspace directories
   * @summary Validates `rawDirs` with {@link normalizeWatchDirs} (400),
   * checks the directories with {@link validateWatchDirs} (404, 403), enforces
   * at most {@link WORKSPACE_FILES_CHANGE_LIMITS.maxStreamsPerWorkspace}
   * open streams per workspace (429; the updates entry opens one for each folder), and subscribes the directories to
   * shared `fs.watch` handles. A directory missing at open time gets no handle;
   * the stream stays open.
   * @param {string} workspaceId - registered workspace id.
   * @param {unknown} rawDirs - raw `dir` query parameter (1-64 values).
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<FileWatchStream>} the open stream; close it to release its watches.
   * @throws {FilesValidationError} (400) for invalid directories.
   * @throws {WorkspaceError} (404) for an unknown workspace.
   * @throws {FilesForbiddenError} (403) when a directory resolves outside the workspace.
   * @throws {FilesStreamLimitError} (429) when the workspace already holds its limit of streams.
   */
  async openChanges(
    workspaceId: string,
    rawDirs: unknown,
    ...args: MaybeContextualArg<any>
  ): Promise<FileWatchStream> {
    const { log } = this.logCtx(args, this.openChanges);
    const dirs = normalizeWatchDirs(rawDirs);
    const targets = await validateWatchDirs(workspaceId, dirs);
    const active = this.streamsByWorkspace.get(workspaceId) ?? new Set();
    if (active.size >= WORKSPACE_FILES_CHANGE_LIMITS.maxStreamsPerWorkspace) {
      throw new FilesStreamLimitError(
        `At most ${WORKSPACE_FILES_CHANGE_LIMITS.maxStreamsPerWorkspace} watched folders are allowed per workspace`
      );
    }
    const stream = new WatchStream(workspaceId, dirs, () => {
      const streams = this.streamsByWorkspace.get(workspaceId);
      if (!streams) return;
      streams.delete(stream);
      if (streams.size === 0) this.streamsByWorkspace.delete(workspaceId);
    });
    active.add(stream);
    this.streamsByWorkspace.set(workspaceId, active);
    for (const target of targets) {
      if (target.path === undefined) continue;
      const release = this.subscribe(target.path, target.relative, stream, (message) =>
        log.warn(message)
      );
      if (release !== undefined) stream.attach(release);
    }
    log.debug("Opened workspace change stream", {
      workspaceId,
      dirs: dirs.length,
    });
    return stream;
  }

  /**
   * @description Close every open change stream
   * @summary Used when the plugin is disabled so no watcher survives the
   * plugin lifetime.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {void}
   */
  closeAll(...args: MaybeContextualArg<any>): void {
    const { log } = this.logCtx(args, this.closeAll);
    for (const streams of [...this.streamsByWorkspace.values()]) {
      for (const stream of [...streams]) stream.close();
    }
    for (const entry of [...this.watchers.values()]) {
      if (!entry.closed) {
        entry.closed = true;
        try {
          entry.watcher.close();
        } catch {
          // The watcher may already be closed.
        }
        entry.subscribers.clear();
      }
    }
    this.watchers.clear();
    this.streamsByWorkspace.clear();
    log.debug("Closed all workspace change streams");
  }

  private subscribe(
    path: string,
    relativeDir: string,
    stream: WatchStream,
    warn: (message: string) => void
  ): (() => void) | undefined {
    const entry = this.acquire(path, warn);
    if (entry === undefined) return undefined;
    const subscription: WatchSubscription = { relative: relativeDir, stream };
    entry.subscribers.add(subscription);
    return () => {
      if (entry.closed) return;
      entry.subscribers.delete(subscription);
      if (entry.subscribers.size === 0) this.drop(entry);
    };
  }

  private acquire(
    path: string,
    warn: (message: string) => void
  ): DirectoryWatch | undefined {
    const existing = this.watchers.get(path);
    if (existing !== undefined && !existing.closed) return existing;
    const holder: { entry?: DirectoryWatch } = {};
    let watcher: FSWatcher;
    try {
      const watchFn = this.options.watch ?? watch;
      watcher = watchFn(path, { persistent: false }, (event, filename) => {
        if (holder.entry !== undefined) {
          this.onRawEvent(holder.entry, event, filename);
        }
      });
    } catch (error: unknown) {
      warn(
        `Cannot watch directory "${path}": ${
          error instanceof Error ? error.message : String(error)
        }`
      );
      return undefined;
    }
    holder.entry = { path, watcher, subscribers: new Set(), closed: false };
    watcher.on("error", () => {
      if (holder.entry !== undefined) this.drop(holder.entry);
    });
    this.watchers.set(path, holder.entry);
    return holder.entry;
  }

  private onRawEvent(
    entry: DirectoryWatch,
    event: string,
    filename: string | Buffer | null
  ): void {
    if (entry.closed) return;
    const name = filename === null ? undefined : filename.toString();
    if (event === "rename" && name === basename(entry.path)) {
      // Deleting the watched directory itself reports a rename of its basename;
      // drop the watch if it is gone, without ending the stream.
      void lstat(entry.path)
        .then(() => this.notifySubscribers(entry))
        .catch(() => this.drop(entry));
      return;
    }
    this.notifySubscribers(entry);
  }

  private notifySubscribers(entry: DirectoryWatch): void {
    if (entry.closed) return;
    for (const subscription of [...entry.subscribers]) {
      subscription.stream.notify(subscription.relative);
    }
  }

  private drop(entry: DirectoryWatch): void {
    if (entry.closed) return;
    entry.closed = true;
    try {
      entry.watcher.close();
    } catch {
      // The watcher may already be closed.
    }
    entry.subscribers.clear();
    if (this.watchers.get(entry.path) === entry) {
      this.watchers.delete(entry.path);
    }
  }
}
