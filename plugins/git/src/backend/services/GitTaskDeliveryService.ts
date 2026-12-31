import "reflect-metadata";
import { existsSync } from "node:fs";
import {
  appendFile,
  copyFile,
  lstat,
  mkdir,
  mkdtemp,
  readFile,
  rm,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { Service, service, type MaybeContextualArg } from "@decaf-ts/core";
import {
  relativePathProblem,
  GIT_PUSH_TIMEOUT_MS,
  type GitRemovalLoss,
  type GitWorktreeAddResult,
  type PullRequestProblem,
  type PullRequestState,
  type TaskChange,
  type TaskDelivery,
  type TaskMergeResult,
  type TaskPullRequest,
  type TaskSummary,
  type TaskWorktree,
} from "../../shared/contracts.js";
import { validateBranchName } from "../../shared/branch-name.js";
import { GitNotFoundError, GitUpstreamError } from "../../shared/errors.js";
import { ManagedGitRunner, type GitEnvironmentBuilders, type GitRunner } from "../git-runner.js";
import {
  branchesContainingArgv,
  commitArgv,
  currentBranchArgv,
  fastForwardArgv,
  fetchArgv,
  gitCommonDirArgv,
  gitPathArgv,
  ignoredFromFileArgv,
  ignoredStandardArgv,
  isAncestorArgv,
  mergeAbortArgv,
  mergeBaseArgv,
  mergeFfOnlyArgv,
  mergeNoFfArgv,
  numstatRangeArgv,
  parseNumstat,
  parsePorcelainZ,
  pushRemoteArgv,
  rangeCountOfArgv,
  rangeDiffNamesZArgv,
  readTreeArgv,
  reflogArgv,
  remotePushUrlsArgv,
  remotesArgv,
  revParseArgv,
  revParseHeadArgv,
  stageArgv,
  stagedQuietArgv,
  statusPorcelainZArgv,
  switchArgv,
  treeDiffArgv,
  treeDiffNamesZArgv,
  treeDiffStatArgv,
  unmergedFilesZArgv,
  verifyCommitArgv,
  writeTreeArgv,
} from "../git-parsers.js";
import { parseRemoteAddress } from "../pull-request.js";
import {
  listedWorktrees,
  operationInProgress,
  pathIdentity,
  resolveTarget,
} from "../workspace-gate.js";
import type { GitBranchService } from "./GitBranchService.js";
import type { GitPullRequestService } from "./GitPullRequestService.js";

/** Exclude line that keeps the conversations of a folder out of its commits. */
const SESSIONS_EXCLUDE = "/.harness/sessions/";

/** Largest `.worktreeinclude` file read from the root of the repository. */
const INCLUDE_MAX_BYTES = 65536;

/** Largest file copied from `.worktreeinclude`. */
const COPY_MAX_BYTES = 10 * 1024 * 1024;

/** Most files copied from `.worktreeinclude`. */
const COPY_MAX_FILES = 500;

/** Output limit of one patch of `changes`: 64 KiB plus one byte to tell a cut. */
const PATCH_MAX_BYTES = 65536;

/** `bytes` of a patch that passed the limit. */
const PATCH_CUT_BYTES = 65537;

/** Most files one summary lists. */
const SUMMARY_MAX_FILES = 100;

/** Most reflog entries read for work left behind. */
const REFLOG_MAX = 200;

/** What a remote name may look like before it is passed as an argument. */
const SAFE_REMOTE = /^[A-Za-z0-9._][A-Za-z0-9._/-]*$/;

/** The subset of the workspace registry the delivery uses. */
interface WorkspaceRegistryLike {
  create(request: {
    path: string;
    title?: string;
    taskId?: string;
  }): Promise<{ workspace: { workspaceId: string } }>;
  resolveByPath(
    path: string
  ): Promise<{ workspaceId: string; path: string; taskId?: string } | undefined>;
  delete(workspaceId: string): Promise<boolean>;
}

/** A logger that never carries a file name or a content. */
interface DeliveryLog {
  warn(message: string, meta?: Record<string, unknown>): void;
}

function pathsMeet(left: string, right: string): boolean {
  return (
    left === right ||
    left.startsWith(`${right}/`) ||
    right.startsWith(`${left}/`)
  );
}

function nullList(output: string): string[] {
  return output.split("\0").filter((entry) => entry !== "");
}

function isMissing(error: unknown): boolean {
  return (error as NodeJS.ErrnoException | undefined)?.code === "ENOENT";
}

/**
 * @description Whether `relative` goes through a link below `root` and, when
 * `exists` is true, whether its target is a regular file that is not a link
 * @param {string} root - folder the path is confined to.
 * @param {string} relative - `/`-separated relative path without `.` or `..`.
 * @param {boolean} mustBeFile - check the final entry as a regular file.
 * @return {Promise<"ok" | "link" | "missing" | "not-file">} the verdict.
 * @function pathKind
 */
async function pathKind(
  root: string,
  relative: string,
  mustBeFile: boolean
): Promise<"ok" | "link" | "missing" | "not-file"> {
  const parts = relative.split("/").filter((part) => part !== "");
  let current = root;
  for (let index = 0; index < parts.length; index += 1) {
    current = join(current, parts[index]!);
    let info;
    try {
      info = await lstat(current);
    } catch (error: unknown) {
      if (isMissing(error)) return "missing";
      return "link";
    }
    if (info.isSymbolicLink()) return "link";
    const last = index === parts.length - 1;
    if (last && mustBeFile && !info.isFile()) return "not-file";
    if (!last && !info.isDirectory()) return "not-file";
  }
  return "ok";
}

/**
 * @description Git side of the task folder seam
 * @summary Registered as `harness-git-task-delivery`. Makes the folder and the
 * branch of a code task with `GitBranchService.addWorktree`, copies the ignored
 * files `.worktreeinclude` names, snapshots and diffs a folder without touching
 * the index of the person, commits what an agent left (bringing work committed
 * on another branch to the branch of the task), merges into the branch of the
 * task above and removes the folder when nothing would be lost. `open`,
 * `commitAll`, `merge` and `close` run one at a time for each repository.
 * @class GitTaskDeliveryService
 * @extends Service
 */
@service("harness-git-task-delivery")
export class GitTaskDeliveryService extends Service implements TaskDelivery {
  private _gitRunner: GitRunner;
  private environment?: GitEnvironmentBuilders;
  private readonly queues = new Map<string, Promise<void>>();
  private readonly excludes = new Map<string, Promise<void>>();

  constructor(runner?: GitRunner) {
    super();
    this._gitRunner = runner ?? new ManagedGitRunner();
  }

  /**
   * @description Set the command environment builders for new runners
   * @param {GitEnvironmentBuilders | undefined} environment - the host builders.
   * @return {void}
   * @method
   */
  configureEnvironment(environment?: GitEnvironmentBuilders): void {
    this.environment = environment;
  }

  /**
   * @description Install a fresh runner (used when the plugin is enabled again)
   * @return {void}
   * @method
   */
  renewRunner(): void {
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

  /** Stop every git command in flight. */
  dispose(): void {
    this._gitRunner.dispose();
  }

  private registry(): WorkspaceRegistryLike {
    return Service.get("harness-workspace-registry") as unknown as WorkspaceRegistryLike;
  }

  private branches(): GitBranchService {
    return Service.get<GitBranchService>("harness-git-branch");
  }

  private pullRequests(): GitPullRequestService {
    return Service.get<GitPullRequestService>("harness-git-pull-request");
  }

  private async currentBranch(cwd: string): Promise<string | undefined> {
    const result = await this._gitRunner.run(currentBranchArgv(), cwd, {
      read: true,
    });
    if (result.exitCode !== 0) return undefined;
    const branch = result.stdout.trim();
    return branch === "" ? undefined : branch;
  }

  private async revParse(cwd: string, rev: string): Promise<string> {
    const result = await this._gitRunner.run(revParseArgv(rev), cwd, {
      read: true,
    });
    const value = result.stdout.trim();
    if (result.exitCode !== 0 || value === "") {
      throw new GitUpstreamError(`git rev-parse ${rev} failed`);
    }
    return value;
  }

  private async gitPath(cwd: string, name: string): Promise<string | undefined> {
    const result = await this._gitRunner.run(gitPathArgv(name), cwd, {
      read: true,
    });
    const value = result.stdout.trim();
    return result.exitCode === 0 && value !== "" ? value : undefined;
  }

  /**
   * Add `/.harness/sessions/` to the exclude file of the repository once.
   * @param {string} cwd - a folder inside the repository.
   * @return {Promise<void>} resolves once the line is there.
   * @private
   */
  private ensureExclude(cwd: string): Promise<void> {
    const identity = pathIdentity(cwd);
    const pending = this.excludes.get(identity);
    if (pending !== undefined) return pending;
    const work = (async (): Promise<void> => {
      const relative = await this.gitPath(cwd, "info/exclude");
      if (relative === undefined) return;
      const file = resolve(cwd, relative);
      let content = "";
      try {
        content = await readFile(file, "utf8");
      } catch (error: unknown) {
        if (!isMissing(error)) throw error;
      }
      if (content.split(/\r?\n/).includes(SESSIONS_EXCLUDE)) return;
      await mkdir(dirname(file), { recursive: true });
      await appendFile(
        file,
        (content !== "" && !content.endsWith("\n") ? "\n" : "") +
          SESSIONS_EXCLUDE +
          "\n",
        "utf8"
      );
    })();
    this.excludes.set(identity, work);
    return work.finally(() => {
      if (this.excludes.get(identity) === work) this.excludes.delete(identity);
    });
  }

  /** Common git folder of the repository of `cwd`, or the path itself when git does not answer. */
  private async repoKey(cwd: string): Promise<string> {
    if (!existsSync(cwd)) return pathIdentity(cwd);
    try {
      const result = await this._gitRunner.run(gitCommonDirArgv(), cwd, {
        read: true,
      });
      const value = result.stdout.trim();
      if (result.exitCode === 0 && value !== "") {
        return pathIdentity(resolve(cwd, value));
      }
    } catch {
      // A folder git cannot read falls back to its own path.
    }
    return pathIdentity(cwd);
  }

  private async serial<T>(cwd: string, work: () => Promise<T>): Promise<T> {
    const key = await this.repoKey(cwd);
    const previous = this.queues.get(key) ?? Promise.resolve();
    const result = previous.then(work, work);
    const tail = result.then(
      () => undefined,
      () => undefined
    );
    this.queues.set(key, tail);
    void tail.then(() => {
      if (this.queues.get(key) === tail) this.queues.delete(key);
    });
    return result;
  }

  /**
   * @description Whether the folder of a task is still there and is a worktree
   * @param {TaskWorktree} worktree - folder and branch of the task.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @return {Promise<boolean>} true when the folder exists and git lists it as a worktree.
   * @category Git
   */
  async present(worktree: TaskWorktree, ...args: MaybeContextualArg<any>): Promise<boolean> {
    await this.logCtx(args, "present", true);
    if (!existsSync(worktree.path)) return false;
    try {
      const listed = await listedWorktrees(this._gitRunner, worktree.path);
      const identity = pathIdentity(worktree.path);
      return listed.some((entry) => pathIdentity(entry.path) === identity);
    } catch {
      return false;
    }
  }

  /**
   * @description Commit the branch of the task is at
   * @param {TaskWorktree} worktree - folder and branch of the task.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @return {Promise<string>} the commit id.
   * @category Git
   */
  async head(worktree: TaskWorktree, ...args: MaybeContextualArg<any>): Promise<string> {
    await this.logCtx(args, "head", true);
    return this.revParse(worktree.path, worktree.branch);
  }

  /**
   * @description Commits and files between `since` and the branch of the task
   * @param {TaskWorktree} worktree - folder and branch of the task.
   * @param {string} since - commit or tree the count starts from.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @return {Promise<TaskSummary>} commits and at most 100 files with their line counts.
   * @category Git
   */
  async summary(
    worktree: TaskWorktree,
    since: string,
    ...args: MaybeContextualArg<any>
  ): Promise<TaskSummary> {
    await this.logCtx(args, "summary", true);
    const count = await this._gitRunner.run(
      rangeCountOfArgv(since, worktree.branch),
      worktree.path,
      { read: true }
    );
    const commits =
      count.exitCode === 0 ? Number.parseInt(count.stdout.trim(), 10) || 0 : 0;
    const numstat = await this._gitRunner.run(
      numstatRangeArgv(since, worktree.branch),
      worktree.path,
      { read: true }
    );
    if (numstat.exitCode !== 0) return { commits, files: [] };
    const parsed = parseNumstat(numstat.stdout);
    const all = [...parsed.entries()]
      .map(([path, counts]) =>
        "binary" in counts
          ? { path }
          : { path, added: counts.additions, removed: counts.deletions }
      )
      .sort((left, right) =>
        left.path < right.path ? -1 : left.path > right.path ? 1 : 0
      );
    const files = all.slice(0, SUMMARY_MAX_FILES);
    return {
      commits,
      files,
      ...(all.length > SUMMARY_MAX_FILES ? { filesTruncated: true as const } : {}),
    };
  }

  /**
   * @description Whether a folder of its own can be made for this workspace
   * @param {string} workspaceId - registered workspace id.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @return {Promise<{ ok: boolean; branch?: string }>} false without a repository, commit or checked-out branch.
   * @category Git
   */
  async available(
    workspaceId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<{ ok: boolean; branch?: string }> {
    await this.logCtx(args, "available", true);
    try {
      const target = await resolveTarget(this._gitRunner, workspaceId);
      if (target === null) return { ok: false };
      const head = await this._gitRunner.run(revParseHeadArgv(), target.checkoutRoot, {
        read: true,
      });
      if (head.exitCode !== 0) return { ok: false };
      const branch = await this.currentBranch(target.checkoutRoot);
      if (!branch) return { ok: false };
      return { ok: true, branch };
    } catch {
      return { ok: false };
    }
  }

  /**
   * @description Makes, or finds again, the folder of a task
   * @summary Calls `GitBranchService.addWorktree` with `task-<8 characters>`;
   * when that name is taken by a folder of another task (or no record names
   * this task), tries the whole id and then `-2` to `-9`. A new folder is
   * registered with its whole `taskId`, the ignored files `.worktreeinclude`
   * names are copied into it, and the commit it starts at is returned.
   * @param {{ taskId: string; workspaceId: string; from?: string }} request - the task, the workspace of the repository and the branch to fork.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @return {Promise<TaskWorktree>} the folder, branch, base and starting commit.
   * @throws {GitNotFoundError} when the workspace is not a git repository.
   * @throws {GitUpstreamError} when no folder can be made.
   * @category Git
   */
  async open(
    request: { taskId: string; workspaceId: string; from?: string },
    ...args: MaybeContextualArg<any>
  ): Promise<TaskWorktree> {
    const { log } = (await this.logCtx(args, "open", true)).for(this.open);
    const target = await resolveTarget(this._gitRunner, request.workspaceId);
    if (target === null) {
      throw new GitNotFoundError("The workspace is not a git repository");
    }
    return this.serial(target.checkoutRoot, async () => {
      await this.ensureExclude(target.checkoutRoot);
      const branches = this.branches();
      const registry = this.registry();
      const short = `task-${request.taskId.slice(0, 8)}`;
      const names = [short, `task-${request.taskId}`];
      for (let suffix = 2; suffix <= 9; suffix += 1) {
        names.push(`task-${request.taskId}-${suffix}`);
      }
      const base =
        request.from ?? (await this.currentBranch(target.checkoutRoot)) ?? "HEAD";
      for (const name of names) {
        const added: GitWorktreeAddResult = await branches.addWorktree(
          request.workspaceId,
          name,
          request.from,
          {},
          ...args
        );
        if (added.ok) {
          const created = await registry.create({
            path: added.path,
            title: `wt: ${added.name}`,
            taskId: request.taskId,
          });
          const listed = await listedWorktrees(
            this._gitRunner,
            target.checkoutRoot
          );
          const primary = listed[0]?.path ?? target.repositoryRoot;
          await this.copyWorktreeInclude(primary, added.path, log);
          const baseCommit = await this.revParse(added.path, "HEAD");
          return {
            path: added.path,
            branch: added.branch,
            base,
            baseCommit,
            workspaceId: created.workspace.workspaceId,
          };
        }
        if (added.error.code !== "worktree-already-exists") {
          throw new GitUpstreamError(added.error.message);
        }
        const candidate = await branches.worktreeTarget(
          request.workspaceId,
          name,
          {},
          ...args
        );
        if (!candidate) continue;
        const listed = await listedWorktrees(
          this._gitRunner,
          target.checkoutRoot
        );
        const entry = listed.find(
          (item) => pathIdentity(item.path) === pathIdentity(candidate.path)
        );
        if (!entry) continue;
        const record = await registry
          .resolveByPath(entry.path)
          .catch(() => undefined);
        if (record?.taskId !== request.taskId) continue;
        const baseCommit = await this.revParse(entry.path, "HEAD");
        return {
          path: entry.path,
          branch: entry.branch === "HEAD" ? candidate.branch : entry.branch,
          base,
          baseCommit,
          workspaceId: record.workspaceId,
        };
      }
      throw new GitUpstreamError(
        `No folder could be made for task "${request.taskId}"`
      );
    });
  }

  /**
   * Copy the ignored files `.worktreeinclude` names into a new folder
   * @summary Never follows a link, never leaves the folder, never replaces a
   * file, copies at most 500 files of up to 10 MiB and never stops `open`. A
   * refusal leaves one warning with the count only.
   * @private
   */
  private async copyWorktreeInclude(
    repoRoot: string,
    destination: string,
    log: DeliveryLog
  ): Promise<void> {
    try {
      const include = join(repoRoot, ".worktreeinclude");
      let info;
      try {
        info = await lstat(include);
      } catch (error: unknown) {
        if (isMissing(error)) return;
        throw error;
      }
      if (!info.isFile() || info.isSymbolicLink()) return;
      if (info.size > INCLUDE_MAX_BYTES) return;
      const fromFile = await this._gitRunner.run(
        ignoredFromFileArgv(".worktreeinclude"),
        repoRoot,
        { read: true }
      );
      const standard = await this._gitRunner.run(ignoredStandardArgv(), repoRoot, {
        read: true,
      });
      if (fromFile.exitCode !== 0 || standard.exitCode !== 0) return;
      const allowed = new Set(nullList(standard.stdout));
      const entries = [...new Set(nullList(fromFile.stdout))]
        .filter((entry) => allowed.has(entry))
        .sort();
      let skipped = 0;
      let copied = 0;
      for (const entry of entries) {
        if (
          copied >= COPY_MAX_FILES ||
          relativePathProblem(entry) !== null ||
          entry.includes("\\")
        ) {
          skipped += 1;
          continue;
        }
        const originPath = join(repoRoot, entry);
        const originKind = await pathKind(repoRoot, entry, true);
        if (originKind !== "ok") {
          skipped += 1;
          continue;
        }
        const origin = await lstat(originPath).catch(() => undefined);
        if (!origin || !origin.isFile() || origin.isSymbolicLink()) {
          skipped += 1;
          continue;
        }
        if (origin.size > COPY_MAX_BYTES) {
          skipped += 1;
          continue;
        }
        const destKind = await pathKind(destination, entry, false);
        if (destKind === "link" || destKind === "not-file") {
          skipped += 1;
          continue;
        }
        const destPath = join(destination, entry);
        let exists = true;
        try {
          await lstat(destPath);
        } catch (error: unknown) {
          if (isMissing(error)) exists = false;
          else {
            skipped += 1;
            continue;
          }
        }
        if (exists) {
          skipped += 1;
          continue;
        }
        try {
          await mkdir(dirname(destPath), { recursive: true });
          await copyFile(originPath, destPath);
          copied += 1;
        } catch {
          skipped += 1;
        }
      }
      if (skipped > 0) {
        log.warn("Some files named by .worktreeinclude were not copied", {
          count: skipped,
        });
      }
    } catch {
      log.warn("The files named by .worktreeinclude were not copied");
    }
  }

  /**
   * @description The commit the branch of a task shares with its base now
   * @param {TaskWorktree} worktree - folder and branch of the task.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @return {Promise<string>} the merge base of the branch with `base`.
   * @category Git
   */
  async start(worktree: TaskWorktree, ...args: MaybeContextualArg<any>): Promise<string> {
    await this.logCtx(args, "start", true);
    const result = await this._gitRunner.run(
      mergeBaseArgv(worktree.base, "HEAD"),
      worktree.path,
      { read: true }
    );
    const value = result.stdout.trim();
    if (result.exitCode !== 0 || value === "") {
      throw new GitUpstreamError(
        `git merge-base ${worktree.base} HEAD failed`
      );
    }
    return value;
  }

  /**
   * @description Commits what is left in the folder of a task
   * @summary Brings commits made on another branch (or with no branch) to the
   * branch of the task when they come after it, refuses when they do not, and
   * finds work left behind in the reflog. Conflict marks left in a file are not
   * committed.
   * @param {TaskWorktree} worktree - folder and branch of the task.
   * @param {string} message - commit message.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @return {Promise<{ committed: boolean; movedFrom?: string; problem?: string }>} what happened.
   * @category Git
   */
  async commitAll(
    worktree: TaskWorktree,
    message: string,
    ...args: MaybeContextualArg<any>
  ): Promise<{ committed: boolean; movedFrom?: string; problem?: string }> {
    const { log } = (await this.logCtx(args, "commitAll", true)).for(
      this.commitAll
    );
    return this.serial(worktree.path, async () => {
      const cwd = worktree.path;
      const headBranch = await this.currentBranch(cwd);
      if (!headBranch) {
        const head = await this.revParse(cwd, "HEAD");
        const ancestor = await this._gitRunner.run(
          isAncestorArgv(worktree.branch, "HEAD"),
          cwd,
          { read: true }
        );
        if (ancestor.exitCode !== 0) {
          return {
            committed: false,
            problem: this.divergedProblem(head.slice(0, 8), worktree.branch),
          };
        }
        const step = await this.commitHere(worktree, message);
        if (step.problem !== undefined) {
          return { committed: false, problem: step.problem };
        }
        const note = await this.revParse(cwd, "HEAD");
        const switched = await this.switchAndFastForward(cwd, worktree.branch, note);
        if (switched !== undefined) return { committed: false, problem: switched };
        log.info("Brought work from a commit with no branch to the task branch");
        return { committed: step.committed, movedFrom: note };
      }
      if (headBranch !== worktree.branch) {
        const ancestor = await this._gitRunner.run(
          isAncestorArgv(worktree.branch, "HEAD"),
          cwd,
          { read: true }
        );
        if (ancestor.exitCode !== 0) {
          return {
            committed: false,
            problem: this.divergedProblem(headBranch, worktree.branch),
          };
        }
        const step = await this.commitHere(worktree, message);
        if (step.problem !== undefined) {
          return { committed: false, problem: step.problem };
        }
        const note = await this.revParse(cwd, "HEAD");
        const switched = await this.switchAndFastForward(cwd, worktree.branch, note);
        if (switched !== undefined) return { committed: false, problem: switched };
        log.info("Brought work from another branch to the task branch");
        return { committed: step.committed, movedFrom: headBranch };
      }
      const step = await this.commitHere(worktree, message);
      if (step.problem !== undefined) {
        return { committed: false, problem: step.problem };
      }
      if (step.committed) return { committed: true };
      return this.leftBehind(worktree);
    });
  }

  private divergedProblem(branch: string, taskBranch: string): string {
    return `The work is on the branch ${branch}, which does not come after ${taskBranch}, the branch of this task. Go to ${taskBranch}, bring your commits to it, and report again.`;
  }

  private async switchAndFastForward(
    cwd: string,
    branch: string,
    commit: string
  ): Promise<string | undefined> {
    const switched = await this._gitRunner.run(switchArgv(branch), cwd, {
      read: false,
    });
    if (switched.exitCode !== 0) {
      return switched.stderr.trim() || `Could not switch to ${branch}.`;
    }
    const merged = await this._gitRunner.run(mergeFfOnlyArgv(commit), cwd, {
      read: false,
    });
    if (merged.exitCode !== 0) {
      return merged.stderr.trim() || "The fast-forward merge failed.";
    }
    return undefined;
  }

  /** Steps 2 and 3 of `commitAll`: conflict marks, `git add -A`, `git commit -F -`. */
  private async commitHere(
    worktree: TaskWorktree,
    message: string
  ): Promise<{ committed: boolean; problem?: string }> {
    const cwd = worktree.path;
    const mergeHead = await this.gitPath(cwd, "MERGE_HEAD");
    if (mergeHead !== undefined && existsSync(resolve(cwd, mergeHead))) {
      const unmerged = await this._gitRunner.run(unmergedFilesZArgv(), cwd, {
        read: true,
      });
      const files =
        unmerged.exitCode === 0 ? nullList(unmerged.stdout) : [];
      const marked: string[] = [];
      for (const file of files) {
        const content = await readFile(resolve(cwd, file), "utf8").catch(
          () => undefined
        );
        if (content === undefined) continue;
        if (
          content
            .split(/\r?\n/)
            .some(
              (line) =>
                line.startsWith("<<<<<<< ") || line.startsWith(">>>>>>> ")
            )
        ) {
          marked.push(file);
        }
      }
      if (marked.length > 0) {
        return {
          committed: false,
          problem: `Conflict marks are left in: ${marked.join(", ")}.`,
        };
      }
    }
    const stagedAdd = await this._gitRunner.run(stageArgv(undefined), cwd, {
      read: false,
    });
    if (stagedAdd.exitCode !== 0) {
      return {
        committed: false,
        problem: stagedAdd.stderr.trim() || "git add failed",
      };
    }
    const staged = await this._gitRunner.run(stagedQuietArgv(), cwd, {
      read: true,
    });
    if (staged.exitCode === 0) return { committed: false };
    const commit = await this._gitRunner.run(commitArgv(), cwd, {
      read: false,
      stdin: message,
    });
    if (commit.exitCode !== 0) {
      return {
        committed: false,
        problem: commit.stderr.trim() || "git commit failed",
      };
    }
    return { committed: true };
  }

  /** Step 4 of `commitAll`: work left behind on the reflog of the folder. */
  private async leftBehind(
    worktree: TaskWorktree
  ): Promise<{ committed: boolean; movedFrom?: string; problem?: string }> {
    const cwd = worktree.path;
    const tip = await this.revParse(cwd, worktree.branch);
    const isAncestor = async (
      ancestor: string,
      descendant: string
    ): Promise<boolean> =>
      (
        await this._gitRunner.run(isAncestorArgv(ancestor, descendant), cwd, {
          read: true,
        })
      ).exitCode === 0;
    if (
      !(await isAncestor(tip, worktree.baseCommit)) &&
      !(await isAncestor(tip, worktree.base))
    ) {
      return { committed: false };
    }
    const reflog = await this._gitRunner.run(reflogArgv(), cwd, {
      read: true,
    });
    const commits = reflog.stdout
      .split("\n")
      .map((line) => line.trim())
      .filter((line) => line !== "")
      .slice(0, REFLOG_MAX);
    for (const commit of commits) {
      if (await isAncestor(commit, worktree.branch)) continue;
      if (await isAncestor(commit, worktree.base)) continue;
      const contained = await this._gitRunner.run(
        branchesContainingArgv(commit),
        cwd,
        { read: true }
      );
      const branches =
        contained.exitCode === 0
          ? contained.stdout
              .split("\n")
              .map((line) => line.trim())
              .filter(
                (line) => line !== "" && line !== worktree.branch
              )
          : [];
      for (const branch of branches) {
        if (await isAncestor(worktree.branch, branch)) {
          const merged = await this._gitRunner.run(
            mergeFfOnlyArgv(branch),
            cwd,
            { read: false }
          );
          if (merged.exitCode !== 0) {
            return {
              committed: false,
              problem: merged.stderr.trim() || "The fast-forward merge failed.",
            };
          }
          return { committed: false, movedFrom: branch };
        }
        return {
          committed: false,
          problem: this.divergedProblem(branch, worktree.branch),
        };
      }
      return {
        committed: false,
        problem: `Your commit ${commit.slice(0, 8)} is in no branch. Bring it to ${worktree.branch}, the branch of this task, and report again.`,
      };
    }
    return { committed: false };
  }

  /**
   * @description What the content of a folder is now, as one tree id
   * @summary Uses a temporary index through `GIT_INDEX_FILE`; the index of the
   * person is never touched and the temporary folder is removed.
   * @param {string} path - the folder.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @return {Promise<string>} the tree id.
   * @category Git
   */
  async snapshot(path: string, ...args: MaybeContextualArg<any>): Promise<string> {
    await this.logCtx(args, "snapshot", true);
    await this.ensureExclude(path);
    const dir = await mkdtemp(join(tmpdir(), "harness-task-index-"));
    try {
      const options = {
        read: true,
        env: { GIT_INDEX_FILE: join(dir, "index") },
      };
      for (const argv of [readTreeArgv(), stageArgv(undefined)]) {
        const result = await this._gitRunner.run(argv, path, options);
        if (result.exitCode !== 0) {
          throw new GitUpstreamError(
            result.stderr.trim() || `git ${argv[0]} failed`
          );
        }
      }
      const written = await this._gitRunner.run(writeTreeArgv(), path, options);
      const value = written.stdout.trim();
      if (written.exitCode !== 0 || value === "") {
        throw new GitUpstreamError(
          written.stderr.trim() || "git write-tree failed"
        );
      }
      return value;
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  }

  /**
   * @description What changed in the folder since an id or a commit
   * @summary A patch past 64 KiB comes back as no patch and `bytes` 65,537; the
   * limit is given to the runner, so a larger patch is never held whole.
   * @param {string} path - the folder.
   * @param {string} since - tree id of `snapshot` or commit id.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @return {Promise<TaskChange>} patch, stat, files, emptiness and bytes.
   * @category Git
   */
  async changes(
    path: string,
    since: string,
    ...args: MaybeContextualArg<any>
  ): Promise<TaskChange> {
    await this.logCtx(args, "changes", true);
    const tree = await this.snapshot(path);
    const patchResult = await this._gitRunner.run(
      treeDiffArgv(since, tree),
      path,
      { read: true, maxOutputBytes: PATCH_MAX_BYTES + 1 }
    );
    let patch = patchResult.stdout;
    let bytes = Buffer.byteLength(patch);
    if (patchResult.stdoutTruncated || bytes > PATCH_MAX_BYTES) {
      patch = "";
      bytes = PATCH_CUT_BYTES;
    }
    const statResult = await this._gitRunner.run(
      treeDiffStatArgv(since, tree),
      path,
      { read: true }
    );
    const namesResult = await this._gitRunner.run(
      treeDiffNamesZArgv(since, tree),
      path,
      { read: true }
    );
    const files =
      namesResult.exitCode === 0 ? nullList(namesResult.stdout) : [];
    const stat = statResult.exitCode === 0 ? statResult.stdout : "";
    return {
      patch,
      stat,
      files,
      empty: files.length === 0 && patch === "",
      bytes,
    };
  }

  /**
   * @description Whether the branch of the task is inside its base now
   * @summary Asks `git merge-base --is-ancestor <branch> <base>` in the folder
   * of the task; a refusal or a failure of git answers `false`.
   * @param {TaskWorktree} worktree - folder, branch and base of the task.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @return {Promise<boolean>} true when the base already has the branch.
   * @category Git
   */
  async merged(
    worktree: TaskWorktree,
    ...args: MaybeContextualArg<any>
  ): Promise<boolean> {
    const { log } = (await this.logCtx(args, "merged", true)).for(this.merged);
    try {
      const result = await this._gitRunner.run(
        isAncestorArgv(worktree.branch, worktree.base),
        worktree.path,
        { read: true }
      );
      return result.exitCode === 0;
    } catch (error: unknown) {
      log?.warn(
        `merged: git could not be read in ${worktree.path}: ${
          error instanceof Error ? error.message : String(error)
        }`
      );
      return false;
    }
  }

  /**
   * @description Merges a branch into the branch checked out at `path`
   * @summary Refusals answer a value in the order: the checkout is on another
   * branch, an operation is in progress, the person has changes that a staged
   * change or the merge would touch, then the merge itself. A conflict aborts
   * the merge unless `leaveConflict` is set; any other failure aborts when a
   * merge is open and throws.
   * @param {{ path: string; into: string; branch: string; message: string; leaveConflict?: true }} request - merge target, branch to merge and message.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @return {Promise<TaskMergeResult>} the merge commit or the refusal.
   * @throws {GitUpstreamError} when the merge fails for a reason that is not a refusal.
   * @category Git
   */
  async merge(
    request: {
      path: string;
      into: string;
      branch: string;
      message: string;
      leaveConflict?: true;
    },
    ...args: MaybeContextualArg<any>
  ): Promise<TaskMergeResult> {
    await this.logCtx(args, "merge", true);
    return this.serial(request.path, () => this.mergeNow(request));
  }

  /** The body of `merge`, run inside the queue of the repository by its callers. */
  private async mergeNow(request: {
    path: string;
    into: string;
    branch: string;
    message: string;
    leaveConflict?: true;
  }): Promise<TaskMergeResult> {
      const cwd = request.path;
      const current = await this.currentBranch(cwd);
      if (!current || current !== request.into) {
        return {
          ok: false,
          reason: "wrong-branch",
          files: [],
          detail: current ?? "no branch",
        };
      }
      if (await operationInProgress(this._gitRunner, cwd)) {
        return {
          ok: false,
          reason: "busy",
          files: [],
          detail: "A git operation is in progress",
        };
      }
      const status = await this._gitRunner.run(statusPorcelainZArgv(), cwd, {
        read: true,
      });
      const entries =
        status.exitCode === 0 ? parsePorcelainZ(status.stdout) : [];
      const range = await this._gitRunner.run(
        rangeDiffNamesZArgv(request.branch),
        cwd,
        { read: true }
      );
      const mergePaths = range.exitCode === 0 ? nullList(range.stdout) : [];
      const dirty: string[] = [];
      for (const entry of entries) {
        const staged = entry.xy[0] !== "?" && entry.xy[0] !== " ";
        const meets = mergePaths.some((path) => pathsMeet(entry.path, path));
        if (staged || meets) dirty.push(entry.path);
      }
      if (dirty.length > 0) {
        return {
          ok: false,
          reason: "dirty",
          files: dirty,
          detail: "The checkout has changes in the files of the merge",
        };
      }
      const merged = await this._gitRunner.run(
        mergeNoFfArgv(request.message, request.branch),
        cwd,
        { read: false }
      );
      if (merged.exitCode === 0) {
        return { ok: true, commit: await this.revParse(cwd, "HEAD") };
      }
      const unmerged = await this._gitRunner.run(unmergedFilesZArgv(), cwd, {
        read: true,
      });
      const files = unmerged.exitCode === 0 ? nullList(unmerged.stdout) : [];
      if (files.length > 0) {
        if (!request.leaveConflict) {
          await this._gitRunner.run(mergeAbortArgv(), cwd, { read: false });
        }
        return {
          ok: false,
          reason: "conflict",
          files,
          detail: "The merge has conflicts",
        };
      }
      const mergeHead = await this.gitPath(cwd, "MERGE_HEAD");
      if (mergeHead !== undefined && existsSync(resolve(cwd, mergeHead))) {
        await this._gitRunner.run(mergeAbortArgv(), cwd, { read: false });
      }
      throw new GitUpstreamError(merged.stderr.trim() || "The merge failed");
  }

  /**
   * @description Removes the folder and the branch of a task when nothing would be lost
   * @summary `pushed` names a commit already on the site: when it is the head
   * of the folder, the commits of the folder count as accepted (the site made
   * them all, also after a squash and the deletion of the branch); files not
   * committed still stop the removal.
   * @param {TaskWorktree} worktree - folder and branch of the task.
   * @param {string} workspaceId - workspace whose repository holds the folder.
   * @param {{ keepBranch?: true; pushed?: string }} [options] - `keepBranch` keeps the branch of the task.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @return {Promise<{ removed: boolean; warning?: string }>} whether it was removed and why it was kept.
   * @category Git
   */
  async close(
    worktree: TaskWorktree,
    workspaceId: string,
    options?: { keepBranch?: true; pushed?: string },
    ...args: MaybeContextualArg<any>
  ): Promise<{ removed: boolean; warning?: string }> {
    const { log } = (await this.logCtx(args, "close", true)).for(this.close);
    return this.serial(worktree.path, async () => {
      let acceptOwnCommits = false;
      if (options?.pushed !== undefined) {
        try {
          acceptOwnCommits =
            (await this.revParse(worktree.path, "HEAD")) === options.pushed;
        } catch {
          acceptOwnCommits = false;
        }
      }
      const result = await this.branches().removeWorktree(
        workspaceId,
        worktree.path,
        {
          deleteBranch: options?.keepBranch !== true,
          ...(acceptOwnCommits
            ? { acceptLosses: ["own-commits"] as GitRemovalLoss[] }
            : {}),
        },
        {},
        ...args
      );
      if (!result.ok) {
        return { removed: false, warning: result.error.message };
      }
      try {
        await this.registry().delete(worktree.workspaceId);
      } catch (error: unknown) {
        log.warn("Could not remove the record of a closed task folder", {
          error: error instanceof Error ? error.message : String(error),
        });
      }
      return {
        removed: true,
        ...(result.warning === undefined ? {} : { warning: result.warning }),
      };
    });
  }

  /**
   * @description Opens the pull request of an approved main task
   * @summary Reads where the branch of the task stands against the host for
   * the base branch of the task and confirms the pull request with the fields
   * the view answered. A blocking code of the view or a refusal code of the
   * creation becomes the reason; a failure never throws.
   * @param {{ workspaceId: string; path: string; base: string; title: string; description: string }} request - the folder, base branch and texts.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @return {Promise<{ ok: true; url: string; number: number } | { ok: false; reason: string }>} the created pull request or the reason it was not opened.
   * @category Git
   */
  async pullRequest(
    request: {
      workspaceId: string;
      path: string;
      base: string;
      title: string;
      description: string;
    },
    ...args: MaybeContextualArg<any>
  ): Promise<
    { ok: true; url: string; number: number } | { ok: false; reason: string }
  > {
    const { log } = (await this.logCtx(args, "pullRequest", true)).for(
      this.pullRequest
    );
    try {
      const pull = this.pullRequests();
      const view = await pull.view(
        request.workspaceId,
        { worktree: request.path, base: request.base },
        ...args
      );
      if (view.blocked !== undefined) return { ok: false, reason: view.blocked };
      if (
        view.host === undefined ||
        view.remote === undefined ||
        view.repository === undefined ||
        view.baseRepository === undefined ||
        view.branch === undefined ||
        view.base === undefined ||
        view.head === undefined
      ) {
        return { ok: false, reason: "Incomplete pull request view" };
      }
      const created = await pull.create(
        request.workspaceId,
        {
          host: view.host,
          remote: view.remote,
          repository: view.repository,
          baseRepository: view.baseRepository,
          branch: view.branch,
          base: view.base,
          head: view.head,
          remoteHead: view.remoteHead ?? null,
          title: request.title,
          description: request.description,
          draft: false,
        },
        { worktree: request.path },
        ...args
      );
      if (!created.ok) return { ok: false, reason: created.code };
      return { ok: true, url: created.url, number: created.number };
    } catch (error: unknown) {
      log.warn("Could not open the pull request", {
        error: error instanceof Error ? error.message : String(error),
      });
      return {
        ok: false,
        reason: error instanceof Error ? error.message : String(error),
      };
    }
  }

  /**
   * @description Reads how a pull request stands on its site
   * @param {TaskPullRequest} ref - host, repository and number of the pull request.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @return {Promise<{ ok: true; state: PullRequestState } | { ok: false; reason: PullRequestProblem }>} the state or why it could not be read.
   * @category Git
   */
  async pullRequestState(
    ref: TaskPullRequest,
    ...args: MaybeContextualArg<any>
  ): Promise<
    | { ok: true; state: PullRequestState }
    | { ok: false; reason: PullRequestProblem }
  > {
    await this.logCtx(args, "pullRequestState", true);
    return this.pullRequests().state(ref, ...args);
  }

  /**
   * @description The last 20 lines of the steps that failed in one job
   * @param {TaskPullRequest} ref - host and repository of the pull request.
   * @param {string} job - number of the job.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @return {Promise<string | undefined>} the lines, or undefined when they cannot be read.
   * @category Git
   */
  async pullRequestLog(
    ref: TaskPullRequest,
    job: string,
    ...args: MaybeContextualArg<any>
  ): Promise<string | undefined> {
    await this.logCtx(args, "pullRequestLog", true);
    return this.pullRequests().jobLog(ref, job, ...args);
  }

  /**
   * @description Sends the head of the folder to the branch of an open pull request
   * @param {{ workspaceId: string; path: string; base: string; ref: TaskPullRequest }} request - the folder, its base branch and the pull request.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @return {Promise<{ ok: true; head: string; pushed: boolean } | { ok: false; reason: "behind" | "ended" | "refused"; detail: string }>} the head sent or why not.
   * @category Git
   */
  async updatePullRequest(
    request: { workspaceId: string; path: string; base: string; ref: TaskPullRequest },
    ...args: MaybeContextualArg<any>
  ): Promise<
    | { ok: true; head: string; pushed: boolean }
    | { ok: false; reason: "behind" | "ended" | "refused"; detail: string }
  > {
    await this.logCtx(args, "updatePullRequest", true);
    return this.pullRequests().update(
      request.workspaceId,
      request.ref,
      { worktree: request.path, base: request.base },
      ...args
    );
  }

  /** The commit a revision names here, or undefined when it does not resolve. */
  private async commitOf(cwd: string, rev: string): Promise<string | undefined> {
    const result = await this._gitRunner.run(verifyCommitArgv(rev), cwd, {
      read: true,
    });
    const value = result.stdout.trim();
    return result.exitCode === 0 && value !== "" ? value : undefined;
  }

  /** Whether `ancestor` is in the history of `descendant` in the folder. */
  private async ancestorOf(
    cwd: string,
    ancestor: string,
    descendant: string
  ): Promise<boolean> {
    const result = await this._gitRunner.run(
      isAncestorArgv(ancestor, descendant),
      cwd,
      { read: true }
    );
    return result.exitCode === 0;
  }

  /**
   * @description The remote of the folder that holds the repository of `ref` for the base branch
   * @summary The push remote of the branch first, then the others; the first
   * whose only push address reads as the host and repository of `ref`.
   * @param {string} cwd - folder of the checkout.
   * @param {string} branch - branch of the folder.
   * @param {TaskPullRequest} ref - pull request whose base repository is brought in.
   * @return {Promise<string | undefined>} the remote, or undefined when none serves.
   * @method
   */
  private async baseRemote(
    cwd: string,
    branch: string,
    ref: TaskPullRequest
  ): Promise<string | undefined> {
    const listed = await this._gitRunner.run(remotesArgv(), cwd, { read: true });
    const remotes =
      listed.exitCode === 0
        ? listed.stdout
            .split("\n")
            .map((name) => name.trim())
            .filter((name) => name !== "")
        : [];
    const push = await this._gitRunner.run(pushRemoteArgv(branch), cwd, {
      read: true,
    });
    const preferred =
      push.exitCode === 0 ? (push.stdout.split("\n")[0] ?? "").trim() : "";
    const ordered = [
      ...(preferred !== "" && remotes.includes(preferred) ? [preferred] : []),
      ...remotes.filter((name) => name !== preferred),
    ];
    for (const candidate of ordered) {
      if (!SAFE_REMOTE.test(candidate)) continue;
      const urls = await this._gitRunner.run(remotePushUrlsArgv(candidate), cwd, {
        read: true,
      });
      if (urls.exitCode !== 0) continue;
      const addresses = urls.stdout
        .split("\n")
        .map((url) => url.trim())
        .filter((url) => url !== "");
      if (addresses.length !== 1) continue;
      const parsed = parseRemoteAddress(addresses[0]!);
      if (
        parsed !== null &&
        parsed.host === ref.host.toLowerCase() &&
        parsed.repository === ref.repository
      ) {
        return candidate;
      }
    }
    return undefined;
  }

  /**
   * @description The main checkout of the repository of a linked folder
   * @summary The first checkout `listedWorktrees` lists, only when `path` is
   * itself one of the others of that list; `undefined` for the main checkout, a
   * folder inside it and a folder with no repository.
   * @param {string} path - the folder to check.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @return {Promise<string | undefined>} the main checkout, or undefined.
   * @category Git
   */
  async mainFolder(
    path: string,
    ...args: MaybeContextualArg<any>
  ): Promise<string | undefined> {
    await this.logCtx(args, "mainFolder", true);
    let listed;
    try {
      listed = await listedWorktrees(this._gitRunner, path);
    } catch {
      return undefined;
    }
    if (listed.length < 2) return undefined;
    const identity = pathIdentity(path);
    const linked = listed
      .slice(1)
      .some((entry) => pathIdentity(entry.path) === identity);
    if (!linked) return undefined;
    return listed[0]?.path;
  }

  /**
   * @description Fetches a branch of the remote and merges it into the folder
   * @summary In the queue of the repository: the folder must be on `branch`;
   * the remote is the push remote of the branch, else `origin`, for `branch`,
   * and for `base` the first remote whose only push address reads as the host
   * and repository of `ref` (the push remote first) - none is `no-remote` and
   * nothing is fetched. The fetch carries `GIT_TERMINAL_PROMPT=0`, `LC_ALL=C`
   * and the push time limit. A fetched commit already in `HEAD` changes
   * nothing; `HEAD` inside the fetched commit moves it ahead with
   * `merge --ff-only`; anything else merges with `--no-ff` (unless
   * `onlyAhead`, which fails and changes nothing). A conflict leaves the
   * folder as it was unless `leaveConflict` is set, and names the files and
   * the remote-tracking ref of the conflict. A merge that fails without a
   * conflict of git answers `failed` with a fixed sentence and changes nothing.
   * @param {{ path: string; branch: string; from: "branch" | "base"; base: string; ref: TaskPullRequest; leaveConflict?: true; onlyAhead?: true }} request - folder, branch, origin of the bring and pull request.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @return {Promise<{ ok: true; changed: boolean } | { ok: false; reason: "conflict"; files: string[]; from: string } | { ok: false; reason: "no-remote" | "failed"; detail: string }>} whether the folder changed, or why not.
   * @category Git
   */
  async bring(
    request: {
      path: string;
      branch: string;
      from: "branch" | "base";
      base: string;
      ref: TaskPullRequest;
      leaveConflict?: true;
      onlyAhead?: true;
    },
    ...args: MaybeContextualArg<any>
  ): Promise<
    | { ok: true; changed: boolean }
    | { ok: false; reason: "conflict"; files: string[]; from: string }
    | { ok: false; reason: "no-remote" | "failed"; detail: string }
  > {
    await this.logCtx(args, "bring", true);
    return this.serial(request.path, async () => {
      const cwd = request.path;
      const current = await this.currentBranch(cwd);
      if (!current || current !== request.branch) {
        return {
          ok: false as const,
          reason: "failed" as const,
          detail: "The folder is not on the branch of the pull request",
        };
      }
      const name = request.from === "base" ? request.base : request.branch;
      if (
        validateBranchName(request.branch) !== null ||
        validateBranchName(name) !== null
      ) {
        return {
          ok: false as const,
          reason: "failed" as const,
          detail: "The branch name is not valid",
        };
      }
      let remote: string | undefined;
      if (request.from === "base") {
        remote = await this.baseRemote(cwd, request.branch, request.ref);
        if (remote === undefined) {
          return {
            ok: false as const,
            reason: "no-remote" as const,
            detail: `No remote of the folder is ${request.ref.repository}`,
          };
        }
      } else {
        const push = await this._gitRunner.run(
          pushRemoteArgv(request.branch),
          cwd,
          { read: true }
        );
        const preferred =
          push.exitCode === 0 ? (push.stdout.split("\n")[0] ?? "").trim() : "";
        remote = preferred === "" ? "origin" : preferred;
        if (!SAFE_REMOTE.test(remote)) {
          return {
            ok: false as const,
            reason: "failed" as const,
            detail: "The folder has no usable remote",
          };
        }
      }
      try {
        const fetched = await this._gitRunner.run(fetchArgv(remote, name), cwd, {
          read: false,
          timeoutMs: GIT_PUSH_TIMEOUT_MS,
          env: { GIT_TERMINAL_PROMPT: "0", LC_ALL: "C" },
        });
        if (fetched.exitCode !== 0) {
          return {
            ok: false as const,
            reason: "failed" as const,
            detail: "The branch could not be read from the remote",
          };
        }
      } catch {
        return {
          ok: false as const,
          reason: "failed" as const,
          detail: "The branch could not be read from the remote",
        };
      }
      try {
        const tracking = `refs/remotes/${remote}/${name}`;
        const fetchedCommit = await this.commitOf(cwd, tracking);
        const headCommit = await this.commitOf(cwd, "HEAD");
        if (fetchedCommit === undefined || headCommit === undefined) {
          return {
            ok: false as const,
            reason: "failed" as const,
            detail: "The branch could not be read from the remote",
          };
        }
        if (await this.ancestorOf(cwd, fetchedCommit, headCommit)) {
          return { ok: true as const, changed: false };
        }
        if (await this.ancestorOf(cwd, headCommit, fetchedCommit)) {
          const moved = await this._gitRunner.run(
            fastForwardArgv(tracking),
            cwd,
            { read: false }
          );
          if (moved.exitCode !== 0) {
            return {
              ok: false as const,
              reason: "failed" as const,
              detail: "The folder could not be moved ahead",
            };
          }
          return { ok: true as const, changed: true };
        }
        if (request.onlyAhead) {
          return {
            ok: false as const,
            reason: "failed" as const,
            detail: "The folder has commits of its own",
          };
        }
        const merged = await this.mergeNow({
          path: cwd,
          into: request.branch,
          branch: tracking,
          message: `Merge ${remote}/${name} into ${request.branch}`,
          ...(request.leaveConflict ? { leaveConflict: true as const } : {}),
        });
        if (merged.ok) return { ok: true as const, changed: true };
        if (merged.reason === "conflict") {
          return {
            ok: false as const,
            reason: "conflict" as const,
            files: merged.files,
            from: tracking,
          };
        }
        return {
          ok: false as const,
          reason: "failed" as const,
          detail: merged.detail,
        };
      } catch {
        return {
          ok: false as const,
          reason: "failed" as const,
          detail: "The branch could not be merged",
        };
      }
    });
  }
}
