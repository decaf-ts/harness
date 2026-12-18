import { randomBytes } from "node:crypto";
import {
  mkdir,
  open,
  readdir,
  readFile,
  realpath,
  rename,
  rm,
  stat,
  writeFile,
} from "node:fs/promises";
import { dirname, isAbsolute, join, relative, resolve } from "node:path";
import { HarnessError } from "../../shared/errors";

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
    relationship.length === 0 ||
    (!relationship.startsWith("..") && !isAbsolute(relationship))
  );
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

async function readHead(target: string, maxBytes: number): Promise<Buffer> {
  if (maxBytes <= 0) return Buffer.alloc(0);
  const handle = await open(target, "r");
  try {
    const buffer = Buffer.allocUnsafe(maxBytes);
    const { bytesRead } = await handle.read(buffer, 0, maxBytes, 0);
    return buffer.subarray(0, bytesRead);
  } finally {
    await handle.close();
  }
}

async function atomicWrite(target: string, content: string): Promise<void> {
  const directory = dirname(target);
  const temporary = join(
    directory,
    `.${randomBytes(8).toString("hex")}.harness-tmp`
  );
  try {
    await writeFile(temporary, content, "utf8");
    await rename(temporary, target);
  } catch (error) {
    await rm(temporary, { force: true }).catch(() => undefined);
    throw error;
  }
}

export class FileSystemService {
  private readonly root: string;
  readonly maxReadBytes: number;
  readonly maxWriteBytes: number;
  readonly maxReadLines: number;
  readonly maxLineLength: number;
  readonly maxListEntries: number;
  readonly binaryProbeBytes: number;

  constructor(options: FileSystemServiceOptions) {
    this.root = resolve(options.workspaceRoot);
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

  private async resolveExisting(requested: string): Promise<string> {
    const target = this.resolve(requested);
    let real: string;
    try {
      real = await realpath(target);
    } catch (error) {
      throw asFileSystemError(error, requested);
    }
    if (!isPathInside(this.root, real)) {
      throw new FileSystemError(
        "FS_PATH_ESCAPE",
        `Path "${target}" resolves outside the workspace root "${this.root}"`,
        { path: target, root: this.root },
        403
      );
    }
    return real;
  }

  private async assertParentInside(target: string): Promise<void> {
    const root = this.root;
    const parent = dirname(target);
    await mkdir(parent, { recursive: true });
    const realParent = await realpath(parent).catch(() => undefined);
    if (realParent && !isPathInside(root, realParent)) {
      throw new FileSystemError(
        "FS_PATH_ESCAPE",
        `Path "${target}" resolves outside the workspace root "${root}"`,
        { path: target, root },
        403
      );
    }
    const realExisting = await realpath(target).catch(() => undefined);
    if (realExisting && !isPathInside(root, realExisting)) {
      throw new FileSystemError(
        "FS_PATH_ESCAPE",
        `Path "${target}" resolves outside the workspace root "${root}"`,
        { path: target, root },
        403
      );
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
    let handle;
    try {
      handle = await open(target, "r");
    } catch (error) {
      throw asFileSystemError(error, requested);
    }
    try {
      const info = await handle.stat();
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
    let info;
    try {
      info = await stat(target);
    } catch (error) {
      throw asFileSystemError(error, requested);
    }
    if (!info.isFile()) {
      throw new FileSystemError(
        "FS_NOT_FILE",
        `"${requested}" is not a file`,
        { path: target },
        400
      );
    }
    const probe = await readHead(
      target,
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
    const truncatedByBytes = info.size > this.maxReadBytes;
    const buffer = await readHead(target, this.maxReadBytes);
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
    let info;
    try {
      info = await stat(target);
    } catch (error) {
      throw asFileSystemError(error, requested);
    }
    if (!info.isDirectory()) {
      throw new FileSystemError(
        "FS_NOT_DIRECTORY",
        `"${requested}" is not a directory`,
        { path: target },
        400
      );
    }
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
      let dirents;
      try {
        dirents = await readdir(dir, { withFileTypes: true });
      } catch (error) {
        throw asFileSystemError(error, requested);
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
    let info;
    try {
      info = await stat(target);
    } catch (error) {
      throw asFileSystemError(error, requested);
    }
    const type: FsEntryType = info.isDirectory()
      ? "directory"
      : info.isFile()
        ? "file"
        : "other";
    let binary: boolean | null = null;
    if (info.isFile() && info.size > 0) {
      const probe = await readHead(
        target,
        Math.min(this.binaryProbeBytes, info.size)
      );
      binary = isBinaryBuffer(probe);
    } else if (info.isFile()) {
      binary = false;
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
    await this.assertParentInside(target);
    const existing = await stat(target).catch(() => undefined);
    if (existing && existing.isDirectory()) {
      throw new FileSystemError(
        "FS_NOT_FILE",
        `"${requested}" is a directory`,
        { path: target },
        400
      );
    }
    try {
      await atomicWrite(target, value);
    } catch (error) {
      throw asFileSystemError(error, requested, "FS_WRITE_ERROR");
    }
    return {
      path: target,
      relativePath: relative(this.root, target),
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
    let info;
    try {
      info = await stat(target);
    } catch (error) {
      throw asFileSystemError(error, requested);
    }
    if (!info.isFile()) {
      throw new FileSystemError(
        "FS_NOT_FILE",
        `"${requested}" is not a file`,
        { path: target },
        400
      );
    }
    const relativePath = relative(this.root, target);
    const probe = await readHead(
      target,
      Math.min(this.binaryProbeBytes, info.size)
    );
    if (isBinaryBuffer(probe)) {
      throw new FileSystemError(
        "FS_BINARY_FILE",
        `File "${requested}" is binary and cannot be edited as text`,
        { path: target, binary: true },
        415
      );
    }
    if (info.size > this.maxReadBytes) {
      throw new FileSystemError(
        "FS_READ_TOO_LARGE",
        `File "${requested}" exceeds the ${this.maxReadBytes} byte edit limit`,
        { path: target, size: info.size, limit: this.maxReadBytes },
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
      before = await readFile(target, "utf8");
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
      await atomicWrite(target, newContent);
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
