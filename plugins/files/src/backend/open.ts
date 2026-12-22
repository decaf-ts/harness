import { spawn } from "node:child_process";
import { realpath, stat } from "node:fs/promises";
import {
  dirname,
  isAbsolute,
  relative,
  resolve,
  sep,
} from "node:path";
import type { FileOpenAction } from "../shared/contracts";
import { FilesOpenError } from "../shared/errors";
import { WORKSPACE_FILES_MAX_PATH_LENGTH } from "../shared/workspace-files";

export interface ResolvedOpenTarget {
  readonly path: string;
  readonly kind: "file" | "directory";
}

export interface OpenCommand {
  readonly command: string;
  readonly args: string[];
}

export type FileOpenLauncher = (
  command: string,
  args: readonly string[]
) => Promise<void>;

/**
 * @description Tell whether a resolved path stays inside a root directory
 * @summary Compares `target` with `root` through `path.relative`: the root
 * itself and any descendant are inside; a `..` segment or a different absolute
 * volume is outside. Used by the lexical and post-open realpath checks.
 * @param {string} root - resolved root directory.
 * @param {string} target - resolved path to test.
 * @returns {boolean} `true` when `target` is `root` or below it.
 * @function insideRoot
 * @memberOf module:harness-files/backend/open
 */
export function insideRoot(root: string, target: string): boolean {
  const confined = relative(root, target);
  return (
    confined === "" ||
    (confined !== ".." &&
      !confined.startsWith(`..${sep}`) &&
      !isAbsolute(confined))
  );
}

/**
 * @description Validate a workspace-relative path before any resolution
 * @summary Refuses a non-string, an empty path, one over 4096 characters, one
 * containing NUL, an absolute path (`/x`, `~/x`, `C:\x`, `\x`) and any `..`
 * segment with a 400 `FILES_OPEN_INVALID_PATH` {@link FilesOpenError}. The
 * path is returned unchanged; realpath confinement happens afterwards in
 * {@link resolveOpenTarget}.
 * @param {unknown} requested - the caller-supplied path.
 * @returns {string} the accepted workspace-relative path.
 * @throws {FilesOpenError} with reason `FILES_OPEN_INVALID_PATH` (400).
 * @function validateWorkspaceRelativePath
 * @memberOf module:harness-files
 */
export function validateWorkspaceRelativePath(requested: unknown): string {
  if (typeof requested !== "string" || requested.length === 0) {
    throw new FilesOpenError(
      "FILES_OPEN_INVALID_PATH",
      "An open request requires a non-empty workspace path"
    );
  }
  if (requested.length > WORKSPACE_FILES_MAX_PATH_LENGTH) {
    throw new FilesOpenError(
      "FILES_OPEN_INVALID_PATH",
      `An open request path must be at most ${WORKSPACE_FILES_MAX_PATH_LENGTH} characters`
    );
  }
  if (requested.includes("\0")) {
    throw new FilesOpenError(
      "FILES_OPEN_INVALID_PATH",
      "An open request path must not contain NUL"
    );
  }
  if (
    isAbsolute(requested) ||
    /^(?:\/|~|[A-Za-z]:|\\\\)/.test(requested)
  ) {
    throw new FilesOpenError(
      "FILES_OPEN_INVALID_PATH",
      "An open request path must be workspace-relative"
    );
  }
  if (requested.split(/[\\/]/).some((segment) => segment === "..")) {
    throw new FilesOpenError(
      "FILES_OPEN_INVALID_PATH",
      "An open request path must not contain '..'"
    );
  }
  return requested;
}

/**
 * @description Decide whether a peer socket address is loopback
 * @summary Allows `127.0.0.0/8`, `::1`, `0:0:0:0:0:0:0:1` and
 * `::ffff:127.0.0.1`; every other or absent address is refused. Proxy headers
 * are never consulted.
 * @param {string | null | undefined} remoteAddress - the request peer socket address.
 * @returns {{ allowed: boolean; reason?: string }} the decision and denial reason.
 * @function decideLocalOnlyAccess
 * @memberOf module:harness-files
 */
export function decideLocalOnlyAccess(
  remoteAddress: string | null | undefined
): { allowed: boolean; reason?: string } {
  const normalized = String(remoteAddress ?? "").trim().toLowerCase();
  const allowed =
    normalized === "::1" ||
    normalized === "0:0:0:0:0:0:0:1" ||
    normalized === "::ffff:127.0.0.1" ||
    normalized.startsWith("127.");
  return allowed
    ? { allowed: true }
    : {
        allowed: false,
        reason: "Opening files is only allowed from the local machine",
      };
}

export async function resolveOpenTarget(
  workspaceRoot: string,
  requested: string
): Promise<ResolvedOpenTarget> {
  if (typeof requested !== "string" || requested.length === 0) {
    throw new FilesOpenError(
      "FILES_OPEN_INVALID_PATH",
      "An open request requires a non-empty workspace path"
    );
  }
  if (isAbsolute(requested)) {
    throw new FilesOpenError(
      "FILES_OPEN_INVALID_PATH",
      "An open request path must be workspace-relative"
    );
  }
  const root = resolve(workspaceRoot);
  const lexical = resolve(root, requested);
  if (!insideRoot(root, lexical)) {
    throw new FilesOpenError(
      "FILES_OPEN_FORBIDDEN",
      "The open request path escapes the workspace"
    );
  }
  let canonicalRoot: string;
  try {
    canonicalRoot = await realpath(root);
  } catch {
    throw new FilesOpenError(
      "FILES_OPEN_FAILED",
      `The workspace root cannot be resolved: ${root}`
    );
  }
  let canonical: string;
  try {
    canonical = await realpath(lexical);
  } catch {
    throw new FilesOpenError(
      "FILES_OPEN_NOT_FOUND",
      `The open request path does not exist: ${requested}`
    );
  }
  if (!insideRoot(canonicalRoot, canonical)) {
    throw new FilesOpenError(
      "FILES_OPEN_FORBIDDEN",
      "The open request path escapes the workspace through a link"
    );
  }
  const info = await stat(canonical);
  if (!info.isFile() && !info.isDirectory()) {
    throw new FilesOpenError(
      "FILES_OPEN_INVALID_PATH",
      "The open request path must name a file or directory"
    );
  }
  return {
    path: canonical,
    kind: info.isDirectory() ? "directory" : "file",
  };
}

export function openCommandFor(
  platform: NodeJS.Platform,
  action: FileOpenAction,
  target: string
): OpenCommand {
  if (platform === "darwin") {
    return action === "reveal"
      ? { command: "open", args: ["-R", target] }
      : { command: "open", args: [target] };
  }
  if (platform === "win32") {
    return action === "reveal"
      ? { command: "explorer", args: [`/select,${target}`] }
      : { command: "explorer", args: [target] };
  }
  if (platform === "linux") {
    return action === "reveal"
      ? { command: "xdg-open", args: [dirname(target)] }
      : { command: "xdg-open", args: [target] };
  }
  throw new FilesOpenError(
    "FILES_OPEN_UNSUPPORTED",
    `Opening paths is not supported on platform "${platform}"`
  );
}

export function launchDetached(
  command: string,
  args: readonly string[]
): Promise<void> {
  return new Promise<void>((resolvePromise, rejectPromise) => {
    const child = spawn(command, [...args], {
      detached: true,
      stdio: "ignore",
    });
    let settled = false;
    const settle = (error?: Error): void => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      child.unref();
      if (error) rejectPromise(error);
      else resolvePromise();
    };
    const timer = setTimeout(() => settle(), 500);
    child.once("error", (error: Error) => settle(error));
    child.once("spawn", () => settle());
  });
}
