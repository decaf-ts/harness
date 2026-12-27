/**
 * @module harness-core/ui/undrawn/harness-path-input/path-input-path
 * @description Pure path rules of the harness path input.
 * @summary Paths are POSIX. An unset or blank `startDir` means there is no limit. Every comparison
 * is by whole segment after `.` and `..` are resolved, so `/work` is not inside `/w`.
 */
import type { PathInputPickMode, PathInputTarget } from "./theme";

/**
 * @description One level of the breadcrumb.
 * @property {string} name - Segment text, exactly as in the path; `/` for the root.
 * @property {string} path - Path of that level.
 * @property {boolean} inside - Whether the level can be listed; `false` above `startDir`.
 * @interface IPathInputSegment
 * @memberOf module:harness-core/ui/undrawn/harness-path-input/path-input-path
 */
export interface IPathInputSegment {
  readonly name: string;
  readonly path: string;
  readonly inside: boolean;
}

/**
 * @description Resolve `.`, `..` and repeated or trailing slashes.
 * @param {string} path - absolute or relative path.
 * @returns {string} the canonical path; a relative path stays relative and `""` stays `""`.
 * @function normalizePath
 * @memberOf module:harness-core/ui/undrawn/harness-path-input/path-input-path
 */
export function normalizePath(path: string): string {
  const names: string[] = [];
  for (const name of path.split("/")) {
    if (name === "..") names.pop();
    else if (name && name !== ".") names.push(name);
  }
  return (path.startsWith("/") ? "/" : "") + names.join("/");
}

/**
 * @description Join a folder and an entry name with exactly one `/`.
 * @param {string} folder - listed folder, with or without trailing slashes.
 * @param {string} name - entry name, used as given.
 * @returns {string} the joined path.
 * @function joinPath
 * @memberOf module:harness-core/ui/undrawn/harness-path-input/path-input-path
 */
export function joinPath(folder: string, name: string): string {
  return `${folder.replace(/\/+$/, "")}/${name}`;
}

/**
 * @description Parent folder of a path.
 * @param {string} path - absolute or relative path.
 * @returns {string} the parent; `/` for a top-level path and `""` for a lone relative name.
 * @function parentPath
 * @memberOf module:harness-core/ui/undrawn/harness-path-input/path-input-path
 */
export function parentPath(path: string): string {
  const current = normalizePath(path);
  const index = current.lastIndexOf("/");
  return index > 0 ? current.slice(0, index) : current.slice(0, index + 1);
}

/**
 * @description Tell whether a path is a folder or something below it.
 * @param {string} path - path to test.
 * @param {string} folder - limiting folder.
 * @returns {boolean} `true` for the folder itself and everything under it.
 * @function isInsidePath
 * @memberOf module:harness-core/ui/undrawn/harness-path-input/path-input-path
 */
export function isInsidePath(path: string, folder: string): boolean {
  const target = normalizePath(path);
  const root = normalizePath(folder);
  return (
    target === root || target.startsWith(root === "/" ? root : `${root}/`)
  );
}

/**
 * @description Keep a path inside `startDir`.
 * @param {string} path - path to list; a relative one is resolved against `startDir`.
 * @param {string} [startDir] - limiting folder.
 * @returns {string} the path as given without a `startDir`, else the canonical path, or `startDir`
 * itself when the path is empty or outside it.
 * @function fencePath
 * @memberOf module:harness-core/ui/undrawn/harness-path-input/path-input-path
 */
export function fencePath(path: string, startDir?: string): string {
  const root = startDir?.trim();
  if (!root) return path;
  const target = path.startsWith("/") ? path : joinPath(root, path);
  return normalizePath(isInsidePath(target, root) ? target : root);
}

/**
 * @description Folder the list opens on.
 * @param {string} value - current value of the field.
 * @param {PathInputTarget} target - what the field picks. For `file` the value names a file, so its
 * parent folder opens, unless the value ends in `/`.
 * @param {string} [startDir] - limiting folder, also the one opened without a value.
 * @returns {string} the folder to list; `""` lets the source choose its root.
 * @function openingPath
 * @memberOf module:harness-core/ui/undrawn/harness-path-input/path-input-path
 */
export function openingPath(
  value: string,
  target: PathInputTarget,
  startDir?: string
): string {
  const root = startDir?.trim();
  let path = value.trim();
  if (path && target === "file" && !path.endsWith("/")) {
    path = parentPath(root && !path.startsWith("/") ? joinPath(root, path) : path);
  }
  return fencePath(path, root);
}

/**
 * @description Value written for a chosen path.
 * @param {string} path - chosen absolute path.
 * @param {PathInputPickMode} pickMode - form of the value.
 * @param {string} [startDir] - base of a relative value.
 * @returns {string} the path relative to `startDir` (`""` for `startDir` itself), or the path as given
 * for `absolute`, without a `startDir`, or outside it.
 * @function writtenPath
 * @memberOf module:harness-core/ui/undrawn/harness-path-input/path-input-path
 */
export function writtenPath(
  path: string,
  pickMode: PathInputPickMode,
  startDir?: string
): string {
  const root = startDir?.trim();
  if (pickMode === "absolute" || !root || !isInsidePath(path, root)) return path;
  return normalizePath(path)
    .slice(normalizePath(root).length)
    .replace(/^\//, "");
}

/**
 * @description Breadcrumb levels of a path, from the root down.
 * @param {string} path - listed path.
 * @param {string} [startDir] - limiting folder; the levels above it are marked as not listable.
 * @returns {IPathInputSegment[]} one segment per level; empty for an empty path.
 * @function pathSegments
 * @memberOf module:harness-core/ui/undrawn/harness-path-input/path-input-path
 */
export function pathSegments(
  path: string,
  startDir?: string
): IPathInputSegment[] {
  const root = startDir?.trim();
  const levels: string[] = [];
  let level = normalizePath(path);
  while (level) {
    levels.unshift(level);
    if (level === "/") break;
    level = parentPath(level);
  }
  return levels.map((item) => ({
    name: item === "/" ? item : item.slice(item.lastIndexOf("/") + 1),
    path: item,
    inside: !root || isInsidePath(item, root),
  }));
}
