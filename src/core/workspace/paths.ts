import { realpath } from "node:fs/promises";
import { homedir } from "node:os";
import { join, posix, win32 } from "node:path";
import { WorkspaceError } from "./errors";

export function fullyQualifiedWorkspacePath(
  path: string,
  platform: NodeJS.Platform = process.platform
): boolean {
  if (typeof path !== "string" || path.length === 0) return false;
  if (platform !== "win32") return posix.isAbsolute(path);
  const root = win32.parse(path).root;
  return win32.isAbsolute(path) && root !== "\\" && root !== "/";
}

export function defaultWorkspaceTitle(
  path: string,
  platform: NodeJS.Platform = process.platform
): string {
  const pathApi = platform === "win32" ? win32 : posix;
  return pathApi.basename(path) || pathApi.parse(path).root;
}

export async function realpathNormalize(path: string): Promise<string> {
  if (!fullyQualifiedWorkspacePath(path)) {
    throw new WorkspaceError(
      "WORKSPACE_INVALID_PATH",
      `Workspace path is not fully qualified: "${path}"`
    );
  }
  try {
    return await realpath(path);
  } catch (error: unknown) {
    const code = (error as NodeJS.ErrnoException)?.code;
    throw new WorkspaceError(
      "WORKSPACE_INVALID_PATH",
      code === "ENOENT"
        ? `Workspace path does not exist: "${path}"`
        : `Workspace path cannot be resolved: "${path}"`
    );
  }
}

/**
 * @description Test whether a resolved target is the root itself or a child of it
 * @summary Compares the two paths with the platform-appropriate path API after
 * resolving them, so `..` segments and redundant separators cannot escape the
 * containment check. A relative result that starts with `..` or is absolute
 * means the target is outside the root.
 * @param {string} root - the containing directory.
 * @param {string} target - the path to test.
 * @param {NodeJS.Platform} [platform] - path flavour; defaults to the current process.
 * @return {boolean} true when `target` equals `root` or lives beneath it.
 * @function isSameOrInside
 * @category Workspace
 */
export function isSameOrInside(
  root: string,
  target: string,
  platform: NodeJS.Platform = process.platform
): boolean {
  const pathApi = platform === "win32" ? win32 : posix;
  const relationship = pathApi.relative(pathApi.resolve(root), pathApi.resolve(target));
  return (
    relationship.length === 0 ||
    (!relationship.startsWith("..") && !pathApi.isAbsolute(relationship))
  );
}

/**
 * @description Test whether a path resolves to a filesystem root
 * @summary Resolves the path and compares it to its parsed root (for example
 * `/` on POSIX or `C:\` on Windows) so a workspace cannot be opened at an
 * entire volume.
 * @param {string} path - the path to test.
 * @param {NodeJS.Platform} [platform] - path flavour; defaults to the current process.
 * @return {boolean} true when the resolved path is a filesystem root.
 * @function isFilesystemRoot
 * @category Workspace
 */
export function isFilesystemRoot(
  path: string,
  platform: NodeJS.Platform = process.platform
): boolean {
  const pathApi = platform === "win32" ? win32 : posix;
  const parsed = pathApi.parse(path);
  return pathApi.resolve(path) === pathApi.resolve(parsed.root);
}

const POSIX_FORBIDDEN_ROOTS = [
  "/etc",
  "/proc",
  "/sys",
  "/dev",
  "/boot",
  "/root",
  "/var/run",
  "/run",
  "/lost+found",
];

const HOME_SECRET_SUBTREES = [
  ".ssh",
  ".aws",
  ".gnupg",
  ".kube",
  ".password-store",
  ".decaf-harness",
  join(".config", "gcloud"),
  join(".config", "op"),
];

/**
 * @description Test whether a path is a protected system or secret location
 * @summary Backs `WORKSPACE_FORBIDDEN_ROOT`. Rejects a filesystem root, the
 * user home directory itself, platform system directories (`/etc`, `/proc`,
 * `/sys`, `/dev`, `/boot`, ... on POSIX; the Windows/Program Files/ProgramData
 * trees on Windows), and the credential subtrees under the home directory
 * (`.ssh`, `.aws`, `.gnupg`, `.kube`, `.password-store`, `.decaf-harness`,
 * `.config/gcloud`, `.config/op`).
 * @param {string} path - the canonical path to test.
 * @param {NodeJS.Platform} [platform] - path flavour; defaults to the current process.
 * @return {boolean} true when the path must not be used as a workspace root.
 * @function isForbiddenWorkspaceRoot
 * @category Workspace
 */
export function isForbiddenWorkspaceRoot(
  path: string,
  platform: NodeJS.Platform = process.platform
): boolean {
  const pathApi = platform === "win32" ? win32 : posix;
  if (isFilesystemRoot(path, platform)) return true;
  const home = pathApi.resolve(homedir());
  if (pathApi.resolve(path) === home) return true;
  if (platform === "win32") {
    const systemRoot = process.env.SystemRoot || "C:\\Windows";
    const protectedRoots = [
      systemRoot,
      "C:\\Program Files",
      "C:\\Program Files (x86)",
      "C:\\ProgramData",
    ];
    return protectedRoots.some((root) => isSameOrInside(root, path, platform));
  }
  if (POSIX_FORBIDDEN_ROOTS.some((root) => isSameOrInside(root, path, platform))) {
    return true;
  }
  return HOME_SECRET_SUBTREES.some((subtree) =>
    isSameOrInside(join(home, subtree), path, platform)
  );
}
