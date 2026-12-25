import { randomBytes } from "node:crypto";
import { constants as fsConstants, realpathSync } from "node:fs";
import {
  access,
  chmod,
  mkdir,
  open,
  readdir,
  readlink,
  realpath,
  rename,
  rm,
  stat,
  writeFile,
  type FileHandle,
} from "node:fs/promises";
import {
  basename,
  dirname,
  isAbsolute,
  join,
  parse,
  relative,
  resolve,
  sep,
} from "node:path";
import { HarnessError } from "../../../shared/errors";

export interface FileSystemServiceOptions {
  workspaceRoot: string;
  maxReadBytes?: number;
  maxWriteBytes?: number;
  maxReadLines?: number;
  maxLineLength?: number;
  maxListEntries?: number;
  binaryProbeBytes?: number;
}

export const DEFAULT_FILE_SYSTEM_LIMITS = {
  maxReadBytes: 1_048_576,
  maxWriteBytes: 1_048_576,
  maxReadLines: 2_000,
  maxLineLength: 2_000,
  maxListEntries: 1_000,
  binaryProbeBytes: 8_192,
};

export type FsEntryType = "file" | "directory" | "symlink" | "other";

export interface FsMeta {
  path: string;
  relativePath: string;
  type: FsEntryType;
  size: number;
  mtimeMs: number;
  binary: boolean | null;
  workspace: string;
}

export interface FsListEntry {
  name: string;
  path: string;
  relativePath: string;
  type: FsEntryType;
}

export interface FsListResult {
  path: string;
  relativePath: string;
  depth: number;
  entries: FsListEntry[];
  truncated: boolean;
  workspace: string;
}

export interface FsReadLine {
  number: number;
  text: string;
}

export interface FsReadResult {
  path: string;
  relativePath: string;
  text: string;
  content: string;
  offset: number;
  lines: FsReadLine[];
  totalLines: number;
  totalBytes: number;
  bytes: number;
  truncated: boolean;
  truncatedByLines: boolean;
  truncatedByBytes: boolean;
  truncatedByLineLength: boolean;
  binary: false;
  workspace: string;
}

export interface FsWriteResult {
  path: string;
  relativePath: string;
  bytes: number;
  workspace: string;
}

export interface FsEditSuccess {
  ok: true;
  path: string;
  relativePath: string;
  replacements: number;
  occurrences: number;
  bytesBefore: number;
  bytesAfter: number;
  workspace: string;
}

export interface FsEditFailure {
  ok: false;
  code: "FS_EDIT_EMPTY" | "FS_EDIT_NOT_FOUND" | "FS_AMBIGUOUS_EDIT";
  message: string;
  replacements: number;
  path: string;
  relativePath: string;
  lines: number[];
  workspace: string;
}

export type FsEditResult = FsEditSuccess | FsEditFailure;

export class FileSystemError extends HarnessError {
  readonly fsCode: string;
  readonly details: Record<string, any>;

  constructor(
    fsCode: string,
    message: string,
    details: Record<string, any> = {},
    code: number = 500
  ) {
    super(message, "FileSystemError", code);
    this.fsCode = fsCode;
    this.details = details;
  }
}

export function isFileSystemError(error: unknown): error is FileSystemError {
  return error instanceof FileSystemError;
}

/**
 * Normalize a Node filesystem error into a typed {@link FileSystemError}.
 */
export function asFileSystemError(
  error: unknown,
  requested: string,
  fallbackCode = "FS_IO_ERROR"
): FileSystemError {
  if (error instanceof FileSystemError) return error;
  const code = (error as NodeJS.ErrnoException)?.code;
  if (code === "ENOENT") {
    return new FileSystemError(
      "FS_NOT_FOUND",
      `Path "${requested}" does not exist`,
      { path: requested },
      404
    );
  }
  if (code === "EACCES" || code === "EPERM") {
    return new FileSystemError(
      "FS_PERMISSION_DENIED",
      `Permission denied for "${requested}"`,
      { path: requested },
      403
    );
  }
  if (code === "EISDIR") {
    return new FileSystemError(
      "FS_NOT_FILE",
      `"${requested}" is not a file`,
      { path: requested },
      400
    );
  }
  const detail = error instanceof Error ? error.message : String(error);
  return new FileSystemError(fallbackCode, detail, { path: requested });
}

export function isPathInside(root: string, target: string): boolean {
  const relationship = relative(resolve(root), resolve(target));
  return (
    relationship !== ".." &&
    !relationship.startsWith(`..${sep}`) &&
    !isAbsolute(relationship)
  );
}

/** Links followed to find where a path leads, so that a loop of links ends. */
const MAX_LINKS = 40;

/** What `readlink` answers for an entry that is missing or is not a link. */
const NOT_A_LINK: ReadonlySet<string | undefined> = new Set([
  "ENOENT",
  "ENOTDIR",
  "EINVAL",
  "UNKNOWN",
]);

function linkError(message: string): FileSystemError {
  return new FileSystemError("FS_PATH_ESCAPE", message, {}, 403);
}

/**
 * `target` with every link on the way followed, also one that leads to nothing.
 * One segment at a time, because a `..` after a link leaves the folder the link
 * leads to, not the one it is written in. When `tolerateUnreadable` is set, a
 * segment whose link cannot be read is kept as written so the caller can judge
 * its nearest resolvable parent; a loop of links still throws.
 */
async function followLinks(
  target: string,
  tolerateUnreadable = false
): Promise<string> {
  const segments = (path: string): string[] =>
    path.split(sep === "\\" ? /[\\/]/ : sep);
  const { root } = parse(target);
  const pending = segments(target.slice(root.length));
  let current = root;
  let links = 0;
  while (pending.length) {
    const segment = pending.shift();
    if (!segment || segment === ".") continue;
    if (segment === "..") {
      current = dirname(current);
      continue;
    }
    const entry = join(current, segment);
    let link: string;
    try {
      link = await readlink(entry);
    } catch (error: unknown) {
      if (!NOT_A_LINK.has((error as NodeJS.ErrnoException)?.code)) {
        if (tolerateUnreadable) {
          current = entry;
          continue;
        }
        throw linkError(`"${entry}" could not be resolved`);
      }
      current = entry;
      continue;
    }
    links += 1;
    if (links > MAX_LINKS) {
      throw linkError(`"${target}" goes through too many links`);
    }
    const linkRoot = parse(link).root;
    if (linkRoot) current = resolve(current, linkRoot);
    pending.unshift(...segments(link.slice(linkRoot.length)));
  }
  return current;
}

/**
 * @description Where a write to a path lands, whether or not that place exists yet
 * @param {string} target - absolute path.
 * @returns {Promise<string>} the path with every link followed.
 * @throws {FileSystemError} `FS_PATH_ESCAPE` (403) for a loop of links.
 * @function realTarget
 * @category Tools
 */
export async function realTarget(target: string): Promise<string> {
  return resolveRealTarget(target, false);
}

/**
 * @description Where a path lands, judging its nearest parent that can be read
 * @summary Like {@link realTarget}, but a folder on the way that cannot be read
 * keeps its remaining segments as written instead of failing: the path is
 * resolved up to the nearest parent that resolves. A loop of links still throws.
 * @param {string} target - absolute path.
 * @returns {Promise<string>} the path with every readable link followed and the
 * unreadable part appended to its nearest resolvable parent.
 * @throws {FileSystemError} `FS_PATH_ESCAPE` (403) for a loop of links.
 * @function realTargetNearest
 * @category Tools
 */
export async function realTargetNearest(target: string): Promise<string> {
  return resolveRealTarget(target, true);
}

async function resolveRealTarget(
  target: string,
  tolerateUnreadable: boolean
): Promise<string> {
  const whole = await realpath(target).catch(() => undefined);
  if (whole !== undefined) return whole;
  let current = await followLinks(resolve(target), tolerateUnreadable);
  const missing: string[] = [];
  for (;;) {
    try {
      return resolve(await realpath(current), ...missing);
    } catch {
      const parent = dirname(current);
      if (parent === current) return resolve(current, ...missing);
      missing.unshift(basename(current));
      current = parent;
    }
  }
}

export function resolveWorkspacePath(
  workspaceRoot: string,
  requested: string
): string {
  if (!requested || typeof requested !== "string") {
    throw new HarnessError("A workspace path is required");
  }
  if (requested.includes("\0")) {
    throw new FileSystemError(
      "FS_INVALID_PATH",
      "Workspace paths cannot contain NUL bytes",
      { path: requested },
      400
    );
  }
  const root = resolve(workspaceRoot);
  const target = resolve(root, requested);
  if (!isPathInside(root, target)) {
    throw new FileSystemError(
      "FS_PATH_ESCAPE",
      `Path "${requested}" escapes the workspace root "${root}"`,
      { path: target, root },
      403
    );
  }
  return target;
}

function entryType(dirent: {
  isFile(): boolean;
  isDirectory(): boolean;
  isSymbolicLink(): boolean;
}): FsEntryType {
  if (dirent.isDirectory()) return "directory";
  if (dirent.isFile()) return "file";
  if (dirent.isSymbolicLink()) return "symlink";
  return "other";
}

function isBinaryBuffer(buffer: Buffer): boolean {
  for (let index = 0; index < buffer.length; index += 1) {
    if (buffer[index] === 0) return true;
  }
  return false;
}

function positionOf(content: string, search: string): number[] {
  const offsets: number[] = [];
  if (search.length === 0) return offsets;
  let cursor = 0;
  while (cursor <= content.length) {
    const match = content.indexOf(search, cursor);
    if (match < 0) break;
    offsets.push(match);
    cursor = match + search.length;
  }
  return offsets;
}

function lineNumberAt(content: string, offset: number): number {
  let line = 1;
  for (let cursor = 0; cursor < offset; cursor += 1) {
    if (content[cursor] === "\n") line += 1;
  }
  return line;
}

function positiveInteger(value: unknown, fallback: number): number {
  return Number.isInteger(value) && (value as number) > 0
    ? (value as number)
    : fallback;
}

const READ_FLAGS =
  fsConstants.O_RDONLY |
  (fsConstants.O_NOFOLLOW ?? 0) |
  (fsConstants.O_NONBLOCK ?? 0);

/** Kernel path of an open descriptor, or `null` where `/proc` is unavailable. */
async function openedPath(fd: number): Promise<string | null> {
  if (process.platform !== "linux") return null;
  return readlink(`/proc/self/fd/${fd}`).catch(() => null);
}

async function readHead(
  handle: FileHandle,
  maxBytes: number
): Promise<Buffer> {
  if (maxBytes <= 0) return Buffer.alloc(0);
  const buffer = Buffer.allocUnsafe(maxBytes);
  const { bytesRead } = await handle.read(buffer, 0, maxBytes, 0);
  return buffer.subarray(0, bytesRead);
}

/**
 * Writes a temporary file beside `name` and renames it over it, so a reader
 * sees the old content or the new one. `directory` is the path of a proven
 * folder; `mode` is the mode of the file being replaced, kept on the new one.
 */
async function atomicWrite(
  directory: string,
  name: string,
  content: string,
  mode?: number
): Promise<void> {
  const temporary = join(
    directory,
    `.${randomBytes(8).toString("hex")}.harness-tmp`
  );
  try {
    // born no more open than the final mode; chmod restores what umask removed
    await writeFile(temporary, content, {
      encoding: "utf8",
      flag: "wx",
      mode: mode === undefined ? undefined : mode & 0o777,
    });
    if (mode !== undefined) await chmod(temporary, mode & 0o7777);
    await rename(temporary, join(directory, name));
  } catch (error) {
    await rm(temporary, { force: true }).catch(() => undefined);
    throw error;
  }
}

export class FileSystemService {
  private readonly root: string;
  /** Whether a path that became a link is refused instead of followed. */
  private exact = false;
  /** Root the paths of the results are relative to. */
  private shownRoot: string;
  readonly maxReadBytes: number;
  readonly maxWriteBytes: number;
  readonly maxReadLines: number;
  readonly maxLineLength: number;
  readonly maxListEntries: number;
  readonly binaryProbeBytes: number;

  constructor(options: FileSystemServiceOptions) {
    this.root = resolve(options.workspaceRoot);
    this.shownRoot = this.root;
    this.maxReadBytes =
      options.maxReadBytes ?? DEFAULT_FILE_SYSTEM_LIMITS.maxReadBytes;
    this.maxWriteBytes =
      options.maxWriteBytes ?? DEFAULT_FILE_SYSTEM_LIMITS.maxWriteBytes;
    this.maxReadLines =
      options.maxReadLines ?? DEFAULT_FILE_SYSTEM_LIMITS.maxReadLines;
    this.maxLineLength =
      options.maxLineLength ?? DEFAULT_FILE_SYSTEM_LIMITS.maxLineLength;
    this.maxListEntries =
      options.maxListEntries ?? DEFAULT_FILE_SYSTEM_LIMITS.maxListEntries;
    this.binaryProbeBytes =
      options.binaryProbeBytes ?? DEFAULT_FILE_SYSTEM_LIMITS.binaryProbeBytes;
  }

  get workspaceRoot(): string {
    return this.root;
  }

  resolve(requested: string): string {
    return resolveWorkspacePath(this.root, requested);
  }

  /**
   * @description The service to write one path that was already checked
   * @summary Same limits. No link is followed any more: a file or a folder on the
   * way that became one after the check is refused. A path outside this root, which
   * only the sandbox decision allows, is rooted at its own folder.
   * @param {string} file - real path that was checked.
   * @return {FileSystemService} a service for that file.
   */
  exactly(file: string): FileSystemService {
    const service = new FileSystemService({
      workspaceRoot: isPathInside(this.root, file) ? this.root : dirname(file),
      maxReadBytes: this.maxReadBytes,
      maxWriteBytes: this.maxWriteBytes,
    });
    service.exact = true;
    service.shownRoot = this.root;
    return service;
  }

  /** Path of a written file as a result shows it: relative to the root, also when the root is a link; absolute when it is outside. */
  private shown(target: string): string {
    const roots = [this.shownRoot];
    try {
      const real = realpathSync(this.shownRoot);
      if (real !== this.shownRoot) roots.push(real);
    } catch {
      // A missing root keeps the configured spelling only.
    }
    const root = roots.find((candidate) => isPathInside(candidate, target));
    return root === undefined ? target : relative(root, target);
  }

  private async resolveExisting(requested: string): Promise<string> {
    const target = this.resolve(requested);
    let real: string;
    try {
      real = await realpath(target);
    } catch (error) {
      throw asFileSystemError(error, requested);
    }
    if (!isPathInside(this.root, real) || (this.exact && real !== target)) {
      throw new FileSystemError(
        "FS_PATH_ESCAPE",
        `Path "${target}" resolves outside the workspace root "${this.root}"`,
        { path: target, root: this.root },
        403
      );
    }
    return real;
  }

  /**
   * @description Open a checked path once and prove where the handle really is
   * @summary A path that was checked by name can be swapped for a link before
   * it is opened again. This opens it without following a final link and checks
   * the opened handle: through `/proc/self/fd` it must be inside the root;
   * without `/proc` the path must resolve to itself and to the handle's file
   * twice. Readers use only the returned handle.
   * @param {string} canonical - resolved path inside the root.
   * @param {string} requested - path as asked, for error messages.
   * @return {Promise<Object>} the handle (the caller closes it), its stats and
   * whether `/proc` proved it.
   * @throws {FileSystemError} `FS_PATH_ESCAPE` when the handle is outside the
   * root or the path changed, or the mapped open error.
   */
  private async openInside(canonical: string, requested: string) {
    const escape = () =>
      new FileSystemError(
        "FS_PATH_ESCAPE",
        `Path "${requested}" resolves outside the workspace root "${this.root}"`,
        { path: canonical, root: this.root },
        403
      );
    let handle: FileHandle;
    try {
      handle = await open(canonical, READ_FLAGS);
    } catch (error) {
      if ((error as NodeJS.ErrnoException)?.code === "ELOOP") throw escape();
      throw asFileSystemError(error, requested);
    }
    try {
      const info = await handle.stat();
      const opened = await openedPath(handle.fd);
      if (opened !== null) {
        const swapped =
          this.exact && !canonical.startsWith("/proc/self/fd/") && opened !== canonical;
        if (!isPathInside(this.root, opened) || swapped) throw escape();
      } else {
        for (let pass = 0; pass < 2; pass++) {
          const real = await realpath(canonical);
          const fresh = await stat(real);
          if (
            real !== canonical ||
            fresh.dev !== info.dev ||
            fresh.ino !== info.ino
          ) {
            throw escape();
          }
        }
      }
      return { handle, info, proc: opened !== null };
    } catch (error) {
      await handle.close().catch(() => undefined);
      throw asFileSystemError(error, requested);
    }
  }

  /**
   * @description Open the parent folder of a write target and prove it
   * @summary Walks from the root one folder at a time, creating the missing
   * ones inside the folder already proven, and proves each with
   * {@link openInside}. On Linux the returned `path` is the `/proc/self/fd`
   * name of the proven folder, so files created and renamed through it stay
   * there even if a parent is swapped for a link. Without `/proc` it is the
   * canonical path, and a swap between this proof and the write is followed.
   * @param {string} parent - lexical parent folder of the target, inside the root.
   * @param {string} requested - path as asked, for error messages.
   * @return {Promise<Object>} the folder handle (the caller closes it) and the
   * path to write through.
   * @throws {FileSystemError} `FS_PATH_ESCAPE` when a folder leaves the root,
   * `FS_NOT_DIRECTORY` when a segment is a file, or the mapped I/O error.
   */
  private async openFolder(parent: string, requested: string) {
    const open = async (folder: string, expected: string) => {
      const canonical = await realpath(folder);
      const swapped = this.exact && canonical !== expected;
      if (!isPathInside(this.root, canonical) || swapped) {
        throw new FileSystemError(
          "FS_PATH_ESCAPE",
          `Path "${requested}" resolves outside the workspace root "${this.root}"`,
          { path: canonical, root: this.root },
          403
        );
      }
      const { handle, info, proc } = await this.openInside(canonical, requested);
      if (!info.isDirectory()) {
        await handle.close();
        throw new FileSystemError(
          "FS_NOT_DIRECTORY",
          `"${requested}" has a parent that is not a directory`,
          { path: canonical },
          400
        );
      }
      return { handle, path: proc ? `/proc/self/fd/${handle.fd}` : canonical };
    };
    let folder: Awaited<ReturnType<typeof open>> | undefined;
    try {
      await mkdir(this.root, { recursive: true });
      folder = await open(this.root, this.root);
      let expected = this.root;
      for (const segment of relative(this.root, parent).split(sep)) {
        if (!segment) continue;
        const child = join(folder.path, segment);
        await mkdir(child).catch((error: NodeJS.ErrnoException) => {
          if (error.code !== "EEXIST") throw error;
        });
        expected = join(expected, segment);
        const next = await open(child, expected);
        await folder.handle.close();
        folder = next;
      }
      return folder;
    } catch (error) {
      await folder?.handle.close().catch(() => undefined);
      throw asFileSystemError(error, requested, "FS_WRITE_ERROR");
    }
  }

  /**
   * @description Read raw bytes of one workspace file for binary previews.
   * @summary Resolves and contains the requested path, rejects directories and
   * files above the byte limit, and returns the absolute path, workspace-relative
   * path, bytes buffer, byte length, and workspace root. Unlike {@link read} it
   * does not decode text, probe for binary content, or split lines.
   * @param {string} requested - workspace-relative file path.
   * @param {Object} [options={}] - optional read limits.
   * @param {number} [options.maxBytes] - maximum bytes allowed; defaults to the
   * service `maxReadBytes` limit.
   * @returns {Promise<Object>} an object with `path`, `relativePath`, `bytes`,
   * `size`, and `workspace` fields.
   * @throws {FileSystemError} `FS_NOT_FOUND` when missing, `FS_PATH_ESCAPE`
   * when outside the root, `FS_NOT_FILE` for directories, `FS_FILE_TOO_LARGE`
   * above the limit, or another filesystem error on read failure.
   * @method
   */
  async readBytes(
    requested: string,
    options: { maxBytes?: number } = {}
  ): Promise<{ path: string; relativePath: string; bytes: Buffer; size: number; workspace: string }> {
    const target = await this.resolveExisting(requested);
    const limit = options.maxBytes ?? this.maxReadBytes;
    const { handle, info } = await this.openInside(target, requested);
    try {
      if (!info.isFile()) {
        throw new FileSystemError(
          "FS_NOT_FILE",
          `"${requested}" is not a file`,
          { path: target },
          400
        );
      }
      if (info.size > limit) {
        throw new FileSystemError(
          "FS_FILE_TOO_LARGE",
          `File "${requested}" exceeds the ${limit} byte preview limit`,
          { path: target, size: info.size, limit },
          413
        );
      }
      const chunks: Buffer[] = [];
      let total = 0;
      while (total <= limit) {
        const remaining = limit + 1 - total;
        const chunk = Buffer.alloc(Math.min(65_536, remaining));
        const { bytesRead } = await handle.read(chunk, 0, chunk.length, null);
        if (bytesRead === 0) break;
        total += bytesRead;
        if (total > limit) {
          throw new FileSystemError(
            "FS_FILE_TOO_LARGE",
            `File "${requested}" exceeds the ${limit} byte preview limit`,
            { path: target, size: total, limit },
            413
          );
        }
        chunks.push(chunk.subarray(0, bytesRead));
      }
      const bytes = Buffer.concat(chunks, total);
      return {
        path: target,
        relativePath: relative(this.root, target),
        bytes,
        size: bytes.length,
        workspace: this.root,
      };
    } catch (error) {
      if (error instanceof FileSystemError) throw error;
      throw asFileSystemError(error, requested);
    } finally {
      await handle.close().catch(() => undefined);
    }
  }

  async read(
    requested: string,
    options: { offset?: number; limit?: number } = {}
  ): Promise<FsReadResult> {
    const target = await this.resolveExisting(requested);
    const { handle, info } = await this.openInside(target, requested);
    let buffer: Buffer;
    try {
      if (!info.isFile()) {
        throw new FileSystemError(
          "FS_NOT_FILE",
          `"${requested}" is not a file`,
          { path: target },
          400
        );
      }
      const probe = await readHead(
        handle,
        Math.min(this.binaryProbeBytes, Math.max(info.size, 0))
      );
      if (isBinaryBuffer(probe)) {
        throw new FileSystemError(
          "FS_BINARY_FILE",
          `File "${requested}" is binary and cannot be read as text`,
          { path: target, binary: true },
          415
        );
      }
      buffer = await readHead(handle, this.maxReadBytes);
    } finally {
      await handle.close().catch(() => undefined);
    }
    const truncatedByBytes = info.size > this.maxReadBytes;
    const text = buffer.toString("utf8");
    const allLines = text.split("\n");
    const totalLines = allLines.length;
    const offset = Number.isInteger(options.offset)
      ? Math.max(0, options.offset as number)
      : 0;
    const limit = Math.min(
      positiveInteger(options.limit, this.maxReadLines),
      this.maxReadLines
    );
    let truncatedByLineLength = false;
    const selected = allLines
      .slice(offset, offset + limit)
      .map((line) => {
        if (line.length > this.maxLineLength) {
          truncatedByLineLength = true;
          return line.slice(0, this.maxLineLength);
        }
        return line;
      });
    const truncatedByLines = offset + selected.length < totalLines;
    const lines: FsReadLine[] = selected.map((value, index) => ({
      number: offset + index + 1,
      text: value,
    }));
    const content = lines.map((line) => `${line.number}|${line.text}`).join("\n");
    return {
      path: target,
      relativePath: relative(this.root, target),
      text,
      content,
      offset,
      lines,
      totalLines,
      totalBytes: info.size,
      bytes: Buffer.byteLength(text, "utf8"),
      truncated:
        truncatedByBytes || truncatedByLines || truncatedByLineLength,
      truncatedByLines,
      truncatedByBytes,
      truncatedByLineLength,
      binary: false,
      workspace: this.root,
    };
  }

  async list(
    requested: string,
    options: { depth?: number; maxEntries?: number } = {}
  ): Promise<FsListResult> {
    const target = await this.resolveExisting(requested);
    const depth = Math.max(
      1,
      Math.min(
        Number.isInteger(options.depth) ? (options.depth as number) : 1,
        8
      )
    );
    const maxEntries = positiveInteger(
      options.maxEntries,
      this.maxListEntries
    );
    const entries: FsListEntry[] = [];
    let truncated = false;
    const visit = async (dir: string, level: number): Promise<void> => {
      if (level > depth) return;
      const { handle, info, proc } = await this.openInside(dir, requested);
      let dirents;
      try {
        if (!info.isDirectory()) {
          throw new FileSystemError(
            "FS_NOT_DIRECTORY",
            `"${requested}" is not a directory`,
            { path: target },
            400
          );
        }
        // read the verified handle itself, never the name again
        dirents = await readdir(proc ? `/proc/self/fd/${handle.fd}` : dir, {
          withFileTypes: true,
        });
      } catch (error) {
        throw asFileSystemError(error, requested);
      } finally {
        await handle.close().catch(() => undefined);
      }
      dirents.sort((left, right) =>
        left.name < right.name ? -1 : left.name > right.name ? 1 : 0
      );
      for (const dirent of dirents) {
        if (entries.length >= maxEntries) {
          truncated = true;
          return;
        }
        const full = join(dir, dirent.name);
        const type = entryType(dirent);
        entries.push({
          name: dirent.name,
          path: full,
          relativePath: relative(this.root, full),
          type,
        });
        if (type === "directory" && level < depth) {
          await visit(full, level + 1);
        }
        if (truncated) return;
      }
    };
    await visit(target, 1);
    return {
      path: target,
      relativePath: relative(this.root, target),
      depth,
      entries,
      truncated,
      workspace: this.root,
    };
  }

  async meta(requested: string): Promise<FsMeta> {
    const target = await this.resolveExisting(requested);
    const { handle, info } = await this.openInside(target, requested);
    const type: FsEntryType = info.isDirectory()
      ? "directory"
      : info.isFile()
        ? "file"
        : "other";
    let binary: boolean | null = null;
    try {
      if (info.isFile()) {
        binary =
          info.size > 0 &&
          isBinaryBuffer(
            await readHead(handle, Math.min(this.binaryProbeBytes, info.size))
          );
      }
    } finally {
      await handle.close().catch(() => undefined);
    }
    return {
      path: target,
      relativePath: relative(this.root, target),
      type,
      size: info.size,
      mtimeMs: info.mtimeMs,
      binary,
      workspace: this.root,
    };
  }

  async write(requested: string, content: string): Promise<FsWriteResult> {
    const value = typeof content === "string" ? content : String(content ?? "");
    const bytes = Buffer.byteLength(value, "utf8");
    if (bytes > this.maxWriteBytes) {
      throw new FileSystemError(
        "FS_WRITE_TOO_LARGE",
        `Content exceeds the ${this.maxWriteBytes} byte write limit`,
        { path: requested, bytes, limit: this.maxWriteBytes },
        413
      );
    }
    const target = this.resolve(requested);
    const isDirectory = () =>
      new FileSystemError(
        "FS_NOT_FILE",
        `"${requested}" is a directory`,
        { path: target },
        400
      );
    if (target === this.root) throw isDirectory();
    // A link that ends inside the root stays, and the file it leads to is written.
    // A loop leads nowhere: the link itself is replaced.
    const real = this.exact
      ? target
      : await realTarget(target).catch(() => target);
    const landing = isPathInside(this.root, real) ? real : target;
    if (landing === this.root) throw isDirectory();
    const folder = await this.openFolder(dirname(landing), requested);
    try {
      const file = join(folder.path, basename(landing));
      const linked = await realpath(file).catch(() => undefined);
      if (linked && !isPathInside(this.root, linked)) {
        throw new FileSystemError(
          "FS_PATH_ESCAPE",
          `Path "${target}" resolves outside the workspace root "${this.root}"`,
          { path: target, root: this.root },
          403
        );
      }
      const existing = await stat(file).catch(() => undefined);
      if (existing?.isDirectory()) throw isDirectory();
      if (existing) {
        const writable = await access(file, fsConstants.W_OK).then(
          () => true,
          () => false
        );
        if (!writable || (existing.mode & 0o222) === 0) {
          throw new FileSystemError(
            "FS_PERMISSION_DENIED",
            `Permission denied for "${requested}"`,
            { path: target },
            403
          );
        }
      }
      await atomicWrite(folder.path, basename(landing), value, existing?.mode);
    } catch (error) {
      throw asFileSystemError(error, requested, "FS_WRITE_ERROR");
    } finally {
      await folder.handle.close().catch(() => undefined);
    }
    return {
      path: target,
      relativePath: this.shown(target),
      bytes,
      workspace: this.root,
    };
  }

  async edit(
    requested: string,
    options: {
      oldText: string;
      newText?: string;
      replaceAll?: boolean;
    }
  ): Promise<FsEditResult> {
    const target = await this.resolveExisting(requested);
    const notFile = () =>
      new FileSystemError(
        "FS_NOT_FILE",
        `"${requested}" is not a file`,
        { path: target },
        400
      );
    if (target === this.root) throw notFile();
    // one proven folder for the read, the temporary file and the rename
    const folder = await this.openInside(dirname(target), requested);
    try {
      const directory = folder.proc
        ? `/proc/self/fd/${folder.handle.fd}`
        : dirname(target);
      const { handle, info } = await this.openInside(
        join(directory, basename(target)),
        requested
      );
      try {
        if (!info.isFile()) throw notFile();
        return await this.replaceText(
          { target, directory, handle, size: info.size, mode: info.mode },
          requested,
          options
        );
      } finally {
        await handle.close().catch(() => undefined);
      }
    } finally {
      await folder.handle.close().catch(() => undefined);
    }
  }

  /** The replacement of {@link edit}, over the proven file and folder. */
  private async replaceText(
    file: {
      target: string;
      directory: string;
      handle: FileHandle;
      size: number;
      mode: number;
    },
    requested: string,
    options: { oldText: string; newText?: string; replaceAll?: boolean }
  ): Promise<FsEditResult> {
    const { target, directory, handle } = file;
    const relativePath = this.shown(target);
    const probe = await readHead(
      handle,
      Math.min(this.binaryProbeBytes, file.size)
    );
    if (isBinaryBuffer(probe)) {
      throw new FileSystemError(
        "FS_BINARY_FILE",
        `File "${requested}" is binary and cannot be edited as text`,
        { path: target, binary: true },
        415
      );
    }
    if (file.size > this.maxReadBytes) {
      throw new FileSystemError(
        "FS_READ_TOO_LARGE",
        `File "${requested}" exceeds the ${this.maxReadBytes} byte edit limit`,
        { path: target, size: file.size, limit: this.maxReadBytes },
        413
      );
    }
    const oldText = typeof options.oldText === "string" ? options.oldText : "";
    if (oldText.length === 0) {
      return {
        ok: false,
        code: "FS_EDIT_EMPTY",
        message: "No replacement performed: old text must be a non-empty string",
        replacements: 0,
        path: target,
        relativePath,
        lines: [],
        workspace: this.root,
      };
    }
    let before: string;
    try {
      before = await handle.readFile("utf8");
    } catch (error) {
      throw asFileSystemError(error, requested);
    }
    const offsets = positionOf(before, oldText);
    if (offsets.length === 0) {
      return {
        ok: false,
        code: "FS_EDIT_NOT_FOUND",
        message: `No replacement performed: old text was not found in ${relativePath}`,
        replacements: 0,
        path: target,
        relativePath,
        lines: [],
        workspace: this.root,
      };
    }
    const lines = offsets.map((offset) => lineNumberAt(before, offset));
    const replaceAll = options.replaceAll === true;
    if (offsets.length > 1 && !replaceAll) {
      return {
        ok: false,
        code: "FS_AMBIGUOUS_EDIT",
        message: `No replacement performed: old text appears ${offsets.length} times in ${relativePath} (lines ${lines.join(", ")}); include more context to make it unique or set replace_all`,
        replacements: offsets.length,
        path: target,
        relativePath,
        lines,
        workspace: this.root,
      };
    }
    const newText = typeof options.newText === "string" ? options.newText : "";
    const newContent = replaceAll
      ? before.split(oldText).join(newText)
      : before.slice(0, offsets[0]) +
        newText +
        before.slice(offsets[0] + oldText.length);
    const bytesAfter = Buffer.byteLength(newContent, "utf8");
    if (bytesAfter > this.maxWriteBytes) {
      throw new FileSystemError(
        "FS_WRITE_TOO_LARGE",
        `Edited content exceeds the ${this.maxWriteBytes} byte write limit`,
        { path: target, bytes: bytesAfter, limit: this.maxWriteBytes },
        413
      );
    }
    try {
      await atomicWrite(directory, basename(target), newContent, file.mode);
    } catch (error) {
      throw asFileSystemError(error, requested, "FS_WRITE_ERROR");
    }
    return {
      ok: true,
      path: target,
      relativePath,
      replacements: replaceAll ? offsets.length : 1,
      occurrences: offsets.length,
      bytesBefore: Buffer.byteLength(before, "utf8"),
      bytesAfter,
      workspace: this.root,
    };
  }
}
