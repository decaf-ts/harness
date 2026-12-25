import "reflect-metadata";
import { existsSync } from "node:fs";
import { appendFile, mkdir, readFile, realpath } from "node:fs/promises";
import { isAbsolute, relative, resolve, sep } from "node:path";
import { Service, service, type MaybeContextualArg } from "@decaf-ts/core";
import {
  GIT_WORKTREE_BRANCH_PREFIX,
  type GitOperationError,
  type GitStatusResult,
  type GitSwitchResult,
  type GitWorktreeAddResult,
  type GitRemovalLoss,
  type GitWorktreeRemoveResult,
} from "../../shared/contracts.js";
import {
  GitNotFoundError,
  GitValidationError,
} from "../../shared/errors.js";
import { isValidWorktreesPath } from "../../shared/settings.js";
import {
  sanitizeWorktreeName,
  validateBranchName,
} from "../../shared/branch-name.js";
import {
  ManagedGitRunner,
  type GitEnvironmentBuilders,
  type GitRunner,
} from "../git-runner.js";
import {
  branchDeleteAtArgv,
  branchDeleteForceArgv,
  branchOwnCommitsArgv,
  unheldCommitsArgv,
  checkRefFormatArgv,
  classifySwitchFailure,
  createBranchArgv,
  headBranchArgv,
  headShortArgv,
  statusPorcelainArgv,
  switchArgv,
  unmergedArgv,
  verifyRefArgv,
  verifyRevArgv,
  worktreeAddArgv,
  worktreeRemoveArgv,
} from "../git-parsers.js";
import {
  insideRoot,
  listedWorktrees,
  operationInProgress,
  pathIdentity,
  repoRoots,
  resolveTarget,
  resolveWorkspaceRoot,
  type GitTarget,
} from "../workspace-gate.js";
import {
  isManagedWorktreeOf,
  repoWorktreesDir,
  worktreePathFor,
} from "../worktree-home.js";
import { PollGuard } from "../poll-guard.js";
import type { GitRepositoryService } from "./GitRepositoryService.js";
import type { GitSettingsService } from "./GitSettingsService.js";
import type { GitTargetOptions } from "../workspace-gate.js";

const gitignoreWrites = new Map<string, Promise<string | undefined>>();

async function ensureGitignore(
  root: string,
  configuredPath: string
): Promise<string | undefined> {
  const target = resolve(root, configuredPath);
  if (!insideRoot(root, target)) {
    return "worktree path escapes repository; .gitignore was not updated";
  }
  const rel = relative(root, target);
  const entry =
    "/" +
    rel
      .split(sep)
      .filter((part) => part !== "")
      .join("/") +
    "/";
  const file = resolve(root, ".gitignore");
  const pending = gitignoreWrites.get(file);
  if (pending !== undefined) return pending;
  const write = (async (): Promise<string | undefined> => {
    try {
      let content = "";
      try {
        content = await readFile(file, "utf8");
      } catch (error: unknown) {
        if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
      }
      if (content.split(/\r?\n/).includes(entry)) return undefined;
      const newline = "\n";
      await appendFile(
        file,
        (content !== "" && !content.endsWith(newline) ? newline : "") +
          entry +
          newline,
        "utf8"
      );
      return undefined;
    } catch (error: unknown) {
      const detail = error instanceof Error ? error.message : String(error);
      return `could not add ${entry} to ${file}: ${detail}`;
    }
  })();
  gitignoreWrites.set(file, write);
  try {
    return await write;
  } finally {
    gitignoreWrites.delete(file);
  }
}

interface EventPoll {
  subscribers: Set<(payload: {
    path: string;
    status: GitStatusResult | null;
  }) => void>;
  guard: PollGuard;
  lastKey?: string;
}

function pollIntervalMs(): number {
  const raw = Number(process.env.HARNESS__GIT__POLL_MS);
  return Number.isFinite(raw) && raw > 0 ? raw : 30000;
}

/**
 * @description Branch, worktree and change-stream operations of the git plugin
 * @summary Registered as `harness-git-branch`. Branch switches are guarded
 * (conflicts, in-progress operations, branch checked out elsewhere); managed
 * worktrees live under the configured folder on a `wt/<name>` branch; one poll
 * loop per workspace feeds every change-stream reader.
 * @class GitBranchService
 * @extends Service
 */
@service("harness-git-branch")
export class GitBranchService extends Service {
  private _gitRunner: GitRunner;
  private environment?: GitEnvironmentBuilders;
  private readonly events = new Map<string, EventPoll>();

  constructor(runner?: GitRunner) {
    super();
    this._gitRunner = runner ?? new ManagedGitRunner();
  }

  /**
   * @description Set the command environment builders for new runners
   * @param {GitEnvironmentBuilders | undefined} environment - the host builders.
   * @return {void}
   */
  configureEnvironment(environment?: GitEnvironmentBuilders): void {
    this.environment = environment;
  }

  /** The git runner used by branch and worktree operations. */
  get gitRunner(): GitRunner {
    return this._gitRunner;
  }

  /**
   * @description Install a fresh runner (used when the plugin is enabled again)
   * @return {void}
   * @method
   */
  resetRunner(): void {
    this._gitRunner = new ManagedGitRunner(this.environment);
  }

  /**
   * @description Replace the git runner (test and embedding seam)
   * @param {GitRunner} runner - the runner to use from now on.
   * @return {void}
   * @method
   */
  useRunner(runner: GitRunner): void {
    this._gitRunner = runner;
  }

  /**
   * @description Stop every poll loop and abort running git commands
   * @return {void}
   * @method
   */
  dispose(): void {
    for (const poll of this.events.values()) poll.guard.stop();
    this.events.clear();
    this._gitRunner.dispose();
  }

  private async requireTarget(
    workspaceId: string,
    options: GitTargetOptions = {}
  ): Promise<GitTarget> {
    const target = await resolveTarget(this._gitRunner, workspaceId, options);
    if (target === null) {
      throw new GitNotFoundError("The workspace is not a git repository");
    }
    return target;
  }

  private async settings(
    ...args: MaybeContextualArg<any>
  ): Promise<{ worktreesPath: string }> {
    return Service.get<GitSettingsService>("harness-git-settings").get(
      ...args
    );
  }

  /**
   * @description Switch the workspace's checked-out branch
   * @param {string} workspaceId - registered workspace id.
   * @param {string} branch - existing local branch name.
   * @param {GitTargetOptions} [options] - repository/worktree selection.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @return {Promise<GitSwitchResult>} success or the classified refusal.
   * @method
   */
  async switchBranch(
    workspaceId: string,
    branch: string,
    options: GitTargetOptions = {},
    ...args: MaybeContextualArg<any>
  ): Promise<GitSwitchResult> {
    const { log } = (await this.logCtx(args, "switchBranch", true)).for(
      this.switchBranch
    );
    const target = await this.requireTarget(workspaceId, options);
    const formatted = await this._gitRunner.run(
      checkRefFormatArgv(branch),
      target.checkoutRoot,
      { read: true, signal: options.signal }
    );
    if (formatted.exitCode !== 0) {
      log.debug("Refused branch switch", { code: "invalid-branch-name" });
      return {
        ok: false,
        error: {
          code: "invalid-branch-name",
          message: formatted.stderr.trim() || "invalid branch name",
        },
      };
    }
    const verified = await this._gitRunner.run(
      verifyRefArgv(branch),
      target.checkoutRoot,
      { read: true, signal: options.signal }
    );
    if (verified.exitCode !== 0) {
      log.debug("Refused branch switch", { code: "target-branch-not-found" });
      return {
        ok: false,
        error: {
          code: "target-branch-not-found",
          message: `branch "${branch}" does not exist locally`,
        },
      };
    }
    const currentResult = await this._gitRunner.run(
      headBranchArgv(),
      target.checkoutRoot,
      { read: true, signal: options.signal }
    );
    if (currentResult.exitCode === 0 && currentResult.stdout.trim() === branch) {
      return { ok: true, branch };
    }
    const blocked = await this.guardBlock(target.checkoutRoot, branch, options.signal);
    if (blocked !== null) {
      log.debug("Refused branch switch", { code: blocked.code });
      return { ok: false, error: blocked };
    }
    const switched = await this._gitRunner.run(
      switchArgv(branch),
      target.checkoutRoot,
      { read: false, signal: options.signal }
    );
    if (switched.exitCode === 0) {
      log.info("Switched git branch");
      return { ok: true, branch };
    }
    const error = classifySwitchFailure(switched.stderr);
    log.debug("Refused branch switch", { code: error.code });
    return { ok: false, error };
  }

  /**
   * @description Create a branch from the current HEAD and switch to it
   * @param {string} workspaceId - registered workspace id.
   * @param {string} name - proposed branch name.
   * @param {GitTargetOptions} [options] - repository/worktree selection.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @return {Promise<GitSwitchResult>} success or the refusal.
   * @method
   */
  async createBranch(
    workspaceId: string,
    name: string,
    options: GitTargetOptions = {},
    ...args: MaybeContextualArg<any>
  ): Promise<GitSwitchResult> {
    const { log } = (await this.logCtx(args, "createBranch", true)).for(
      this.createBranch
    );
    const mirrorReason = validateBranchName(name);
    if (mirrorReason !== null) {
      return {
        ok: false,
        error: {
          code: "invalid-branch-name",
          message: `invalid branch name: ${mirrorReason}`,
        },
      };
    }
    const target = await this.requireTarget(workspaceId, options);
    const formatted = await this._gitRunner.run(
      checkRefFormatArgv(name),
      target.checkoutRoot,
      { read: true, signal: options.signal }
    );
    if (formatted.exitCode !== 0) {
      return {
        ok: false,
        error: {
          code: "invalid-branch-name",
          message: formatted.stderr.trim() || "invalid branch name",
        },
      };
    }
    const exists = await this._gitRunner.run(
      verifyRefArgv(name),
      target.checkoutRoot,
      { read: true, signal: options.signal }
    );
    if (exists.exitCode === 0) {
      return {
        ok: false,
        error: {
          code: "branch-already-exists",
          message: `branch "${name}" already exists`,
        },
      };
    }
    const blocked = await this.guardBlock(
      target.checkoutRoot,
      undefined,
      options.signal
    );
    if (blocked !== null) return { ok: false, error: blocked };
    const created = await this._gitRunner.run(
      createBranchArgv(name),
      target.checkoutRoot,
      { read: false, signal: options.signal }
    );
    if (created.exitCode === 0) {
      log.info("Created git branch");
      return { ok: true, branch: name };
    }
    return { ok: false, error: classifySwitchFailure(created.stderr) };
  }

  /**
   * @description Target folder and name of a worktree that would be created
   * @param {string} workspaceId - registered workspace id.
   * @param {string} rawName - proposed worktree name.
   * @param {GitTargetOptions} [options] - repository/worktree selection.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @return {Promise<{ name: string; branch: string; path: string } | null>} target, or null for an invalid name.
   * @method
   */
  async worktreeTarget(
    workspaceId: string,
    rawName: string,
    options: GitTargetOptions = {},
    ...args: MaybeContextualArg<any>
  ): Promise<{ name: string; branch: string; path: string } | null> {
    const { log } = (await this.logCtx(args, "worktreeTarget", true)).for(
      this.worktreeTarget
    );
    const name = sanitizeWorktreeName(rawName);
    if (name === null) return null;
    const target = await this.requireTarget(workspaceId, options);
    const listed = await listedWorktrees(this._gitRunner, target.checkoutRoot);
    const primary = listed[0]?.path ?? target.repositoryRoot;
    const configuredPath = (await this.settings(...args)).worktreesPath;
    if (!isValidWorktreesPath(configuredPath)) {
      throw new GitValidationError("invalid worktreesPath configuration");
    }
    log.debug("Resolved managed worktree target");
    return {
      name,
      branch: GIT_WORKTREE_BRANCH_PREFIX + name,
      path: worktreePathFor(primary, name, configuredPath),
    };
  }

  /**
   * @description Create a managed worktree on a new `wt/<name>` branch
   * @param {string} workspaceId - registered workspace id.
   * @param {string} rawName - proposed worktree name.
   * @param {string | undefined} baseRef - base revision; omitted means HEAD.
   * @param {GitTargetOptions} [options] - repository/worktree selection.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @return {Promise<GitWorktreeAddResult>} success with path or the refusal.
   * @method
   */
  async addWorktree(
    workspaceId: string,
    rawName: string,
    baseRef: string | undefined,
    options: GitTargetOptions = {},
    ...args: MaybeContextualArg<any>
  ): Promise<GitWorktreeAddResult> {
    const { log } = (await this.logCtx(args, "addWorktree", true)).for(
      this.addWorktree
    );
    const name = sanitizeWorktreeName(rawName);
    if (name === null) {
      return {
        ok: false,
        error: {
          code: "invalid-worktree-name",
          message: `invalid worktree name: ${JSON.stringify(rawName)}`,
        },
      };
    }
    const target = await this.requireTarget(workspaceId, options);
    const branch = GIT_WORKTREE_BRANCH_PREFIX + name;
    const formatted = await this._gitRunner.run(
      checkRefFormatArgv(branch),
      target.checkoutRoot,
      { read: true, signal: options.signal }
    );
    if (formatted.exitCode !== 0) {
      return {
        ok: false,
        error: {
          code: "invalid-worktree-name",
          message: formatted.stderr.trim() || "invalid worktree name",
        },
      };
    }
    const branchExists = await this._gitRunner.run(
      verifyRefArgv(branch),
      target.checkoutRoot,
      { read: true, signal: options.signal }
    );
    if (branchExists.exitCode === 0) {
      return {
        ok: false,
        error: {
          code: "worktree-already-exists",
          message: `branch "${branch}" already exists`,
        },
      };
    }
    const listed = await listedWorktrees(this._gitRunner, target.checkoutRoot);
    const primary = listed[0]?.path ?? target.repositoryRoot;
    const configuredPath = (await this.settings(...args)).worktreesPath;
    if (!isValidWorktreesPath(configuredPath)) {
      return {
        ok: false,
        error: {
          code: "internal",
          message: "invalid worktreesPath configuration",
        },
      };
    }
    const worktreePath = worktreePathFor(primary, name, configuredPath);
    if (existsSync(worktreePath)) {
      return {
        ok: false,
        error: {
          code: "worktree-already-exists",
          message: `worktree path already exists: ${worktreePath}`,
        },
      };
    }
    let base =
      baseRef === undefined || baseRef.trim() === "" ? "HEAD" : baseRef.trim();
    const verified = await this._gitRunner.run(
      verifyRevArgv(base),
      target.checkoutRoot,
      { read: true, signal: options.signal }
    );
    if (verified.exitCode !== 0) {
      if (base === "origin/HEAD") {
        base = "HEAD";
      } else {
        return {
          ok: false,
          error: {
            code: "base-ref-not-found",
            message: `base ref "${base}" does not resolve`,
          },
        };
      }
    }
    if (await operationInProgress(this._gitRunner, target.checkoutRoot, options.signal)) {
      return {
        ok: false,
        error: {
          code: "operation-in-progress",
          message: "a git operation is in progress",
        },
      };
    }
    let warning: string | undefined;
    if (!isAbsolute(configuredPath)) {
      warning = await ensureGitignore(primary, configuredPath);
    }
    await mkdir(repoWorktreesDir(primary, configuredPath), { recursive: true });
    const added = await this._gitRunner.run(
      worktreeAddArgv(worktreePath, branch, base),
      target.checkoutRoot,
      { read: false, signal: options.signal }
    );
    if (added.exitCode === 0) {
      log.info("Created managed worktree");
      return {
        ok: true,
        path: worktreePath,
        branch,
        name,
        ...(warning === undefined ? {} : { warning }),
      };
    }
    return { ok: false, error: classifySwitchFailure(added.stderr) };
  }

  /**
   * @description Remove a managed worktree
   * @summary The worktree is looked at on every call. The removal is refused as `worktree-dirty`
   * when it would lose something `acceptLosses` does not name: changes of the worktree
   * (`uncommitted-files`), or commits (`own-commits`) that no branch, tag or remote holds from its
   * HEAD (detached or not), or that only the `wt/` branch deleted by `deleteBranch` holds. The
   * refusal names everything that would be lost now in `error.losses`, so a caller confirms what it
   * showed and nothing that appeared later.
   * @param {string} workspaceId - registered workspace id.
   * @param {string} worktreePath - managed worktree path.
   * @param {{ acceptLosses?: GitRemovalLoss[]; deleteBranch?: boolean }} [opts] - `acceptLosses` names the losses the user accepted; `deleteBranch` deletes the `wt/` branch.
   * @param {GitTargetOptions} [options] - repository/worktree selection.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @return {Promise<GitWorktreeRemoveResult>} success (with a `warning` when the branch was kept) or the refusal.
   * @method
   */
  async removeWorktree(
    workspaceId: string,
    worktreePath: string,
    opts: { acceptLosses?: readonly GitRemovalLoss[]; deleteBranch?: boolean } = {},
    options: GitTargetOptions = {},
    ...args: MaybeContextualArg<any>
  ): Promise<GitWorktreeRemoveResult> {
    const { log } = (await this.logCtx(args, "removeWorktree", true)).for(
      this.removeWorktree
    );
    const target = await this.requireTarget(workspaceId, options);
    let canonical: string;
    try {
      canonical = await realpath(worktreePath);
    } catch {
      return {
        ok: false,
        error: {
          code: "worktree-not-found",
          message: `worktree path does not resolve: ${worktreePath}`,
        },
      };
    }
    if (pathIdentity(worktreePath) !== pathIdentity(canonical)) {
      return {
        ok: false,
        error: {
          code: "worktree-not-found",
          message: "a linked path cannot be removed as a worktree",
        },
      };
    }
    const listed = await listedWorktrees(this._gitRunner, target.checkoutRoot);
    let entry: (typeof listed)[number] | undefined;
    let mainCanonical: string | undefined;
    for (let index = 0; index < listed.length; index += 1) {
      const item = listed[index]!;
      let itemCanonical: string;
      try {
        itemCanonical = await realpath(item.path);
      } catch {
        continue;
      }
      if (index === 0) mainCanonical = itemCanonical;
      if (itemCanonical === canonical) entry = item;
    }
    if (entry === undefined) {
      return {
        ok: false,
        error: {
          code: "worktree-not-found",
          message: `git does not list ${canonical} as a worktree`,
        },
      };
    }
    if (mainCanonical !== undefined && canonical === mainCanonical) {
      return {
        ok: false,
        error: {
          code: "worktree-is-main",
          message: "the primary checkout cannot be removed",
        },
      };
    }
    const configuredPath = (await this.settings(...args)).worktreesPath;
    if (!isValidWorktreesPath(configuredPath)) {
      return {
        ok: false,
        error: {
          code: "internal",
          message: "invalid worktreesPath configuration",
        },
      };
    }
    const primary = listed[0]?.path ?? target.repositoryRoot;
    let managedCanonical: string | undefined;
    try {
      managedCanonical = await realpath(repoWorktreesDir(primary, configuredPath));
    } catch {
      managedCanonical = undefined;
    }
    if (
      managedCanonical === undefined ||
      !isManagedWorktreeOf(managedCanonical, canonical)
    ) {
      return {
        ok: false,
        error: {
          code: "worktree-not-found",
          message: "not a managed worktree of this repository",
        },
      };
    }
    const doomed =
      opts.deleteBranch === true &&
      entry.branch.startsWith(GIT_WORKTREE_BRANCH_PREFIX)
        ? entry.branch
        : undefined;
    let doomedOid = "";
    let ownCommits: string | undefined;
    if (doomed !== undefined) {
      const tip = await this._gitRunner.run(
        verifyRefArgv(doomed),
        target.checkoutRoot,
        { read: true, signal: options.signal }
      );
      const own = await this._gitRunner.run(
        branchOwnCommitsArgv(doomed),
        target.checkoutRoot,
        { read: true, signal: options.signal }
      );
      if (
        tip.exitCode !== 0 ||
        own.exitCode !== 0 ||
        own.stdout.trim() !== "0"
      ) {
        ownCommits = `branch "${doomed}" has commits that are in no other branch`;
      }
      doomedOid = tip.stdout.trim();
    }
    const unheld = await this._gitRunner.run(
      unheldCommitsArgv(entry.head),
      target.checkoutRoot,
      { read: true, signal: options.signal }
    );
    if (unheld.exitCode !== 0 || unheld.stdout.trim() !== "0") {
      ownCommits ??= "the worktree HEAD has commits that are in no branch";
    }
    const porcelain = await this._gitRunner.run(
      statusPorcelainArgv(),
      canonical,
      { read: true, signal: options.signal }
    );
    if (porcelain.exitCode !== 0) {
      return {
        ok: false,
        error: {
          code: "internal",
          message: porcelain.stderr.trim() || "git status failed",
        },
      };
    }
    const losses: GitRemovalLoss[] = [];
    const reasons: string[] = [];
    if (porcelain.stdout.split("\n").some((line) => line !== "")) {
      losses.push("uncommitted-files");
      reasons.push("the worktree has uncommitted changes");
    }
    if (ownCommits !== undefined) {
      losses.push("own-commits");
      reasons.push(ownCommits);
    }
    if (losses.some((loss) => !opts.acceptLosses?.includes(loss))) {
      return {
        ok: false,
        error: {
          code: "worktree-dirty",
          message: reasons.join("; "),
          losses,
        },
      };
    }
    if (
      losses.length === 0 &&
      (await operationInProgress(this._gitRunner, canonical, options.signal))
    ) {
      return {
        ok: false,
        error: {
          code: "operation-in-progress",
          message: "a git operation is in progress in the worktree",
        },
      };
    }
    const removed = await this._gitRunner.run(
      // Without `--force` git looks again itself and refuses changes made since the status above.
      worktreeRemoveArgv(canonical, losses.includes("uncommitted-files")),
      target.checkoutRoot,
      { read: false, signal: options.signal }
    );
    if (removed.exitCode !== 0) {
      return {
        ok: false,
        error: {
          code: "internal",
          message: removed.stderr.trim() || "git worktree remove failed",
        },
      };
    }
    let warning: string | undefined;
    let keptBranch: string | undefined;
    if (doomed !== undefined) {
      const deleted = await this._gitRunner.run(
        losses.includes("own-commits")
          ? branchDeleteForceArgv(doomed)
          : branchDeleteAtArgv(doomed, doomedOid),
        target.checkoutRoot,
        { read: false, signal: options.signal }
      );
      if (deleted.exitCode !== 0) {
        keptBranch = doomed;
        warning = `the worktree was removed, but branch "${doomed}" was kept: git refused to delete it`;
      }
    }
    log.info("Removed managed worktree");
    return {
      ok: true,
      ...(warning === undefined ? {} : { warning }),
      ...(keptBranch === undefined ? {} : { keptBranch }),
    };
  }

  private async guardBlock(
    commandDir: string,
    branch: string | undefined,
    signal?: AbortSignal
  ): Promise<GitOperationError | null> {
    const conflicts = await this._gitRunner.run(unmergedArgv(), commandDir, {
      read: true,
      signal,
    });
    const conflictCount = conflicts.stdout
      .split("\n")
      .filter((line) => line !== "").length;
    if (conflictCount > 0) {
      return {
        code: "conflicts-present",
        message: `repository has ${conflictCount} unresolved conflict(s)`,
      };
    }
    if (await operationInProgress(this._gitRunner, commandDir, signal)) {
      return {
        code: "operation-in-progress",
        message: "a git operation is in progress",
      };
    }
    if (branch !== undefined) {
      const listed = await listedWorktrees(this._gitRunner, commandDir, signal);
      if (listed.some((entry) => entry.branch === branch)) {
        return {
          code: "branch-in-other-worktree",
          message: `branch "${branch}" is checked out in another worktree`,
        };
      }
    }
    return null;
  }

  /**
   * @description Follow the selected workspace's git state changes
   * @summary One poll loop per workspace is shared by every reader; the first
   * reader starts it and the last one stops it.
   * @param {string} workspaceId - registered workspace id.
   * @param {function} listener - invoked with each change frame.
   * @return {function(): void} disposer closing the reader.
   * @method
   */
  watchEvents(
    workspaceId: string,
    listener: (payload: { path: string; status: GitStatusResult | null }) => void
  ): () => void {
    let poll = this.events.get(workspaceId);
    if (poll === undefined) {
      const intervalMs = pollIntervalMs();
      poll = {
        subscribers: new Set(),
        guard: new PollGuard({
          intervalMs,
          deadlineMs: Number.MAX_SAFE_INTEGER,
          maxBackoffMs: intervalMs,
          onRun: () => this.pollWorkspace(workspaceId),
        }),
      };
      this.events.set(workspaceId, poll);
      poll.guard.start();
    }
    poll.subscribers.add(listener);
    const entry = poll;
    return () => {
      entry.subscribers.delete(listener);
      if (entry.subscribers.size === 0) {
        entry.guard.stop();
        if (this.events.get(workspaceId) === entry) {
          this.events.delete(workspaceId);
        }
      }
    };
  }

  private async pollWorkspace(workspaceId: string): Promise<void> {
    const poll = this.events.get(workspaceId);
    if (poll === undefined) return;
    const workspaceRoot = await resolveWorkspaceRoot(workspaceId);
    const roots = await repoRoots(this._gitRunner, workspaceRoot);
    let status: GitStatusResult | null = null;
    let key = "no-repo";
    if (roots.length > 0) {
      const repositoryRoot = roots[0]!;
      const repository = Service.get<GitRepositoryService>(
        "harness-git-repository"
      );
      status = await repository.status(workspaceId, {});
      const headResult = await this._gitRunner.run(
        headShortArgv(),
        repositoryRoot,
        { read: true }
      );
      const head = headResult.exitCode === 0 ? headResult.stdout.trim() : "";
      const listed = await listedWorktrees(this._gitRunner, repositoryRoot);
      const digest = listed
        .map((item) => `${item.path}:${item.branch}:${item.head}`)
        .join(",");
      key = `${status.root ?? ""}|${status.branch ?? ""}|${head}|wt:${digest}`;
    }
    if (poll.lastKey !== undefined && key === poll.lastKey) return;
    poll.lastKey = key;
    const payload = { path: workspaceRoot, status };
    for (const subscriber of [...poll.subscribers]) {
      try {
        subscriber(payload);
      } catch {
        // A closed stream is removed by its own disposer.
      }
    }
  }
}
