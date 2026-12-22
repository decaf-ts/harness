/**
 * @module harness-files/backend/confined-files
 * @description The only way the plugin reaches workspace entries by path.
 * @summary A request path is validated, the folder it names is resolved inside
 * the canonical workspace root and opened, and the opened handle is proved to be
 * that folder. Work then goes by name inside the handle
 * (`/proc/self/fd/<fd>/<name>`), so a folder swapped for a link afterwards moves
 * nothing outside. Without `/proc` the folder is resolved again before and after
 * the work and any difference is refused; that window is weaker.
 */
import { constants as fsConstants } from "node:fs";
import { open, readlink, realpath, stat, type FileHandle } from "node:fs/promises";
import { basename, dirname, isAbsolute, join, relative, sep } from "node:path";
import {
  FilesForbiddenError,
  FilesNotFoundError,
  FilesValidationError,
} from "../shared/errors";
import { WORKSPACE_FILES_MAX_PATH_LENGTH } from "../shared/workspace-files";
import { insideRoot } from "./open";

/** Test seams around the proof of an opened handle. */
export interface ConfinedSeams {
  /** Invoked after a handle opens, before its proof. */
  readonly afterOpen?: (handle: FileHandle) => void | Promise<void>;
  /** Reads the canonical path of a descriptor; `null` means `/proc` is unavailable. */
  readonly openedPath?: (fd: number) => Promise<string | null>;
}

/** A proved folder of a workspace, open for the duration of one operation. */
export interface ConfinedFolder {
  /** Path of one entry of the folder; `"."` names the folder itself. */
  at(name: string): string;
  /** Canonical path of the folder, for checks only (never for file work). */
  readonly canonical: string;
  /** Canonical workspace root. */
  readonly root: string;
}

/**
 * @description Read the `code` of a Node error
 * @param {unknown} error - caught value.
 * @returns {string | undefined} for example `ENOENT`.
 */
export function errnoCode(error: unknown): string | undefined {
  const code = (error as { code?: unknown } | null | undefined)?.code;
  return typeof code === "string" ? code : undefined;
}

/**
 * @description Map a file system failure to the status of the files routes
 * @param {unknown} error - caught value.
 * @param {string} path - workspace-relative path, safe to repeat to the caller.
 * @returns {unknown} a files error for known codes, else the value itself.
 */
export function confinedError(error: unknown, path: string): unknown {
  switch (errnoCode(error)) {
    case "ENOENT":
      return new FilesNotFoundError(`No such entry: ${path}`);
    case "ENOTDIR":
    case "EISDIR":
    case "ENAMETOOLONG":
      return new FilesValidationError(`Not usable as a path: ${path}`);
    case "ELOOP":
    case "EACCES":
    case "EPERM":
    case "EROFS":
      return new FilesForbiddenError(`Not accessible: ${path}`);
    default:
      return error;
  }
}

/**
 * @description Split a workspace-relative request path into its segments
 * @param {unknown} path - request value; `.` or `""` is the root.
 * @returns {string[]} the segments, without `.` and empty ones.
 * @throws {FilesValidationError} (400) for a non-string, an absolute path, a
 * `..` segment, NUL or more than 4096 characters.
 */
export function relativeSegments(path: unknown): string[] {
  if (
    typeof path !== "string" ||
    path.length > WORKSPACE_FILES_MAX_PATH_LENGTH ||
    path.includes("\0") ||
    isAbsolute(path) ||
    /^(?:[A-Za-z]:|\\\\)/.test(path)
  ) {
    throw new FilesValidationError("The path must be relative to the workspace");
  }
  const segments = path
    .split(process.platform === "win32" ? /[\\/]/ : "/")
    .filter((segment) => segment !== "" && segment !== ".");
  if (segments.includes("..")) {
    throw new FilesValidationError("The path must not contain '..'");
  }
  return segments;
}

/**
 * @description Kernel path of an open descriptor on Linux
 * @param {number} fd - open descriptor.
 * @returns {Promise<string | null>} the path, or `null` without `/proc`.
 */
export async function openedPathOf(fd: number): Promise<string | null> {
  if (process.platform !== "linux") return null;
  try {
    return await readlink(`/proc/self/fd/${fd}`);
  } catch (error: unknown) {
    const code = errnoCode(error);
    if (code === "ENOENT" || code === "ENOTDIR") return null;
    throw new FilesForbiddenError("The opened entry cannot be verified");
  }
}

/**
 * @description Run one operation inside a proved folder of the workspace
 * @summary Links to folders inside the workspace are followed.
 * @template T
 * @param {string} workspaceRoot - registered workspace root.
 * @param {readonly string[]} segments - folder, from {@link relativeSegments}.
 * @param {function(ConfinedFolder): Promise<T>} work - operation; reach entries only through `at`.
 * @param {ConfinedSeams} [seams] - test seams.
 * @returns {Promise<T>} what `work` returns.
 * @throws {FilesForbiddenError} (403) the folder leaves the workspace or changed while opening.
 * @throws {FilesNotFoundError} (404) it does not exist.
 * @throws {FilesValidationError} (400) it is not a folder.
 */
export async function withFolder<T>(
  workspaceRoot: string,
  segments: readonly string[],
  work: (folder: ConfinedFolder) => Promise<T>,
  seams: ConfinedSeams = {}
): Promise<T> {
  const shown = segments.join("/") || ".";
  const lexical = join(workspaceRoot, ...segments);
  let root: string;
  let target: string;
  let handle: FileHandle;
  try {
    root = await realpath(workspaceRoot);
    target = await realpath(lexical);
    if (!insideRoot(root, target)) {
      throw new FilesForbiddenError(`Outside the workspace: ${shown}`);
    }
    handle = await open(
      target,
      fsConstants.O_RDONLY |
        (fsConstants.O_DIRECTORY ?? 0) |
        (fsConstants.O_NOFOLLOW ?? 0)
    );
  } catch (error: unknown) {
    throw confinedError(error, shown);
  }
  try {
    await seams.afterOpen?.(handle);
    const info = await handle.stat();
    const changed = () =>
      new FilesForbiddenError(`The folder changed while it was opened: ${shown}`);
    const same = async (path: string): Promise<void> => {
      const fresh = await stat(path).catch(() => undefined);
      if (!fresh?.isDirectory() || fresh.dev !== info.dev || fresh.ino !== info.ino) {
        throw changed();
      }
    };
    const opened = await (seams.openedPath ?? openedPathOf)(handle.fd);
    // Without /proc the path itself is the proof, checked around the work.
    const verify = async (): Promise<void> => {
      const again = await realpath(lexical).catch(() => undefined);
      if (again !== target) throw changed();
      await same(target);
    };
    if (opened !== null) {
      if (!insideRoot(root, opened) || opened.endsWith(" (deleted)")) throw changed();
      await same(opened);
    } else await verify();
    const base = opened !== null ? `/proc/self/fd/${handle.fd}` : target;
    const result = await work({
      at: (name) => `${base}/${name}`,
      canonical: opened ?? target,
      root,
    });
    if (opened === null) await verify();
    return result;
  } catch (error: unknown) {
    throw confinedError(error, shown);
  } finally {
    await handle.close().catch(() => undefined);
  }
}

/**
 * @description Run one operation on a workspace file inside its proved folder
 * @summary A link to a file is resolved: the target must be inside the workspace
 * and `work` receives the folder and name of the target, so a save keeps the
 * link. `work` must open the name with `O_NOFOLLOW`.
 * @template T
 * @param {string} workspaceRoot - registered workspace root.
 * @param {readonly string[]} segments - file, from {@link relativeSegments}.
 * @param {function(ConfinedFolder, string): Promise<T>} work - operation on `folder.at(name)`.
 * @param {ConfinedSeams} [seams] - test seams.
 * @returns {Promise<T>} what `work` returns.
 * @throws {FilesForbiddenError} (403) the file leaves the workspace.
 * @throws {FilesNotFoundError} (404) it does not exist.
 * @throws {FilesValidationError} (400) it is the root or a folder.
 */
export async function withFile<T>(
  workspaceRoot: string,
  segments: readonly string[],
  work: (folder: ConfinedFolder, name: string) => Promise<T>,
  seams: ConfinedSeams = {}
): Promise<T> {
  const shown = segments.join("/") || ".";
  if (!segments.length) throw new FilesValidationError("The path must name a file");
  let root: string;
  let target: string;
  try {
    root = await realpath(workspaceRoot);
    target = await realpath(join(workspaceRoot, ...segments));
  } catch (error: unknown) {
    throw confinedError(error, shown);
  }
  if (target === root) throw new FilesValidationError("The path must name a file");
  if (!insideRoot(root, target)) {
    throw new FilesForbiddenError(`Outside the workspace: ${shown}`);
  }
  const parent = relative(root, dirname(target)).split(sep).filter(Boolean);
  try {
    return await withFolder(root, parent, (folder) => work(folder, basename(target)), seams);
  } catch (error: unknown) {
    throw confinedError(error, shown);
  }
}
