/**
 * @module harness-git/backend/workspace-gate
 * @description Workspace lookup, repository and worktree selection, and the
 * loopback rule for change routes.
 * @summary Every git route starts from the registered workspace root; a
 * repository or checkout requested by the caller must appear in the lists git
 * gives for that workspace.
 */
import { existsSync } from "node:fs";
import { readdir, realpath } from "node:fs/promises";
import { isAbsolute, join, relative, resolve, sep } from "node:path";
import { Service } from "@decaf-ts/core";
import { BaseError } from "@decaf-ts/db-decorators";
import { relativePathProblem } from "../shared/contracts.js";
import {
  GitForbiddenError,
  GitNotFoundError,
  GitUnavailableError,
  GitValidationError,
} from "../shared/errors.js";
import type { GitRunner, GitRunResult } from "./git-runner.js";
import {
  OPERATION_MARKERS,
  gitPathArgv,
  operationMarkersArgv,
  parseWorktreeList,
  gitDirArgv,
  topLevelArgv,
  worktreeListArgv,
  type GitWorktreeRecord,
} from "./git-parsers.js";

const DISCOVERY_LIMIT = 200;
const DISCOVERY_TIMEOUT_MS = 5000;
const DISCOVERY_CACHE_TTL_MS = 60000;

interface RepoRootsCacheEntry {
  roots: string[];
  expires: number;
}

const repoRootsCache = new Map<string, RepoRootsCacheEntry>();
const repoRootsInFlight = new Map<string, Promise<string[]>>();

let worktreeListSupportsZ: boolean | undefined;

/**
 * @description Decide whether a peer address is loopback
 * @summary Allows `127.0.0.0/8`, `::1`, `0:0:0:0:0:0:0:1` and
 * `::ffff:127.0.0.1`; proxy headers are never consulted.
 * @param {string | null | undefined} remoteAddress - peer socket address.
 * @return {{ allowed: boolean; reason?: string }} the decision and denial reason.
 * @function decideLocalOnlyAccess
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
        reason: "Git changes are only allowed from the local machine",
      };
}

/**
 * @description Resolve a registered workspace id to its canonical root
 * @param {string} workspaceId - registered workspace id.
 * @return {Promise<string>} canonical absolute workspace root.
 * @throws {GitNotFoundError} (404) for an empty id.
 * @throws {GitUnavailableError} (503) when the workspace registry is absent.
 * @function resolveWorkspaceRoot
 */
export async function resolveWorkspaceRoot(workspaceId: string): Promise<string> {
  if (typeof workspaceId !== "string" || workspaceId.trim().length === 0) {
    throw new GitNotFoundError("A workspace id is required");
  }
  let registry: { requireRoot(id: string): Promise<string> };
  try {
    registry = Service.get("harness-workspace-registry") as unknown as {
      requireRoot(id: string): Promise<string>;
    };
  } catch {
    throw new GitUnavailableError("git requires the workspace registry");
  }
  try {
    return resolve(await registry.requireRoot(workspaceId.trim()));
  } catch (error: unknown) {
    if (error instanceof BaseError) throw error;
    throw new GitUnavailableError("Cannot resolve the workspace");
  }
}

/**
 * @description Task that owns a registered folder, when its workspace record names one
 * @param {string} path - folder of the checkout.
 * @return {Promise<string | undefined>} the task id, or `undefined` when the folder has none.
 * @function resolveWorkspaceTaskId
 */
export async function resolveWorkspaceTaskId(
  path: string
): Promise<string | undefined> {
  try {
    const registry = Service.get("harness-workspace-registry") as unknown as {
      resolveByPath(
        path: string
      ): Promise<{ taskId?: string } | undefined>;
    };
    const view = await registry.resolveByPath(path);
    return typeof view?.taskId === "string" && view.taskId
      ? view.taskId
      : undefined;
  } catch {
    return undefined;
  }
}

/**
 * @description Platform-aware identity of an absolute path
 * @param {string} path - path to normalize.
 * @return {string} path without trailing separators.
 * @function pathIdentity
 */
export function pathIdentity(path: string): string {
  const absolute = resolve(path).replace(/[\\/]+$/, "");
  return process.platform === "win32" ? absolute.toLowerCase() : absolute;
}

/**
 * @description Tell whether a resolved path stays inside a root
 * @param {string} root - resolved root directory.
 * @param {string} target - resolved path.
 * @return {boolean} true when the target is the root or below it.
 * @function insideRoot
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

async function directRepoRoot(
  runner: GitRunner,
  cwd: string
): Promise<string> {
  const result = await runner.run(topLevelArgv(), cwd, {
    read: true,
    timeoutMs: DISCOVERY_TIMEOUT_MS,
  });
  if (result.exitCode !== 0) throw new GitNotFoundError("not a git repository");
  const root = result.stdout.trim();
  if (root === "") throw new GitNotFoundError("not a git repository");
  // `core.worktree` can name any folder: one that does not hold `cwd` is refused.
  const [top, folder] = await Promise.all([
    realpath(root).catch(() => undefined),
    realpath(cwd),
  ]);
  if (top === undefined || !insideRoot(top, folder)) {
    throw new GitNotFoundError("the git work tree does not contain the folder");
  }
  // A folder above may be another repository: it must answer the same one.
  const [own, above] = await Promise.all(
    [cwd, root].map((dir) =>
      runner.run(gitDirArgv(), dir, {
        read: true,
        timeoutMs: DISCOVERY_TIMEOUT_MS,
      })
    )
  );
  if (above!.exitCode !== 0 || above!.stdout !== own!.stdout) {
    throw new GitNotFoundError("the git work tree belongs to another repository");
  }
  return root;
}

/**
 * @description Refuse a checkout whose work tree is some other folder
 * @summary Run before a discovered or selected checkout is used: the discovery
 * answer is cached, and a linked checkout has a configuration of its own, so
 * `core.worktree` may have moved since or apart from discovery.
 * @param {GitRunner} runner - git runner.
 * @param {string} checkoutRoot - top of the checkout about to be used.
 * @param {AbortSignal} [signal] - caller cancellation.
 * @return {Promise<void>} resolves when git answers the checkout itself.
 * @throws {GitForbiddenError} (403) when git answers another folder.
 * @throws {GitNotFoundError} (404) when the checkout is no longer a repository.
 * @function assertCheckout
 */
export async function assertCheckout(
  runner: GitRunner,
  checkoutRoot: string,
  signal?: AbortSignal
): Promise<void> {
  const result = await runner.run(topLevelArgv(), checkoutRoot, {
    read: true,
    timeoutMs: DISCOVERY_TIMEOUT_MS,
    signal,
  });
  if (result.exitCode !== 0) throw new GitNotFoundError("not a git repository");
  const [top, own] = await Promise.all(
    [result.stdout.trim(), checkoutRoot].map((path) =>
      realpath(path).catch(() => path)
    )
  );
  if (pathIdentity(top!) !== pathIdentity(own!)) {
    throw new GitForbiddenError(
      "core.worktree points outside this checkout"
    );
  }
}

async function discoverRepoRoots(
  runner: GitRunner,
  cwd: string
): Promise<string[]> {
  try {
    return [await directRepoRoot(runner, cwd)];
  } catch (error: unknown) {
    if (!(error instanceof GitNotFoundError)) throw error;
    const entries = await readdir(cwd, { withFileTypes: true }).catch(() => []);
    const roots: string[] = [];
    for (const entry of entries
      .filter(
        (item) =>
          item.isDirectory() &&
          !item.name.startsWith(".") &&
          item.name !== "node_modules"
      )
      .sort((left, right) => left.name.localeCompare(right.name))
      .slice(0, DISCOVERY_LIMIT)) {
      try {
        const root = await directRepoRoot(runner, join(cwd, entry.name));
        if (!roots.some((existing) => pathIdentity(existing) === pathIdentity(root))) {
          roots.push(root);
        }
      } catch {
        // Ordinary child directory; keep discovering sibling repositories.
      }
    }
    return roots;
  }
}

/**
 * @description Discover the workspace repository or its direct child repositories
 * @param {GitRunner} runner - git runner.
 * @param {string} workspaceRoot - canonical workspace root.
 * @return {Promise<string[]>} repository roots in discovery order.
 * @function repoRoots
 */
export function repoRoots(
  runner: GitRunner,
  workspaceRoot: string
): Promise<string[]> {
  const cached = repoRootsCache.get(workspaceRoot);
  if (cached !== undefined && cached.expires > Date.now()) {
    return Promise.resolve(cached.roots);
  }
  const pending = repoRootsInFlight.get(workspaceRoot);
  if (pending !== undefined) return pending;
  const promise = discoverRepoRoots(runner, workspaceRoot).then(
    (roots) => {
      repoRootsCache.set(workspaceRoot, {
        roots,
        expires: Date.now() + DISCOVERY_CACHE_TTL_MS,
      });
      repoRootsInFlight.delete(workspaceRoot);
      return roots;
    },
    (error: unknown) => {
      repoRootsInFlight.delete(workspaceRoot);
      throw error;
    }
  );
  repoRootsInFlight.set(workspaceRoot, promise);
  return promise;
}

/**
 * @description Invalidate the repository discovery cache (tests and workspace moves)
 * @return {void}
 * @function clearRepoRootsCache
 */
export function clearRepoRootsCache(): void {
  repoRootsCache.clear();
  repoRootsInFlight.clear();
  worktreeListSupportsZ = undefined;
}

/**
 * @description Resolve the selected repository root
 * @summary An absent `repo` means the first repository found; a requested
 * repository that git does not list for the workspace is refused.
 * @param {GitRunner} runner - git runner.
 * @param {string} workspaceRoot - canonical workspace root.
 * @param {string | undefined} selected - requested repository root.
 * @param {string[]} roots - repositories found for the workspace.
 * @return {string | undefined} the selected root, or undefined without repositories.
 * @throws {GitValidationError} (400) when the requested repository is not listed.
 * @function selectRepository
 */
export function selectRepository(
  selected: string | undefined,
  roots: readonly string[]
): string | undefined {
  if (roots.length === 0) return undefined;
  if (selected === undefined || selected === "") return roots[0];
  const identity = pathIdentity(selected);
  const match = roots.find((root) => pathIdentity(root) === identity);
  if (match === undefined) {
    throw new GitValidationError(
      `Repository "${selected}" is not one of the workspace repositories`
    );
  }
  return match;
}

/**
 * Working folder of the primary checkout. Git lists the primary checkout of a
 * submodule by its git directory. The folder `core.worktree` names replaces it
 * only when its own `.git` leads back to that git directory; any other answer
 * keeps the listed path, which `assertCheckout` refuses.
 */
async function primaryWorkingFolder(
  runner: GitRunner,
  listed: string,
  signal?: AbortSignal
): Promise<string> {
  if (existsSync(join(listed, ".git"))) return listed;
  const options = { read: true, timeoutMs: DISCOVERY_TIMEOUT_MS, signal };
  const result = await runner.run(topLevelArgv(), listed, options);
  const top = result.stdout.trim();
  if (result.exitCode !== 0 || !existsSync(join(top, ".git"))) return listed;
  const [own, back] = await Promise.all(
    [listed, top].map((dir) => runner.run(gitDirArgv(), dir, options))
  );
  return own!.exitCode === 0 &&
    back!.exitCode === 0 &&
    own!.stdout === back!.stdout
    ? top
    : listed;
}

/**
 * @description List the usable checkouts of a repository
 * @summary Prunable records (whose directory vanished) are excluded. The
 * primary checkout of a submodule is listed by its working folder.
 * @param {GitRunner} runner - git runner.
 * @param {string} cwd - directory inside the repository.
 * @param {AbortSignal} [signal] - cancellation signal.
 * @return {Promise<GitWorktreeRecord[]>} listed checkouts, primary first.
 * @function listedWorktrees
 */
export async function listedWorktrees(
  runner: GitRunner,
  cwd: string,
  signal?: AbortSignal
): Promise<GitWorktreeRecord[]> {
  let result: GitRunResult;
  if (worktreeListSupportsZ === false) {
    result = await runner.run(worktreeListArgv(false), cwd, { read: true, signal });
  } else {
    result = await runner.run(worktreeListArgv(true), cwd, { read: true, signal });
    if (result.exitCode === 0) {
      worktreeListSupportsZ = true;
    } else {
      worktreeListSupportsZ = false;
      result = await runner.run(worktreeListArgv(false), cwd, { read: true, signal });
    }
  }
  if (result.exitCode !== 0) return [];
  const records = parseWorktreeList(result.stdout);
  const primary = records[0];
  if (primary !== undefined) {
    primary.path = await primaryWorkingFolder(runner, primary.path, signal);
  }
  return records.filter((entry) => !entry.prunable);
}

/**
 * @description Resolve the optional checkout selector of a repository
 * @summary The requested path must appear in the repository's worktree list;
 * an absent value leaves the default directory in place.
 * @param {GitRunner} runner - git runner.
 * @param {string} repositoryRoot - selected repository root.
 * @param {string | undefined} requested - requested checkout path.
 * @param {string} fallback - directory used when no checkout was requested.
 * @param {AbortSignal} [signal] - cancellation signal.
 * @return {Promise<string>} the directory git commands should run in.
 * @throws {GitValidationError} (400) when the requested checkout is not listed.
 * @function resolveWorktreePath
 */
export async function resolveWorktreePath(
  runner: GitRunner,
  repositoryRoot: string,
  requested: string | undefined,
  fallback: string,
  signal?: AbortSignal
): Promise<string> {
  if (requested === undefined || requested === "") return fallback;
  const identity = pathIdentity(requested);
  const match = (await listedWorktrees(runner, repositoryRoot, signal)).find(
    (entry) => pathIdentity(entry.path) === identity
  );
  if (match === undefined) {
    throw new GitValidationError(`Unknown worktree "${requested}"`);
  }
  return match.path;
}

/** Options accepted by repository routes. */
export interface GitTargetOptions {
  /** Requested repository root; absent means the first repository found. */
  repo?: string;
  /** Requested checkout path; absent means the workspace's default checkout. */
  worktree?: string;
  /** Cancellation signal. */
  signal?: AbortSignal;
}

/** The repository and checkout one request works on. */
export interface GitTarget {
  workspaceRoot: string;
  repositories: string[];
  repositoryRoot: string;
  /**
   * Top of the selected checkout: git runs here, and every path a route takes
   * or gives is relative to it.
   */
  checkoutRoot: string;
}

/**
 * @description Resolve the repository and checkout of one request
 * @summary The one base of the plugin's paths: git reports paths relative to
 * the top of the checkout, so commands run there even when the workspace is a
 * folder inside it.
 * @param {GitRunner} runner - git runner.
 * @param {string} workspaceId - registered workspace id.
 * @param {GitTargetOptions} [options] - repository/worktree selection.
 * @return {Promise<GitTarget | null>} the target, or null outside a repository.
 * @throws {GitValidationError} (400) when the repository or checkout is not listed.
 * @throws {GitForbiddenError} (403) when `core.worktree` moves the checkout elsewhere.
 * @function resolveTarget
 */
export async function resolveTarget(
  runner: GitRunner,
  workspaceId: string,
  options: GitTargetOptions = {}
): Promise<GitTarget | null> {
  const workspaceRoot = await resolveWorkspaceRoot(workspaceId);
  const repositories = await repoRoots(runner, workspaceRoot);
  if (repositories.length === 0) return null;
  const repositoryRoot = selectRepository(options.repo, repositories)!;
  const checkoutRoot = await resolveWorktreePath(
    runner,
    repositoryRoot,
    options.worktree,
    repositoryRoot,
    options.signal
  );
  await assertCheckout(runner, checkoutRoot, options.signal);
  return { workspaceRoot, repositories, repositoryRoot, checkoutRoot };
}

/**
 * @description Turn a workspace-relative path into a checkout-relative one
 * @summary For the routes whose contract speaks in workspace paths (marks,
 * lines and blame). The file is confined to the workspace and to the checkout
 * by real path.
 * @param {string} workspaceRoot - canonical workspace root.
 * @param {string} checkoutRoot - top of the checkout.
 * @param {unknown} path - workspace-relative path.
 * @return {Promise<string>} the `/`-separated checkout-relative path.
 * @throws {GitValidationError} (400) for a malformed relative path.
 * @throws {GitForbiddenError} (403) when the path leaves the workspace or the repository.
 * @function toCheckoutPath
 */
export async function toCheckoutPath(
  workspaceRoot: string,
  checkoutRoot: string,
  path: unknown
): Promise<string> {
  const absolute = await confinePath(workspaceRoot, path);
  if (!insideRoot(checkoutRoot, absolute)) {
    throw new GitForbiddenError("The path escapes the repository");
  }
  return relative(checkoutRoot, absolute).split(sep).join("/");
}

/**
 * @description Turn a checkout-relative path into a workspace-relative one
 * @param {string} workspaceRoot - canonical workspace root.
 * @param {string} checkoutRoot - top of the checkout.
 * @param {string} path - checkout-relative path, as git reports it.
 * @return {string | undefined} the `/`-separated workspace path, or undefined outside the workspace.
 * @function toWorkspacePath
 */
export function toWorkspacePath(
  workspaceRoot: string,
  checkoutRoot: string,
  path: string
): string | undefined {
  const absolute = resolve(checkoutRoot, path);
  if (!insideRoot(workspaceRoot, absolute)) return undefined;
  const confined = relative(workspaceRoot, absolute);
  return confined === "" ? undefined : confined.split(sep).join("/");
}

/**
 * @description Refuse a path that goes through a git directory
 * @summary A repository configuration can hold credentials.
 * @param {string} path - relative path with `/` or `\\` separators.
 * @return {void}
 * @throws {GitForbiddenError} (403) when a segment is `.git`, in any case.
 * @function refuseGitDirectory
 */
export function refuseGitDirectory(path: string): void {
  if (path.split(/[\\/]+/).some((part) => part.toLowerCase() === ".git")) {
    throw new GitForbiddenError("A .git path is never served");
  }
}

/**
 * @description Confine one workspace-relative path by lexical and real path
 * @param {string} root - canonical root directory.
 * @param {unknown} path - workspace-relative path.
 * @param {{ mustExist?: boolean }} [options] - refuse a missing target with 404.
 * @return {Promise<string>} the canonical path when it exists, otherwise the lexical path.
 * @throws {GitValidationError} (400) for a malformed relative path.
 * @throws {GitForbiddenError} (403) when the path escapes the root.
 * @throws {GitNotFoundError} (404) when the target is missing and required.
 * @function confinePath
 */
export async function confinePath(
  root: string,
  path: unknown,
  options: { mustExist?: boolean } = {}
): Promise<string> {
  const problem = relativePathProblem(path);
  if (problem !== null) throw new GitValidationError(problem);
  const base = resolve(root);
  const lexical = resolve(base, path as string);
  if (!insideRoot(base, lexical)) {
    throw new GitForbiddenError("The path escapes the workspace");
  }
  let canonicalRoot: string;
  try {
    canonicalRoot = await realpath(base);
  } catch {
    throw new GitNotFoundError("The workspace root cannot be resolved");
  }
  try {
    const canonical = await realpath(lexical);
    if (!insideRoot(canonicalRoot, canonical)) {
      throw new GitForbiddenError("The path escapes the workspace through a link");
    }
    return canonical;
  } catch (error: unknown) {
    if (error instanceof GitForbiddenError) throw error;
    if (options.mustExist === true) {
      throw new GitNotFoundError("The requested path does not exist");
    }
    return lexical;
  }
}

/**
 * @description Whether any git operation marker is present
 * @summary Resolves every marker path in one spawn, falling back to one probe
 * per marker when the combined call fails.
 * @param {GitRunner} runner - git runner.
 * @param {string} cwd - directory inside the repository or worktree.
 * @param {AbortSignal} [signal] - cancellation signal.
 * @return {Promise<boolean>} true when a merge, rebase, cherry-pick, revert or bisect is open.
 * @function operationInProgress
 */
export async function operationInProgress(
  runner: GitRunner,
  cwd: string,
  signal?: AbortSignal
): Promise<boolean> {
  const resolved = await runner.run(operationMarkersArgv(), cwd, {
    read: true,
    signal,
  });
  if (resolved.exitCode === 0) {
    const markers = resolved.stdout
      .split("\n")
      .map((line) => line.trim())
      .filter((line) => line !== "");
    return markers.some((markerPath) => existsSync(resolve(cwd, markerPath)));
  }
  let inProgress = false;
  for (const marker of OPERATION_MARKERS) {
    const single = await runner.run(gitPathArgv(marker), cwd, {
      read: true,
      signal,
    });
    const markerPath = single.stdout.trim();
    if (markerPath !== "" && existsSync(resolve(cwd, markerPath))) inProgress = true;
  }
  return inProgress;
}

export type { GitRunResult };
