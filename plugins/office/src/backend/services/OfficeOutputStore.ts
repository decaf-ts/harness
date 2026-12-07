/**
 * @module harness-office/backend/services/OfficeOutputStore
 * @summary Bounded, contained filesystem store for converted and recalculated
 * documents. Outputs live outside the workspace under the plugin's private
 * directory, are namespaced per owner, and are deleted on retention, on owner
 * release, or when the store exceeds its byte budget.
 */
import { promises as fs } from "node:fs";
import { mkdirSync } from "node:fs";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { randomUUID } from "node:crypto";
import {
  OfficeOutputTooLargeError,
  OfficeSandboxError,
  OfficeValidationError,
  asOfficeError,
} from "../../shared/errors";

/**
 * @description Options for one {@link OfficeOutputStore}.
 * @interface OfficeOutputStoreOptions
 */
export interface OfficeOutputStoreOptions {
  /** Absolute directory holding converted and recalculated files. */
  readonly root: string;
  /** Milliseconds a file is retained after its last write. */
  readonly retentionMs?: number;
  /** Maximum bytes across retained files. */
  readonly maxBytes?: number;
  /** Clock used for retention bookkeeping; defaults to `Date.now`. */
  readonly clock?: () => number;
}

interface StoredEntry {
  readonly path: string;
  readonly owner: string;
  bytes: number;
  at: number;
  timer?: ReturnType<typeof setTimeout>;
}

/**
 * @description Result of saving one output file.
 * @interface OfficeSavedFile
 */
export interface OfficeSavedFile {
  /** Absolute canonical path of the saved file. */
  readonly path: string;
  /** Complete file bytes. */
  readonly bytes: number;
}

function isContained(root: string, target: string): boolean {
  const rel = relative(root, target);
  return rel === "" || (rel !== ".." && !rel.startsWith(`..${sep}`) && !isAbsolute(rel));
}

function assertSegment(value: string, kind: string): void {
  if (
    typeof value !== "string" ||
    value.trim() === "" ||
    value === "." ||
    value === ".." ||
    value.includes("/") ||
    value.includes("\\") ||
    value.includes("\0")
  ) {
    throw new OfficeValidationError(
      `invalid office output ${kind}: ${JSON.stringify(value)}`
    );
  }
}

/**
 * @description Contained output store with bounded retention.
 * @class OfficeOutputStore
 */
export class OfficeOutputStore {
  private readonly root: string;
  private readonly retentionMs: number;
  private readonly maxBytes: number;
  private readonly clock: () => number;
  private readonly entries = new Map<string, StoredEntry>();
  private totalBytes = 0;
  private disposed = false;

  constructor(options: OfficeOutputStoreOptions) {
    if (!options || typeof options.root !== "string" || options.root === "") {
      throw new OfficeValidationError("the office output root is required");
    }
    if (!isAbsolute(options.root)) {
      throw new OfficeValidationError("the office output root must be absolute");
    }
    this.root = resolve(options.root);
    this.retentionMs = options.retentionMs ?? 24 * 60 * 60 * 1000;
    this.maxBytes = options.maxBytes ?? 512 * 1024 * 1024;
    this.clock = options.clock ?? Date.now;
  }

  /**
   * @description Create the output root.
   * @returns {Promise<void>}
   * @throws {OfficeSandboxError} when the directory cannot be created.
   */
  async initialize(): Promise<void> {
    try {
      mkdirSync(this.root, { recursive: true });
    } catch (error: unknown) {
      throw asOfficeError(error, "cannot create the office output root", "unavailable");
    }
  }

  /**
   * @description Save one output file for an owner.
   * @param {string} owner - opaque owner segment, normally a session id.
   * @param {string} name - file name without directories.
   * @param {Uint8Array} data - complete file bytes.
   * @returns {Promise<OfficeSavedFile>} the saved path and size.
   * @throws {OfficeValidationError} when the owner or name is unsafe.
   * @throws {OfficeOutputTooLargeError} when the file or store budget would be exceeded.
   */
  async save(owner: string, name: string, data: Uint8Array): Promise<OfficeSavedFile> {
    if (this.disposed) {
      throw new OfficeSandboxError("the office output store is disposed", "unavailable");
    }
    assertSegment(owner, "owner");
    assertSegment(name, "file name");
    if (!(data instanceof Uint8Array)) {
      throw new OfficeValidationError("the office output must be bytes");
    }
    if (data.byteLength > this.maxBytes) {
      throw new OfficeOutputTooLargeError(
        `the office output is ${data.byteLength} bytes, above the ${this.maxBytes}-byte store budget`
      );
    }
    const directory = join(this.root, owner);
    const target = join(directory, name);
    if (!isContained(this.root, target)) {
      throw new OfficeSandboxError(
        `refusing to write "${name}": the path is outside the output store`,
        "sandbox-denied"
      );
    }
    await fs.mkdir(directory, { recursive: true, mode: 0o700 });
    if (!isContained(this.root, await fs.realpath(directory))) {
      throw new OfficeSandboxError(
        `refusing to write "${name}": the output directory escapes the store`,
        "sandbox-denied"
      );
    }
    this.prune(data.byteLength);
    const temporary = join(
      dirname(target),
      `.${name}.${randomUUID()}.tmp`
    );
    try {
      await fs.writeFile(temporary, data, { mode: 0o600, flag: "wx" });
      await fs.rename(temporary, target);
    } catch (error: unknown) {
      await fs.rm(temporary, { force: true }).catch(() => undefined);
      throw asOfficeError(error, `cannot save office output "${name}"`, "invalid-output");
    }
    this.track(target, owner, data.byteLength);
    return { path: target, bytes: data.byteLength };
  }

  /**
   * @description Delete every file owned by `owner`.
   * @param {string} owner - owner segment used on save.
   * @returns {Promise<void>}
   */
  async release(owner: string): Promise<void> {
    let safe = true;
    try {
      assertSegment(owner, "owner");
    } catch {
      safe = false;
    }
    if (!safe) return;
    for (const entry of [...this.entries.values()]) {
      if (entry.owner === owner) await this.remove(entry);
    }
    const directory = join(this.root, owner);
    if (isContained(this.root, directory)) {
      await fs.rm(directory, { recursive: true, force: true }).catch(() => undefined);
    }
  }

  /**
   * @description Stop retention timers and remove every retained file.
   * @returns {Promise<void>}
   */
  async dispose(): Promise<void> {
    if (this.disposed) return;
    this.disposed = true;
    for (const entry of [...this.entries.values()]) {
      if (entry.timer) clearTimeout(entry.timer);
      await fs.rm(entry.path, { force: true }).catch(() => undefined);
    }
    this.entries.clear();
    this.totalBytes = 0;
  }

  private track(path: string, owner: string, bytes: number): void {
    const existing = this.entries.get(path);
    if (existing?.timer) clearTimeout(existing.timer);
    const entry: StoredEntry = {
      path,
      owner,
      bytes,
      at: this.clock(),
    };
    const timer = setTimeout(() => {
      void this.remove(entry);
    }, this.retentionMs);
    timer.unref?.();
    entry.timer = timer;
    this.entries.set(path, entry);
    this.totalBytes += bytes;
  }

  private prune(incoming: number): void {
    while (
      this.totalBytes + incoming > this.maxBytes &&
      this.entries.size > 0
    ) {
      const oldest = [...this.entries.values()].sort((a, b) => a.at - b.at)[0];
      if (!oldest) return;
      if (oldest.timer) clearTimeout(oldest.timer);
      this.entries.delete(oldest.path);
      this.totalBytes -= oldest.bytes;
      void fs.rm(oldest.path, { force: true }).catch(() => undefined);
    }
  }

  private async remove(entry: StoredEntry): Promise<void> {
    if (!this.entries.has(entry.path)) return;
    if (entry.timer) clearTimeout(entry.timer);
    this.entries.delete(entry.path);
    this.totalBytes -= entry.bytes;
    await fs.rm(entry.path, { force: true }).catch(() => undefined);
  }
}
