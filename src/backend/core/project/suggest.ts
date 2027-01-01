/**
 * @module harness/backend/core/project/suggest
 * @description Pure helpers of the project suggestion rule.
 * @summary Compares folders by real path segments, reads the owner of a git
 * remote address and reads the `origin` address of a folder with git run from
 * an argument array (never a shell). Nothing here throws: a missing folder, a
 * folder without a repository, an address that does not parse, or a git that
 * fails or takes too long answers nothing.
 */
import { execFile } from "node:child_process";
import { realpath } from "node:fs/promises";
import { childEnvironment } from "../tools/childEnvironment";

/** Time limit of reading one remote address; a slower git gives no answer. */
export const REMOTE_ORIGIN_TIMEOUT_MS = 1500;

/**
 * @description Runs one git command without a shell
 * @summary The default runner of {@link readRemoteOrigin}; tests give their own.
 * @param {readonly string[]} args - git arguments.
 * @param {{ cwd: string; timeout: number }} options - folder and time limit.
 * @return {Promise<{ stdout?: string | Buffer }>} the command output.
 * @category Projects
 */
export type RemoteOriginRunner = (
  args: readonly string[],
  options: { cwd: string; timeout: number }
) => Promise<{ stdout?: string | Buffer }>;

/**
 * Explicit entries that remove every inherited `GIT_*` variable from the git call, so no
 * inherited variable redirects it (repository, config, index or hooks).
 */
function withoutInheritedGitVariables(): NodeJS.ProcessEnv {
  const overrides: NodeJS.ProcessEnv = {};
  for (const key of Object.keys(process.env)) {
    if (key.toUpperCase().startsWith("GIT_")) overrides[key] = undefined;
  }
  return overrides;
}

const defaultRunner: RemoteOriginRunner = (args, options) =>
  new Promise((resolve, reject) => {
    execFile(
      "git",
      [...args],
      {
        cwd: options.cwd,
        timeout: options.timeout,
        windowsHide: true,
        maxBuffer: 4096,
        env: childEnvironment(withoutInheritedGitVariables()),
      },
      (error, stdout) => {
        if (error) reject(error);
        else resolve({ stdout });
      }
    );
  });

interface PathParts {
  readonly segments: string[];
  readonly foldCase: boolean;
}

/** Splits a POSIX or Windows path into its segments, folding case for Windows paths. */
function pathParts(value: string): PathParts | undefined {
  if (typeof value !== "string") return undefined;
  const raw = value.trim();
  if (!raw.length) return undefined;
  const windows =
    /^[A-Za-z]:/.test(raw) || raw.startsWith("\\\\") || raw.includes("\\");
  const segments = raw
    .replace(/\\/g, "/")
    .split("/")
    .filter((part) => part.length > 0 && part !== ".")
    .map((part) => (windows ? part.toLowerCase() : part));
  return { segments, foldCase: windows };
}

/**
 * @description Whether a folder is the other or is inside it
 * @summary Compares real paths by segments, so `/a/lib` is not inside `/a/li`
 * and a name that starts like the folder does not count. Both separators are
 * accepted; a drive letter or UNC path reads without case.
 * @param {string} folder - the containing folder.
 * @param {string} path - the folder to test.
 * @return {boolean} true when `path` is `folder` or inside it.
 * @function sameOrInsideFolder
 * @category Projects
 */
export function sameOrInsideFolder(folder: string, path: string): boolean {
  const parent = pathParts(folder);
  const child = pathParts(path);
  if (!parent || !child) return false;
  if (parent.segments.length > child.segments.length) return false;
  return parent.segments.every(
    (segment, index) => segment === child.segments[index]
  );
}

/**
 * @description Number of segments of a path, for the deepest-folder comparison
 * @param {string} path - folder path.
 * @return {number} the number of segments, or `0` for an empty path.
 * @function folderDepth
 * @category Projects
 */
export function folderDepth(path: string): number {
  return pathParts(path)?.segments.length ?? 0;
}

/**
 * @description Owner key of a git remote address
 * @summary Reads the https and ssh forms (`https://[user:pass@]host/owner/name.git`,
 * `ssh://user@host[:port]/owner/name`, `user@host:owner/name`), drops the
 * credentials, the port, a trailing `.git` and the repository name, and
 * answers `<host>/<owner>` in lower case. Anything else gives nothing.
 * @param {string} address - one remote address as git prints it.
 * @return {string | undefined} `<host>/<owner>`, or `undefined` when refused.
 * @function remoteOwner
 * @category Projects
 */
export function remoteOwner(address: string): string | undefined {
  const raw = typeof address === "string" ? address.trim() : "";
  if (!raw.length) return undefined;
  let host: string | undefined;
  let path: string | undefined;
  if (raw.includes("://")) {
    let url: URL;
    try {
      url = new URL(raw);
    } catch {
      return undefined;
    }
    if (url.protocol !== "https:" && url.protocol !== "ssh:") {
      return undefined;
    }
    host = url.hostname;
    path = url.pathname;
  } else {
    const match = /^(?:[^@/\s]+@)?([A-Za-z0-9.-]+):(.+)$/.exec(raw);
    if (!match) return undefined;
    host = match[1];
    path = match[2];
  }
  host = host.toLowerCase();
  if (
    !/^[a-z0-9.-]+$/.test(host) ||
    host.startsWith(".") ||
    host.endsWith(".") ||
    host.includes("..")
  ) {
    return undefined;
  }
  const clean = path
    .replace(/^\/+/, "")
    .replace(/\/+$/, "")
    .replace(/\.git$/, "");
  const parts = clean.split("/");
  if (parts.length < 2) return undefined;
  const owner = parts[0];
  if (
    !owner ||
    !/^[A-Za-z0-9._-]+$/.test(owner) ||
    owner === "." ||
    owner === ".."
  ) {
    return undefined;
  }
  return `${host}/${owner.toLowerCase()}`;
}

/**
 * @description Real path of a folder, with its links resolved
 * @param {string} path - folder path.
 * @return {Promise<string | undefined>} the real path, or `undefined` when it cannot be resolved.
 * @function canonicalFolder
 * @category Projects
 */
export async function canonicalFolder(
  path: string
): Promise<string | undefined> {
  try {
    if (typeof path !== "string" || !path.trim().length) return undefined;
    return await realpath(path);
  } catch {
    return undefined;
  }
}

/**
 * @description Read the `origin` remote address of a folder
 * @summary Runs `git config --get remote.origin.url` with an argument array,
 * never a shell, inside the folder, with a short time limit. A folder that is
 * no repository, has no `origin`, or a git that fails or takes too long gives
 * `undefined`; the call never rejects.
 * @param {string} folder - folder to inspect.
 * @param {{ timeoutMs?: number; run?: RemoteOriginRunner }} [options] - time limit and runner override.
 * @return {Promise<string | undefined>} the origin address, or `undefined`.
 * @function readRemoteOrigin
 * @category Projects
 */
export async function readRemoteOrigin(
  folder: string,
  options: { timeoutMs?: number; run?: RemoteOriginRunner } = {}
): Promise<string | undefined> {
  if (typeof folder !== "string" || !folder.trim().length) return undefined;
  const timeout = options.timeoutMs ?? REMOTE_ORIGIN_TIMEOUT_MS;
  const run = options.run ?? defaultRunner;
  try {
    const { stdout } = await run(
      ["config", "--get", "remote.origin.url"],
      { cwd: folder, timeout }
    );
    const value = String(stdout ?? "").trim();
    return value.length ? value : undefined;
  } catch {
    return undefined;
  }
}
