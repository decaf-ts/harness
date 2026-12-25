/**
 * @description File access of the custom commands
 * @summary A command is always a markdown file. These helpers read it with a
 * bound, walk a command folder, write atomically and keep a write inside its
 * workspace; what is known about each file is a record of the server.
 */
import { randomBytes } from "node:crypto";
import { constants, type Dirent } from "node:fs";
import {
  lstat,
  mkdir,
  open,
  readdir,
  realpath,
  rename,
  stat,
  unlink,
  writeFile,
} from "node:fs/promises";
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { InternalError } from "@decaf-ts/db-decorators";
import type {
  CustomCommandErrorCode,
  CustomCommandHarness,
} from "../shared/index.js";

/** Largest command file read or written, in bytes. */
export const MAX_COMMAND_BYTES = 100_000;
/** Deepest folder level scanned below a root. */
export const MAX_SCAN_DEPTH = 12;

/**
 * @description Whether a target path equals a root or sits inside it
 * @summary Compares the resolved paths with the platform path API, so `..`
 * segments and a sibling whose name starts with the root and a separator cannot
 * escape the check; a filesystem root of `/` contains every absolute path.
 * @param {string} root - containing directory.
 * @param {string} target - path to test.
 * @return {boolean} true when `target` is `root` or below it.
 * @function isPathInside
 * @category Commands
 */
export function isPathInside(root: string, target: string): boolean {
  const rel = relative(resolve(root), resolve(target));
  return rel !== ".." && !rel.startsWith(`..${sep}`) && !isAbsolute(rel);
}

/**
 * @description Failure of a custom command operation
 * @summary `name` carries the stable {@link CustomCommandErrorCode}.
 * @class CustomCommandFailure
 * @category Commands
 */
export class CustomCommandFailure extends InternalError {
  constructor(
    code: CustomCommandErrorCode,
    readonly params: Record<string, string | number> = {}
  ) {
    const name = params["name"] ?? "The command";
    const text: Partial<Record<CustomCommandErrorCode, string>> = {
      projectScopeMismatch: `${name} belongs to another project.`,
      commandFileUnreadable: `${name}: the command file could not be read.`,
    };
    super(text[code] ?? `Custom command request failed: ${code}`, code, 400);
    this.name = code;
  }
}

/**
 * @description Read a command file without trusting what the path holds
 * @summary Only a regular file (directly or through a link) is read, and never
 * more than {@link MAX_COMMAND_BYTES}: a device, a pipe or a huge file cannot
 * hang or exhaust the process.
 * @param {string} path - file to read.
 * @return {Promise<string>} its text.
 * @throws {CustomCommandFailure} `commandFileUnreadable` or `tooLarge`.
 * @function readCommandFile
 * @category Commands
 */
export async function readCommandFile(path: string): Promise<string> {
  const unreadable = () =>
    new CustomCommandFailure("commandFileUnreadable", {
      name: basename(path),
    });
  // non-blocking: opening a pipe with no writer would otherwise never return
  const handle = await open(
    path,
    constants.O_RDONLY | constants.O_NONBLOCK
  ).catch(() => {
    throw unreadable();
  });
  try {
    if (!(await handle.stat()).isFile()) throw unreadable();
    const buffer = Buffer.alloc(MAX_COMMAND_BYTES + 1);
    let length = 0;
    while (length < buffer.length) {
      const { bytesRead } = await handle.read(
        buffer,
        length,
        buffer.length - length,
        length
      );
      if (!bytesRead) break;
      length += bytesRead;
    }
    if (length > MAX_COMMAND_BYTES) throw new CustomCommandFailure("tooLarge");
    return buffer.toString("utf8", 0, length);
  } finally {
    await handle.close();
  }
}

/** A markdown file found below a command folder. */
export interface WalkedCommandFile {
  readonly path: string;
  readonly group?: string;
  readonly size: number;
  readonly mtimeMs: number;
}

/**
 * @description List the markdown files below a folder
 * @summary A symlinked root is followed; symlinked inner folders are not, so
 * the scan cannot escape or cycle. Dangling links are skipped.
 * @param {string} root - folder to scan.
 * @return {Promise<WalkedCommandFile[]>} the files, sorted by path.
 * @function walkCommandDir
 * @category Commands
 */
export async function walkCommandDir(
  root: string
): Promise<WalkedCommandFile[]> {
  const files: WalkedCommandFile[] = [];
  const walk = async (
    dir: string,
    depth: number,
    group?: string
  ): Promise<void> => {
    let entries: Dirent[];
    try {
      entries = await readdir(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) {
        if (depth < MAX_SCAN_DEPTH) {
          await walk(
            path,
            depth + 1,
            group ? `${group}/${entry.name}` : entry.name
          );
        }
        continue;
      }
      if (!entry.name.endsWith(".md")) continue;
      try {
        const info = await stat(path);
        files.push({
          path,
          size: info.size,
          mtimeMs: info.mtimeMs,
          ...(group ? { group } : {}),
        });
      } catch {
        // dangling link
      }
    }
  };
  await walk(root, 0);
  return files.sort((left, right) => left.path.localeCompare(right.path));
}

/**
 * @description Harness a command file was taken from, judged by its real path
 * @param {string} path - real path of a source file.
 * @return {CustomCommandHarness | undefined} the harness, when the path names one.
 * @function originOfPath
 * @category Commands
 */
export function originOfPath(path: string): CustomCommandHarness | undefined {
  if (path.includes(`${sep}.claude${sep}`)) return "claude-code";
  if (path.includes(`${sep}.codex${sep}`)) return "codex";
  return path.includes("opencode") ? "opencode" : undefined;
}

/**
 * @description Write a file through a temporary sibling
 * @param {string} target - destination path.
 * @param {string} content - file content.
 * @return {Promise<void>}
 * @function writeAtomic
 * @category Commands
 */
export async function writeAtomic(
  target: string,
  content: string
): Promise<void> {
  await mkdir(dirname(target), { recursive: true });
  const temporary = `${target}.${randomBytes(6).toString("hex")}.tmp`;
  try {
    await writeFile(temporary, content);
    await rename(temporary, target);
  } catch (error: unknown) {
    await unlink(temporary).catch(() => undefined);
    throw error;
  }
}

/**
 * @description Refuse a write into a folder that leads outside its workspace
 * @summary Follows the deepest existing part of the path, so a linked
 * `.harness` or `.harness/commands` cannot send a write elsewhere. A dangling
 * link is refused too.
 * @param {string} root - workspace folder.
 * @param {string} dir - command folder below it, existing or not.
 * @return {Promise<void>}
 * @throws {CustomCommandFailure} `pathOutsideAllowed`.
 * @function assertInsideWorkspace
 * @category Commands
 */
export async function assertInsideWorkspace(
  root: string,
  dir: string
): Promise<void> {
  let probe = dir;
  let real = await realpath(probe).catch(() => undefined);
  while (!real && probe !== dirname(probe)) {
    if (await lstat(probe).catch(() => undefined)) break;
    probe = dirname(probe);
    real = await realpath(probe).catch(() => undefined);
  }
  const base = await realpath(root).catch(() => undefined);
  if (!real || !base || !isPathInside(base, real)) {
    throw new CustomCommandFailure("pathOutsideAllowed");
  }
}
