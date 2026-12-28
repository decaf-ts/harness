import { realpath } from "node:fs/promises";
import { homedir } from "node:os";
import { join, posix, win32 } from "node:path";
import { WorkspaceError } from "./errors";
import { harnessHomeProtectedPlaces } from "../home/locations";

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
 * containment check. A relative result that is `..`, goes through it or is absolute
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
    relationship !== ".." &&
    !relationship.startsWith(`..${pathApi.sep}`) &&
    !pathApi.isAbsolute(relationship)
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
  join(".config", "gcloud"),
  join(".config", "op"),
];

function systemPlaces(platform: NodeJS.Platform): string[] {
  if (platform !== "win32") return POSIX_FORBIDDEN_ROOTS;
  return [
    process.env.SystemRoot || "C:\\Windows",
    "C:\\Program Files",
    "C:\\Program Files (x86)",
    "C:\\ProgramData",
  ];
}

/**
 * @description The system folders and the secret folders of the user
 * @summary The one list behind {@link isForbiddenWorkspaceRoot} and the refusal of
 * a write that a link takes to one of them.
 * @param {NodeJS.Platform} [platform] - path flavour; defaults to the current process.
 * @return {string[]} absolute paths; each stands for all it holds.
 * @function forbiddenPlaces
 * @category Workspace
 */
export function forbiddenPlaces(
  platform: NodeJS.Platform = process.platform
): string[] {
  const home = (platform === "win32" ? win32 : posix).resolve(homedir());
  return [
    ...systemPlaces(platform),
    ...HOME_SECRET_SUBTREES.map((subtree) => join(home, subtree)),
    ...harnessHomeProtectedPlaces(platform),
  ];
}

/**
 * @description Test whether a path is a protected system or secret location
 * @summary The system folders and the secret subtrees of the user, without the
 * harness homes: the home owner checks those apart, so an earlier folder of
 * the record can be chosen again while still refusing nesting with the others.
 * @param {string} path - the canonical path to test.
 * @param {NodeJS.Platform} [platform] - path flavour; defaults to the current process.
 * @return {boolean} true when the path must not be used as a workspace root.
 * @function isForbiddenBaseWorkspaceRoot
 * @category Workspace
 */
export function isForbiddenBaseWorkspaceRoot(
  path: string,
  platform: NodeJS.Platform = process.platform
): boolean {
  const pathApi = platform === "win32" ? win32 : posix;
  if (isFilesystemRoot(path, platform)) return true;
  const home = pathApi.resolve(homedir());
  if (pathApi.resolve(path) === home) return true;
  const homeSecrets = HOME_SECRET_SUBTREES.map((subtree) => join(home, subtree));
  const places = [
    ...systemPlaces(platform),
    ...(platform === "win32" ? homeSecrets : homeSecrets),
  ];
  return places.some((place) => isSameOrInside(place, path, platform));
}

/**
 * @description Test whether a path is a protected system or secret location
 * @summary Backs `WORKSPACE_FORBIDDEN_ROOT`. Rejects a filesystem root, the
 * user home directory itself, platform system directories (`/etc`, `/proc`,
 * `/sys`, `/dev`, `/boot`, ... on POSIX; the Windows/Program Files/ProgramData
 * trees on Windows), and the credential subtrees under the home directory
 * (`.ssh`, `.aws`, `.gnupg`, `.kube`, `.password-store`, `.config/gcloud`,
 * `.config/op`), and every place of the harness home owner (the default, the
 * folder in use, the pending and earlier folders of the record, and the config
 * folder of `home.json`), inside or around it.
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
  if (isForbiddenBaseWorkspaceRoot(path, platform)) return true;
  const homes = harnessHomeProtectedPlaces(platform);
  return (
    homes.some((place) => isSameOrInside(place, path, platform)) ||
    homes.some((place) => isSameOrInside(path, place, platform))
  );
}
