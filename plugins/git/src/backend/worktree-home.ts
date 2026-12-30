/**
 * @module harness-git/backend/worktree-home
 * @description Locations of managed worktrees.
 * @summary Relative paths resolve under the primary checkout; absolute paths
 * keep a repository-keyed layout `<absolute>/<repo-key>/<name>`.
 */
import { createHash } from "node:crypto";
import { basename, isAbsolute, join, relative, resolve, sep } from "node:path";
import { DEFAULT_WORKTREES_PATH } from "../shared/settings.js";
import { sanitizeWorktreeName } from "../shared/branch-name.js";

/**
 * @description Stable key of one repository inside an absolute managed folder
 * @summary Sanitized basename plus 8 hex characters of the canonical root's sha1.
 * @param {string} root - canonical repository root.
 * @return {string} the repository key.
 * @function repoKeyFor
 */
export function repoKeyFor(root: string): string {
  const base = sanitizeWorktreeName(basename(root)) ?? "repo";
  const hash = createHash("sha1").update(root).digest("hex").slice(0, 8);
  return `${base}-${hash}`;
}

/**
 * @description Absolute managed directory of one repository
 * @param {string} [root] - canonical repository root; omitted returns the configured path.
 * @param {string} [configuredPath] - configured worktrees path.
 * @return {string} the absolute managed directory (or the configured path without a root).
 * @function worktreesHome
 */
export function worktreesHome(
  root?: string,
  configuredPath: string = DEFAULT_WORKTREES_PATH
): string {
  if (root === undefined) return configuredPath;
  return isAbsolute(configuredPath)
    ? join(configuredPath, repoKeyFor(root))
    : resolve(root, configuredPath);
}

/** Alias of {@link worktreesHome}. */
export const repoWorktreesDir = worktreesHome;

/**
 * @description Absolute path one named worktree would occupy
 * @param {string} root - canonical repository root.
 * @param {string} name - sanitized worktree name.
 * @param {string} [configuredPath] - configured worktrees path.
 * @return {string} the target folder.
 * @function worktreePathFor
 */
export function worktreePathFor(
  root: string,
  name: string,
  configuredPath: string = DEFAULT_WORKTREES_PATH
): string {
  return join(worktreesHome(root, configuredPath), name);
}

/**
 * @description Containment check for removal
 * @summary The candidate must be a direct child of the canonical managed
 * directory; both inputs must be canonical absolute paths.
 * @param {string} dir - canonical managed directory.
 * @param {string} candidate - canonical worktree path.
 * @return {boolean} true when the candidate is a direct child.
 * @function isManagedWorktreeOf
 */
export function isManagedWorktreeOf(dir: string, candidate: string): boolean {
  const rel = relative(resolve(dir), resolve(candidate));
  return (
    rel !== "" &&
    rel !== ".." &&
    !rel.startsWith(`..${sep}`) &&
    !isAbsolute(rel) &&
    !rel.includes(sep)
  );
}
