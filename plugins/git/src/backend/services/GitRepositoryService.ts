import "reflect-metadata";
import { constants as fsConstants } from "node:fs";
import { open, readFile, realpath } from "node:fs/promises";
import { relative } from "node:path";
import { Service, service, type MaybeContextualArg } from "@decaf-ts/core";
import {
  GIT_COMMIT_PATHS_MAX,
  GIT_COMMIT_PATHS_MAX_BYTES,
  GIT_FILE_MAX_BYTES,
  GIT_PUSH_TIMEOUT_MS,
  GIT_STATUS_LIMIT,
  GIT_WORKTREE_BRANCH_PREFIX,
  gitMarkCode,
  isGitHash,
  isGitRevision,
  relativePathProblem,
  type GitBranchChangeEntry,
  type GitBranchChanges,
  type GitBranchesView,
  type GitDiffResult,
  type GitFileResult,
  type GitGraphResult,
  type GitLineCounts,
  type GitLogEntry,
  type GitPushResult,
  type GitPushState,
  type GitShowResult,
  type GitStatusResult,
  type GitWorktreeList,
  type WorkspaceFilesGitBlame,
  type WorkspaceFilesGitLines,
  type WorkspaceFilesGitStatus,
} from "../../shared/contracts.js";
import {
  GitNotFoundError,
  GitTooLargeError,
  GitUpstreamError,
  GitValidationError,
} from "../../shared/errors.js";
import {
  ManagedGitRunner,
  completeOutputPrefix,
  dropPartialRecord,
  type GitEnvironmentBuilders,
  type GitRunResult,
  type GitRunner,
} from "../git-runner.js";
import {
  addPathsArgv,
  blameArgv,
  branchChangesNumstatArgv,
  branchChangesStatusArgv,
  branchNamesArgv,
  branchOwnCommitsArgv,
  cherryPickArgv,
  commitArgv,
  commitCountArgv,
  commitDiffArgv,
  currentBranchArgv,
  diffArgv,
  discardArgv,
  forEachRefArgv,
  graphArgv,
  headBranchArgv,
  logArgv,
  mergeBaseArgv,
  parseBlame,
  parseBranches,
  parseDiffLineKinds,
  parseGraphRows,
  parseLogLines,
  parseNameStatusZ,
  parseNumstat,
  parsePorcelain,
  parsePorcelainZ,
  pushArgv,
  pushFailureCode,
  pushRemoteArgv,
  remotesArgv,
  revertArgv,
  revListCountArgv,
  showFileAtRevArgv,
  setUpstreamArgv,
  stageArgv,
  unstageArgv,
  stagedRenamesArgv,
  statusPorcelainArgv,
  statusPorcelainZArgv,
  unheldCommitsArgv,
  upstreamArgv,
  verifyCommitArgv,
  verifyRefArgv,
} from "../git-parsers.js";
import {
  confinePath,
  listedWorktrees,
  operationInProgress,
  pathIdentity,
  repoRoots,
  assertCheckout,
  refuseGitDirectory,
  resolveTarget,
  resolveWorkspaceRoot,
  toCheckoutPath,
  toWorkspacePath,
  type GitTarget,
  type GitTargetOptions,
  resolveWorkspaceTaskId,
} from "../workspace-gate.js";
import { isManagedWorktreeOf, repoWorktreesDir } from "../worktree-home.js";
import { isValidWorktreesPath } from "../../shared/settings.js";
import type { GitSettingsService } from "./GitSettingsService.js";

/** Options of {@link GitRepositoryService.diff}: the checkout plus the base comparison. */
export interface GitDiffOptions extends GitTargetOptions {
  /** Revision to diff from to the worktree: `HEAD` or a commit hash. */
  base?: string;
  /** Old path of a rename to include in the pathspec. */
  from?: string;
  /** Pass `-w` to git diff. */
  ignoreWhitespace?: boolean;
}

/** Options of {@link GitRepositoryService.commit}: the checkout plus what to commit. */
export interface GitCommitOptions extends GitTargetOptions {
  /** Commit every change, untracked included. */
  includeUnstaged?: boolean;
  /** Commit exactly these repository-relative paths. */
  paths?: readonly string[];
}

async function assertRead(
  runner: GitRunner,
  argv: readonly string[],
  cwd: string,
  signal?: AbortSignal
): Promise<GitRunResult> {
  const result = await runner.run(argv, cwd, { read: true, signal });
  if (result.exitCode !== 0) {
    throw new GitUpstreamError(result.stderr.trim() || "git command failed");
  }
  return result;
}

function classifyMissing(stderr: string): boolean {
  return /does not exist|bad revision|unknown revision|not a valid object name|Invalid object name/i.test(
    stderr
  );
}

/**
 * @description Workspace-scoped git reads and writes
 * @summary Registered as `harness-git-repository`. Every method resolves the
 * registered workspace root, validates a requested repository or checkout
 * against the lists git gives, and runs through the {@link GitRunner} seam.
 * Reads never run repository hooks, external diff, text conversion or the
 * file-system monitor.
 * @class GitRepositoryService
 * @extends Service
 */
@service("harness-git-repository")
export class GitRepositoryService extends Service {
  private _gitRunner: GitRunner;
  private environment?: GitEnvironmentBuilders;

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

  /** The git runner used by this service. */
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
   * @description Abort every git command in flight
   * @return {void}
   * @method
   */
  dispose(): void {
    this._gitRunner.dispose();
  }

  private async requireTarget(
    workspaceId: string,
    options: GitTargetOptions = {}
  ): Promise<GitTarget> {
    const target = await resolveTarget(this.gitRunner, workspaceId, options);
    if (target === null) {
      throw new GitNotFoundError("The workspace is not a git repository");
    }
    return target;
  }

  /**
   * @description Repository root of the workspace, or null outside a repository
   * @param {string} workspaceId - registered workspace id.
   * @param {GitTargetOptions} [options] - repository/worktree selection.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @return {Promise<string | null>} the repository root, or null.
   * @method
   */
  async repositoryRoot(
    workspaceId: string,
    options: GitTargetOptions = {},
    ...args: MaybeContextualArg<any>
  ): Promise<string | null> {
    const { log } = (await this.logCtx(args, "repositoryRoot", true)).for(
      this.repositoryRoot
    );
    const target = await resolveTarget(this.gitRunner, workspaceId, options);
    log.debug("Resolved git repository", { found: target !== null });
    return target?.repositoryRoot ?? null;
  }

  /**
   * @description Working-tree status of the selected checkout
   * @param {string} workspaceId - registered workspace id.
   * @param {GitTargetOptions} [options] - repository/worktree selection.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @return {Promise<GitStatusResult>} status, entries and line counts.
   * @method
   */
  async status(
    workspaceId: string,
    options: GitTargetOptions = {},
    ...args: MaybeContextualArg<any>
  ): Promise<GitStatusResult> {
    const { log } = (await this.logCtx(args, "status", true)).for(this.status);
    const target = await resolveTarget(this.gitRunner, workspaceId, options);
    log.debug("Read git status", {
      repositories: target?.repositories.length ?? 0,
    });
    if (target === null) {
      return { isRepo: false, entries: [], repositories: [], truncated: false };
    }
    const { repositories, repositoryRoot, checkoutRoot } = target;
    const [branchResult, raw, upstreamResult] = await Promise.all([
      this.gitRunner.run(headBranchArgv(), checkoutRoot, {
        read: true,
        signal: options.signal,
      }),
      this.gitRunner.run(statusPorcelainZArgv(), checkoutRoot, {
        read: true,
        signal: options.signal,
      }),
      this.gitRunner.run(upstreamArgv(), checkoutRoot, {
        read: true,
        signal: options.signal,
      }),
    ]);
    if (raw.exitCode !== 0) {
      throw new GitUpstreamError(raw.stderr.trim() || "git status failed");
    }
    let truncated = raw.stdoutTruncated === true;
    const rawOutput = truncated
      ? dropPartialRecord(completeOutputPrefix(raw.stdout), "\0")
      : raw.stdout;
    const branchRaw = branchResult.exitCode === 0 ? branchResult.stdout.trim() : "";
    const branch = branchRaw === "HEAD" ? "" : branchRaw;
    const upstream =
      upstreamResult.exitCode === 0 ? upstreamResult.stdout.trim() : "";
    let ahead: number | undefined;
    let behind: number | undefined;
    if (upstream !== "") {
      const counts = await this.gitRunner.run(revListCountArgv(), checkoutRoot, {
        read: true,
        signal: options.signal,
      });
      if (counts.exitCode === 0) {
        const [aheadRaw, behindRaw] = counts.stdout.trim().split(/\s+/);
        const parsedAhead = Number(aheadRaw);
        const parsedBehind = Number(behindRaw);
        if (
          Number.isInteger(parsedAhead) &&
          parsedAhead >= 0 &&
          Number.isInteger(parsedBehind) &&
          parsedBehind >= 0
        ) {
          ahead = parsedAhead;
          behind = parsedBehind;
        }
      }
    }
    const parsed = parsePorcelainZ(rawOutput);
    if (parsed.length > GIT_STATUS_LIMIT) truncated = true;
    const pathspec = numstatPathsOf(rawOutput);
    const unstagedCounts = new Map();
    const stagedCounts = new Map();
    if (pathspec !== undefined && pathspec.length > 0) {
      const paths = ["--", ...pathspec];
      const [unstaged, staged] = await Promise.all([
        this.gitRunner.run(
          [
            "diff",
            "--no-ext-diff",
            "--no-textconv",
            "--numstat",
            "-z",
            ...paths,
          ],
          checkoutRoot,
          { read: true, signal: options.signal }
        ),
        this.gitRunner.run(
          [
            "diff",
            "--cached",
            "--no-ext-diff",
            "--no-textconv",
            "--numstat",
            "-z",
            ...paths,
          ],
          checkoutRoot,
          { read: true, signal: options.signal }
        ),
      ]);
      if (unstaged.exitCode === 0) {
        for (const [key, value] of parseNumstat(unstaged.stdout)) {
          unstagedCounts.set(key, value);
        }
      }
      if (staged.exitCode === 0) {
        for (const [key, value] of parseNumstat(staged.stdout)) {
          stagedCounts.set(key, value);
        }
      }
    }
    const entries = (truncated ? parsed.slice(0, GIT_STATUS_LIMIT) : parsed).map(
      (entry) => ({
        ...entry,
        ...(stagedCounts.has(entry.path)
          ? { staged: stagedCounts.get(entry.path) }
          : {}),
        ...(unstagedCounts.has(entry.path)
          ? { unstaged: unstagedCounts.get(entry.path) }
          : {}),
      })
    );
    return {
      isRepo: true,
      branch,
      ...(upstream !== "" ? { upstream } : {}),
      ...(ahead !== undefined && behind !== undefined ? { ahead, behind } : {}),
      entries,
      truncated,
      root: repositoryRoot,
      repositories,
    };
  }

  /**
   * @description Files that differ between the merge-base of HEAD and the base branch and the worktree
   * @summary Base order: `origin/HEAD`, then local `main`, then local `master`. Includes branch
   * commits, staged, unstaged and untracked files, with letter and line counts. A repository
   * without commits or without a base answers `base: null` with no entries.
   * @param {string} workspaceId - registered workspace id.
   * @param {GitTargetOptions} [options] - repository/worktree selection.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @return {Promise<GitBranchChanges>} base, entries, truncated flag and commit count.
   * @method
   */
  async branchChanges(
    workspaceId: string,
    options: GitTargetOptions = {},
    ...args: MaybeContextualArg<any>
  ): Promise<GitBranchChanges> {
    const { log } = (await this.logCtx(args, "branchChanges", true)).for(this.branchChanges);
    const target = await this.requireTarget(workspaceId, options);
    const run = (argv: readonly string[]) =>
      this.gitRunner.run(argv, target.checkoutRoot, { read: true, signal: options.signal });
    const empty = (): GitBranchChanges => ({ base: null, entries: [], truncated: false, commitCount: 0 });
    const head = await run(verifyCommitArgv("HEAD"));
    if (head.exitCode !== 0) {
      log.debug("Read branch changes without commits");
      return empty();
    }
    let base: { name: string; hash: string } | null = null;
    const candidates: Array<{ name: string; ref: string }> = [];
    const originHead = await run(verifyCommitArgv("refs/remotes/origin/HEAD"));
    if (originHead.exitCode === 0) {
      const named = await run(["symbolic-ref", "--short", "refs/remotes/origin/HEAD"]);
      const name = named.exitCode === 0 ? named.stdout.trim() : "";
      candidates.push({ name: name || "origin/HEAD", ref: originHead.stdout.trim() || "refs/remotes/origin/HEAD" });
    }
    for (const local of ["main", "master"]) {
      const verified = await run(verifyRefArgv(local));
      if (verified.exitCode === 0) candidates.push({ name: local, ref: local });
    }
    for (const candidate of candidates) {
      const resolved = await run(verifyCommitArgv(candidate.ref));
      if (resolved.exitCode === 0 && resolved.stdout.trim() !== "") {
        base = { name: candidate.name, hash: resolved.stdout.trim() };
        break;
      }
    }
    if (base === null) {
      log.debug("Read branch changes without a base");
      return empty();
    }
    const merge = await run(mergeBaseArgv("HEAD", base.hash));
    if (merge.exitCode !== 0 || merge.stdout.trim() === "") return empty();
    const mergeBase = merge.stdout.trim();
    const [countResult, statusResult, numstatResult, porcelainResult] = await Promise.all([
      run(commitCountArgv(mergeBase, "HEAD")),
      run(branchChangesStatusArgv(mergeBase)),
      run(branchChangesNumstatArgv(mergeBase)),
      run(statusPorcelainZArgv()),
    ]);
    if (statusResult.exitCode !== 0) {
      throw new GitUpstreamError(statusResult.stderr.trim() || "git diff failed");
    }
    const commitCount = countResult.exitCode === 0 ? Number(countResult.stdout.trim()) || 0 : 0;
    const counts = numstatResult.exitCode === 0 ? parseNumstat(numstatResult.stdout) : new Map<string, GitLineCounts>();
    const records = parseNameStatusZ(statusResult.stdout);
    const entries: GitBranchChangeEntry[] = records.map((record) => ({
      path: record.path,
      ...(record.from !== undefined && record.from !== "" ? { from: record.from } : {}),
      letter: record.letter,
      ...(counts.has(record.path) ? { counts: counts.get(record.path)! } : {}),
    }));
    const seen = new Set(entries.map((entry) => entry.path));
    if (porcelainResult.exitCode === 0) {
      for (const raw of parsePorcelainZ(porcelainResult.stdout)) {
        if (raw.xy !== "??" || seen.has(raw.path)) continue;
        seen.add(raw.path);
        const count = await this.untrackedCounts(target.checkoutRoot, raw.path);
        entries.push({ path: raw.path, letter: "U", ...(count !== undefined ? { counts: count } : {}) });
      }
    }
    entries.sort((left, right) => left.path.localeCompare(right.path));
    const truncated = entries.length > GIT_STATUS_LIMIT;
    log.debug("Read branch changes", { entries: entries.length, truncated });
    return {
      base,
      entries: truncated ? entries.slice(0, GIT_STATUS_LIMIT) : entries,
      truncated,
      commitCount,
    };
  }

  private async untrackedCounts(checkoutRoot: string, path: string): Promise<GitLineCounts | undefined> {
    try {
      const canonical = await confinePath(checkoutRoot, path, { mustExist: true });
      const bytes = await readFile(canonical);
      if (bytes.subarray(0, 4096).includes(0)) return { binary: true };
      const text = bytes.toString("utf8");
      if (text === "") return { additions: 0, deletions: 0 };
      const lines = text.endsWith("\n") ? text.slice(0, -1).split("\n") : text.split("\n");
      return { additions: lines.length, deletions: 0 };
    } catch {
      return undefined;
    }
  }

  /**
   * @description Git marks of the workspace files plugin
   * @param {string} workspaceId - registered workspace id.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @return {Promise<WorkspaceFilesGitStatus>} workspace-relative paths and codes.
   * @method
   */
  async marks(
    workspaceId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<WorkspaceFilesGitStatus> {
    const { log } = (await this.logCtx(args, "marks", true)).for(this.marks);
    const workspaceRoot = await resolveWorkspaceRoot(workspaceId);
    const roots = await repoRoots(this.gitRunner, workspaceRoot);
    if (roots.length === 0) {
      log.debug("No git repository for marks");
      return { repository: false, entries: [] };
    }
    const repositoryRoot = roots[0]!;
    await assertCheckout(this.gitRunner, repositoryRoot);
    const result = await this.gitRunner.run(statusPorcelainZArgv(), repositoryRoot, {
      read: true,
    });
    if (result.exitCode !== 0) {
      throw new GitUpstreamError(result.stderr.trim() || "git status failed");
    }
    const output = result.stdoutTruncated
      ? dropPartialRecord(completeOutputPrefix(result.stdout), "\0")
      : result.stdout;
    const parsed = parsePorcelainZ(output);
    let copyTargets = new Set<string>();
    if (parsed.some((entry) => entry.xy[0] === "A")) {
      const copies = await this.gitRunner.run(
        ["diff", "--cached", "--no-ext-diff", "--no-textconv", "--name-status", "-z", "-C"],
        repositoryRoot,
        { read: true }
      );
      if (copies.exitCode === 0) {
        copyTargets = parseCopyTargets(copies.stdout);
      }
    }
    const entries: Array<{ path: string; code: ReturnType<typeof gitMarkCode> }> = [];
    for (const entry of parsed) {
      const path = toWorkspacePath(workspaceRoot, repositoryRoot, entry.path);
      if (path === undefined) continue;
      const code =
        entry.xy[0] === "A" && copyTargets.has(entry.path)
          ? "copied"
          : gitMarkCode(entry.xy);
      entries.push({ path, code });
    }
    log.debug("Read git marks", { entries: entries.length });
    return { repository: true, entries };
  }

  /**
   * @description Changed line kinds of one workspace file
   * @param {string} workspaceId - registered workspace id.
   * @param {unknown} path - workspace-relative file path.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @return {Promise<WorkspaceFilesGitLines>} line kinds from the staged and unstaged diffs.
   * @method
   */
  async lines(
    workspaceId: string,
    path: unknown,
    ...args: MaybeContextualArg<any>
  ): Promise<WorkspaceFilesGitLines> {
    const { log } = (await this.logCtx(args, "lines", true)).for(this.lines);
    const problem = relativePathProblem(path);
    if (problem !== null) throw new GitValidationError(problem);
    const workspaceRoot = await resolveWorkspaceRoot(workspaceId);
    const roots = await repoRoots(this.gitRunner, workspaceRoot);
    if (roots.length === 0) return { lines: [] };
    const repositoryRoot = roots[0]!;
    await assertCheckout(this.gitRunner, repositoryRoot);
    const repoRelative = await toCheckoutPath(
      workspaceRoot,
      repositoryRoot,
      path
    );
    const [staged, unstaged] = await Promise.all([
      this.gitRunner.run(diffArgv(repoRelative, true), repositoryRoot, { read: true }),
      this.gitRunner.run(diffArgv(repoRelative, false), repositoryRoot, { read: true }),
    ]);
    if (staged.exitCode !== 0) {
      throw new GitUpstreamError(staged.stderr.trim() || "git diff failed");
    }
    if (unstaged.exitCode !== 0) {
      throw new GitUpstreamError(unstaged.stderr.trim() || "git diff failed");
    }
    const kinds = new Map<number, "added" | "changed" | "removed">();
    for (const result of [staged, unstaged]) {
      const text = result.stdoutTruncated
        ? completeOutputPrefix(result.stdout)
        : result.stdout;
      for (const [line, kind] of parseDiffLineKinds(text)) kinds.set(line, kind);
    }
    const lines = [...kinds.entries()]
      .sort((left, right) => left[0] - right[0])
      .map(([line, kind]) => ({ line, kind }));
    log.debug("Read git lines", { lines: lines.length });
    return { lines };
  }

  /**
   * @description Blame of one line of a workspace file
   * @param {string} workspaceId - registered workspace id.
   * @param {unknown} path - workspace-relative file path.
   * @param {unknown} line - 1-based line number.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @return {Promise<WorkspaceFilesGitBlame | null>} the blame row, or null.
   * @method
   */
  async blame(
    workspaceId: string,
    path: unknown,
    line: unknown,
    ...args: MaybeContextualArg<any>
  ): Promise<WorkspaceFilesGitBlame | null> {
    const { log } = (await this.logCtx(args, "blame", true)).for(this.blame);
    const problem = relativePathProblem(path);
    if (problem !== null) throw new GitValidationError(problem);
    if (typeof line !== "number" || !Number.isSafeInteger(line) || line < 1) {
      throw new GitValidationError("line must be a positive safe integer");
    }
    const workspaceRoot = await resolveWorkspaceRoot(workspaceId);
    const roots = await repoRoots(this.gitRunner, workspaceRoot);
    if (roots.length === 0) return null;
    const repositoryRoot = roots[0]!;
    await assertCheckout(this.gitRunner, repositoryRoot);
    const repoRelative = await toCheckoutPath(
      workspaceRoot,
      repositoryRoot,
      path
    );
    const result = await this.gitRunner.run(
      blameArgv(repoRelative, line as number),
      repositoryRoot,
      { read: true }
    );
    if (result.exitCode !== 0) return null;
    const text = result.stdoutTruncated
      ? completeOutputPrefix(result.stdout)
      : result.stdout;
    const row = parseBlame(text, line as number);
    log.debug("Read git blame", { found: row !== null });
    return row;
  }

  /**
   * @description Unified diff of the worktree or the index
   * @param {string} workspaceId - registered workspace id.
   * @param {unknown} path - optional workspace-relative path.
   * @param {boolean} staged - read the index side.
   * @param {GitTargetOptions} [options] - repository/worktree selection.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @return {Promise<GitDiffResult>} the patch text.
   * @method
   */
  async diff(
    workspaceId: string,
    path: unknown,
    staged: boolean,
    options: GitDiffOptions = {},
    ...args: MaybeContextualArg<any>
  ): Promise<GitDiffResult> {
    const { log } = (await this.logCtx(args, "diff", true)).for(this.diff);
    const base = options.base;
    if (base !== undefined && base !== "HEAD" && !isGitHash(base)) {
      throw new GitValidationError("base must be HEAD or a commit hash");
    }
    if (options.from !== undefined) {
      const fromProblem = relativePathProblem(options.from);
      if (fromProblem !== null) throw new GitValidationError(fromProblem);
    }
    const target = await this.requireTarget(workspaceId, options);
    let relativePath: string | undefined;
    if (path !== undefined && path !== null) {
      const problem = relativePathProblem(path);
      if (problem !== null) throw new GitValidationError(problem);
      await confinePath(target.checkoutRoot, path);
      relativePath = path as string;
    }
    let renamedFrom: string | undefined;
    if (relativePath !== undefined) {
      if (base !== undefined) {
        if (options.from !== undefined) {
          await confinePath(target.checkoutRoot, options.from);
          renamedFrom = options.from;
        }
      } else if (staged) {
        renamedFrom = await this.renameSource(target, relativePath, options.signal);
      }
    }
    const result = await assertRead(
      this.gitRunner,
      diffArgv(relativePath, staged, renamedFrom, {
        ...(base !== undefined ? { base } : {}),
        ...(options.ignoreWhitespace === true ? { ignoreWhitespace: true } : {}),
      }),
      target.checkoutRoot,
      options.signal
    );
    if (result.stdoutTruncated) {
      throw new GitTooLargeError("The diff exceeds the output limit");
    }
    log.debug("Read git diff", { staged, truncated: false });
    return { diff: result.stdout };
  }

  /**
   * @description Patch of one commit
   * @param {string} workspaceId - registered workspace id.
   * @param {unknown} hash - 7 to 64 hexadecimal digits.
   * @param {GitTargetOptions & { ignoreWhitespace?: boolean }} [options] - repository/worktree selection and whitespace flag.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @return {Promise<GitDiffResult>} the patch text.
   * @method
   */
  async commitDiff(
    workspaceId: string,
    hash: unknown,
    options: GitTargetOptions & { ignoreWhitespace?: boolean } = {},
    ...args: MaybeContextualArg<any>
  ): Promise<GitDiffResult> {
    const { log } = (await this.logCtx(args, "commitDiff", true)).for(
      this.commitDiff
    );
    if (!isGitHash(hash)) {
      throw new GitValidationError("hash must be 7 to 64 hexadecimal digits");
    }
    const target = await this.requireTarget(workspaceId, options);
    const result = await this.gitRunner.run(
      commitDiffArgv(hash, options.ignoreWhitespace === true),
      target.checkoutRoot,
      { read: true, signal: options.signal }
    );
    if (result.stdoutTruncated) {
      throw new GitTooLargeError("The diff exceeds the output limit");
    }
    if (result.exitCode !== 0) {
      if (classifyMissing(result.stderr)) {
        throw new GitNotFoundError("The commit does not exist");
      }
      throw new GitUpstreamError(result.stderr.trim() || "git show failed");
    }
    log.debug("Read git commit diff");
    return { diff: result.stdout };
  }

  /**
   * @description Content of one file at a revision
   * @param {string} workspaceId - registered workspace id.
   * @param {unknown} rev - `HEAD`, `:0`, a hash, or a hash followed by `^`.
   * @param {unknown} path - workspace-relative file path.
   * @param {GitTargetOptions} [options] - repository/worktree selection.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @return {Promise<GitShowResult>} the content, or null when absent.
   * @method
   */
  async show(
    workspaceId: string,
    rev: unknown,
    path: unknown,
    options: GitTargetOptions = {},
    ...args: MaybeContextualArg<any>
  ): Promise<GitShowResult> {
    const { log } = (await this.logCtx(args, "show", true)).for(this.show);
    if (!isGitRevision(rev)) {
      throw new GitValidationError(
        "rev must be HEAD, :0, a commit hash or a commit hash followed by ^"
      );
    }
    const problem = relativePathProblem(path);
    if (problem !== null) throw new GitValidationError(problem);
    const target = await this.requireTarget(workspaceId, options);
    await confinePath(target.checkoutRoot, path);
    const result = await this.gitRunner.run(
      showFileAtRevArgv(rev, (path as string).split("\\").join("/")),
      target.checkoutRoot,
      { read: true, signal: options.signal }
    );
    if (result.stdoutTruncated) {
      throw new GitTooLargeError("The file exceeds the output limit");
    }
    log.debug("Read git show", { found: result.exitCode === 0 });
    return { content: result.exitCode === 0 ? result.stdout : null };
  }

  /**
   * @description Read one file of the selected checkout
   * @param {string} workspaceId - registered workspace id.
   * @param {unknown} path - workspace-relative path inside the checkout.
   * @param {GitTargetOptions} [options] - repository/worktree selection.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @return {Promise<GitFileResult>} text, binary or too-large.
   * @method
   */
  async file(
    workspaceId: string,
    path: unknown,
    options: GitTargetOptions = {},
    ...args: MaybeContextualArg<any>
  ): Promise<GitFileResult> {
    const { log } = (await this.logCtx(args, "file", true)).for(this.file);
    const target = await this.requireTarget(workspaceId, options);
    if (typeof path === "string") refuseGitDirectory(path);
    const canonical = await confinePath(target.checkoutRoot, path, {
      mustExist: true,
    });
    refuseGitDirectory(
      relative(await realpath(target.checkoutRoot), canonical)
    );
    const handle = await open(
      canonical,
      fsConstants.O_RDONLY | (fsConstants.O_NOFOLLOW ?? 0)
    ).catch(() => {
      throw new GitNotFoundError("The requested file cannot be opened");
    });
    try {
      const info = await handle.stat();
      if (!info.isFile()) {
        throw new GitValidationError("The requested path is not a file");
      }
      if (info.size > GIT_FILE_MAX_BYTES) {
        log.debug("Git file too large");
        return { kind: "too-large", size: info.size };
      }
      const bytes = await handle.readFile();
      if (bytes.subarray(0, 4096).includes(0)) {
        log.debug("Git file is binary");
        return { kind: "binary", size: info.size };
      }
      log.debug("Git file read");
      return { kind: "text", content: bytes.toString("utf8"), size: info.size };
    } finally {
      await handle.close();
    }
  }

  /**
   * @description Local branch list with the current branch marked
   * @param {string} workspaceId - registered workspace id.
   * @param {GitTargetOptions} [options] - repository/worktree selection.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @return {Promise<GitBranchesView | null>} the view, or null outside a repository.
   * @method
   */
  async branches(
    workspaceId: string,
    options: GitTargetOptions = {},
    ...args: MaybeContextualArg<any>
  ): Promise<GitBranchesView | null> {
    const { log } = (await this.logCtx(args, "branches", true)).for(
      this.branches
    );
    const target = await resolveTarget(this.gitRunner, workspaceId, options);
    if (target === null) return null;
    const [branch, porcelain, refs, inProgress] = await Promise.all([
      this.gitRunner.run(headBranchArgv(), target.checkoutRoot, {
        read: true,
        signal: options.signal,
      }),
      this.gitRunner.run(statusPorcelainArgv(), target.checkoutRoot, {
        read: true,
        signal: options.signal,
      }),
      this.gitRunner.run(forEachRefArgv(), target.checkoutRoot, {
        read: true,
        signal: options.signal,
      }),
      operationInProgress(this.gitRunner, target.checkoutRoot, options.signal),
    ]);
    if (refs.exitCode !== 0) {
      throw new GitUpstreamError(refs.stderr.trim() || "git for-each-ref failed");
    }
    const branchRaw = branch.exitCode === 0 ? branch.stdout.trim() : "";
    const counts = parsePorcelain(porcelain.exitCode === 0 ? porcelain.stdout : "");
    log.debug("Read git branches", { branches: parseBranches(refs.stdout).length });
    return {
      root: target.repositoryRoot,
      branch: branchRaw === "HEAD" ? "" : branchRaw,
      branches: parseBranches(refs.stdout),
      dirtyFiles: counts.dirtyFiles,
      untrackedFiles: counts.untrackedFiles,
      conflicts: counts.conflicts,
      operationInProgress: inProgress,
    };
  }

  /**
   * @description Recent commit history, lazily pageable
   * @param {string} workspaceId - registered workspace id.
   * @param {unknown} count - requested rows (default 30, at most 1000).
   * @param {unknown} skip - rows to skip (default 0).
   * @param {GitTargetOptions} [options] - repository/worktree selection.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @return {Promise<GitLogEntry[]>} the rows newest first.
   * @method
   */
  async logEntries(
    workspaceId: string,
    count: unknown,
    skip: unknown,
    options: GitTargetOptions = {},
    ...args: MaybeContextualArg<any>
  ): Promise<GitLogEntry[]> {
    const { log } = (await this.logCtx(args, "logEntries", true)).for(
      this.logEntries
    );
    const parsedCount = parseCount(count, 30, 1000);
    const parsedSkip = parseSkip(skip);
    const target = await this.requireTarget(workspaceId, options);
    const result = await this.gitRunner.run(
      logArgv(parsedCount, parsedSkip),
      target.checkoutRoot,
      { read: true, signal: options.signal }
    );
    if (result.exitCode !== 0) {
      if (/does not have any commits|unknown revision|bad default revision/i.test(result.stderr)) {
        return [];
      }
      throw new GitUpstreamError(result.stderr.trim() || "git log failed");
    }
    const text = result.stdoutTruncated
      ? dropPartialRecord(completeOutputPrefix(result.stdout), "\n")
      : result.stdout;
    const rows = parseLogLines(text);
    log.debug("Read git log", { rows: rows.length });
    return rows;
  }

  /**
   * @description Bounded, read-only commit topology
   * @param {string} workspaceId - registered workspace id.
   * @param {unknown} count - requested commits (default 100, at most 1000).
   * @param {unknown} branch - optional local branch filter.
   * @param {GitTargetOptions} [options] - repository/worktree selection.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @return {Promise<GitGraphResult>} the graph page.
   * @method
   */
  async graph(
    workspaceId: string,
    count: unknown,
    branch: unknown,
    options: GitTargetOptions = {},
    ...args: MaybeContextualArg<any>
  ): Promise<GitGraphResult> {
    const { log } = (await this.logCtx(args, "graph", true)).for(this.graph);
    const limit = parseCount(count, 100, 1000);
    const target = await this.requireTarget(workspaceId, options);
    let selectedBranch: string | undefined;
    if (branch !== undefined && branch !== null && branch !== "") {
      if (typeof branch !== "string") {
        throw new GitValidationError("branch must be a string");
      }
      const names = await assertRead(
        this.gitRunner,
        branchNamesArgv(),
        target.checkoutRoot,
        options.signal
      );
      const available = names.stdout
        .split("\n")
        .map((name) => name.trim())
        .filter(Boolean);
      if (!available.includes(branch)) {
        throw new GitValidationError(`Unknown local branch "${branch}"`);
      }
      selectedBranch = branch;
    }
    const refs = selectedBranch
      ? [`refs/heads/${selectedBranch}`]
      : ["--branches", "--tags", "--remotes"];
    const [currentResult, output] = await Promise.all([
      this.gitRunner.run(headBranchArgv(), target.checkoutRoot, {
        read: true,
        signal: options.signal,
      }),
      this.gitRunner.run(graphArgv(limit + 1, refs), target.checkoutRoot, {
        read: true,
        signal: options.signal,
      }),
    ]);
    if (output.exitCode !== 0) {
      throw new GitUpstreamError(output.stderr.trim() || "git log failed");
    }
    const text = output.stdoutTruncated
      ? completeOutputPrefix(output.stdout)
      : output.stdout;
    const entries = parseGraphRows(text);
    const hasMore = entries.length > limit;
    const currentRaw =
      currentResult.exitCode === 0 ? currentResult.stdout.trim() : "";
    log.debug("Read git graph", { entries: entries.length, hasMore });
    return {
      root: target.repositoryRoot,
      branch: currentRaw === "HEAD" ? "" : currentRaw,
      entries: hasMore ? entries.slice(0, limit) : entries,
      hasMore,
    };
  }

  /**
   * @description Stage one path or everything
   * @param {string} workspaceId - registered workspace id.
   * @param {unknown} path - optional workspace-relative path.
   * @param {GitTargetOptions} [options] - repository/worktree selection.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @return {Promise<void>} resolves once staged.
   * @method
   */
  async stage(
    workspaceId: string,
    path: unknown,
    options: GitTargetOptions = {},
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    const { log } = (await this.logCtx(args, "stage", true)).for(this.stage);
    const target = await this.requireTarget(workspaceId, options);
    const relativePath = await this.checkedPath(target, path);
    await this.write(
      stageArgv(relativePath),
      target.checkoutRoot,
      options.signal
    );
    log.debug("Staged git path", { path: relativePath !== undefined });
  }

  /**
   * @description Unstage one path or everything
   * @param {string} workspaceId - registered workspace id.
   * @param {unknown} path - optional workspace-relative path.
   * @param {GitTargetOptions} [options] - repository/worktree selection.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @return {Promise<void>} resolves once unstaged.
   * @method
   */
  async unstage(
    workspaceId: string,
    path: unknown,
    options: GitTargetOptions = {},
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    const { log } = (await this.logCtx(args, "unstage", true)).for(
      this.unstage
    );
    const target = await this.requireTarget(workspaceId, options);
    const relativePath = await this.checkedPath(target, path);
    const renamedFrom =
      relativePath === undefined
        ? undefined
        : await this.renameSource(target, relativePath, options.signal);
    await this.write(
      unstageArgv(relativePath, renamedFrom),
      target.checkoutRoot,
      options.signal
    );
    log.debug("Unstaged git path", { path: relativePath !== undefined });
  }

  /**
   * @description Commit the index, every change, or exactly the chosen paths
   * @summary With only `message` the index is committed. With `includeUnstaged: true`
   * every change, untracked included, is staged and committed. With `paths` the chosen
   * set is validated and committed: when it equals the staged set the index is committed,
   * otherwise the chosen files (rename sources included) are added and committed with
   * `git commit -- <paths>`, leaving other staged files staged.
   * @param {string} workspaceId - registered workspace id.
   * @param {unknown} message - commit message (sent on standard input).
   * @param {GitCommitOptions} [options] - repository/worktree selection and what to commit.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @return {Promise<void>} resolves once committed.
   * @throws {GitValidationError} (400) for an empty message, a contradictory or invalid selection or a path that is not changed.
   * @method
   */
  async commit(
    workspaceId: string,
    message: unknown,
    options: GitCommitOptions = {},
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    const { log } = (await this.logCtx(args, "commit", true)).for(
      this.commit
    );
    if (typeof message !== "string" || message.trim() === "") {
      throw new GitValidationError("message is required");
    }
    if (options.includeUnstaged !== undefined && typeof options.includeUnstaged !== "boolean") {
      throw new GitValidationError("includeUnstaged must be a boolean");
    }
    if (options.paths !== undefined && options.includeUnstaged === true) {
      throw new GitValidationError("paths and includeUnstaged cannot be used together");
    }
    const target = await this.requireTarget(workspaceId, options);
    if (options.paths !== undefined) {
      const paths = this.commitPaths(options.paths);
      const statusResult = await this.gitRunner.run(statusPorcelainZArgv(), target.checkoutRoot, {
        read: true,
        signal: options.signal,
      });
      if (statusResult.exitCode !== 0) {
        throw new GitUpstreamError(statusResult.stderr.trim() || "git status failed");
      }
      const entries = parsePorcelainZ(statusResult.stdout);
      const changed = new Set(entries.map((entry) => entry.path));
      for (const path of paths) {
        if (!changed.has(path)) {
          throw new GitValidationError(`path is not changed: ${path}`);
        }
        await confinePath(target.checkoutRoot, path);
      }
      const staged = entries
        .filter((entry) => entry.xy[0] !== " " && entry.xy[0] !== "?")
        .map((entry) => entry.path)
        .sort();
      const chosen = [...new Set(paths)].sort();
      if (staged.length === chosen.length && staged.every((path, index) => path === chosen[index])) {
        await this.write(commitArgv(), target.checkoutRoot, options.signal, message);
        log.debug("Committed git changes", { selection: "index" });
        return;
      }
      const withSources = await this.withRenameSources(target, chosen, options.signal);
      await this.write(addPathsArgv(withSources), target.checkoutRoot, options.signal);
      await this.write(commitArgv(withSources), target.checkoutRoot, options.signal, message);
      log.debug("Committed git changes", { selection: "paths", count: withSources.length });
      return;
    }
    if (options.includeUnstaged === true) {
      await this.write(addPathsArgv([]), target.checkoutRoot, options.signal);
      await this.write(commitArgv(), target.checkoutRoot, options.signal, message);
      log.debug("Committed git changes", { selection: "all" });
      return;
    }
    await this.write(commitArgv(), target.checkoutRoot, options.signal, message);
    log.debug("Committed git changes", { selection: "index" });
  }

  /** Validates the `paths` list of a commit and returns it unchanged. */
  private commitPaths(raw: unknown): string[] {
    if (!Array.isArray(raw)) throw new GitValidationError("paths must be a list of paths");
    if (raw.length === 0) throw new GitValidationError("paths must not be empty");
    if (raw.length > GIT_COMMIT_PATHS_MAX) {
      throw new GitValidationError(`paths must have at most ${GIT_COMMIT_PATHS_MAX} entries`);
    }
    let bytes = 0;
    const paths: string[] = [];
    for (const value of raw) {
      const problem = relativePathProblem(value);
      if (problem !== null) throw new GitValidationError(problem);
      const path = value as string;
      bytes += Buffer.byteLength(path) + 1;
      if (bytes > GIT_COMMIT_PATHS_MAX_BYTES) {
        throw new GitValidationError(`paths must be at most ${GIT_COMMIT_PATHS_MAX_BYTES} bytes in total`);
      }
      paths.push(path);
    }
    return paths;
  }

  /** Adds the old path of every staged rename among the chosen paths. */
  private async withRenameSources(
    target: GitTarget,
    paths: readonly string[],
    signal?: AbortSignal
  ): Promise<string[]> {
    const result = await this.gitRunner.run(stagedRenamesArgv(), target.checkoutRoot, {
      read: true,
      signal,
    });
    const sources: string[] = [];
    if (result.exitCode === 0) {
      const fields = result.stdout.split("\0");
      for (let index = 0; index + 2 < fields.length; index += 3) {
        const from = fields[index + 1];
        const to = fields[index + 2];
        if (to !== undefined && from !== undefined && paths.includes(to) && !paths.includes(from)) {
          sources.push(from);
        }
      }
    }
    return [...sources, ...paths];
  }

  /**
   * @description Where the current branch stands for pushing
   * @param {string} workspaceId - registered workspace id.
   * @param {GitTargetOptions} [options] - repository/worktree selection.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @return {Promise<GitPushState>} branch, push remote, upstream, commits ahead and a blocking code.
   * @method
   */
  async pushState(
    workspaceId: string,
    options: GitTargetOptions = {},
    ...args: MaybeContextualArg<any>
  ): Promise<GitPushState> {
    const { log } = (await this.logCtx(args, "pushState", true)).for(this.pushState);
    const target = await this.requireTarget(workspaceId, options);
    const run = (argv: readonly string[]) =>
      this.gitRunner.run(argv, target.checkoutRoot, { read: true, signal: options.signal });
    const branchResult = await run(currentBranchArgv());
    const branch = branchResult.exitCode === 0 ? branchResult.stdout.trim() : "";
    if (branch === "") {
      log.debug("Read push state", { blocked: "detached" });
      return { blocked: "detached" };
    }
    const remote = await this.pushRemoteOf(target, branch, run);
    if (remote === undefined) {
      log.debug("Read push state", { blocked: "no-remote" });
      return { branch, blocked: "no-remote" };
    }
    const upstreamResult = await run(upstreamArgv());
    const upstream = upstreamResult.exitCode === 0 ? upstreamResult.stdout.trim() : "";
    let ahead: number | undefined;
    const countRef = upstream || (await this.remoteBranchExists(target, remote, branch, options.signal)
      ? `refs/remotes/${remote}/${branch}`
      : undefined);
    const countResult = countRef
      ? await run(commitCountArgv(countRef, "HEAD"))
      : await run(["rev-list", "--count", "HEAD"]);
    if (countResult.exitCode === 0) {
      const parsed = Number(countResult.stdout.trim());
      if (Number.isInteger(parsed) && parsed >= 0) ahead = parsed;
    }
    const state: GitPushState = {
      branch,
      remote,
      ...(upstream !== "" ? { upstream } : {}),
      ...(ahead !== undefined ? { ahead } : {}),
    };
    log.debug("Read push state", { upstream: upstream !== "", ahead });
    return state;
  }

  private async pushRemoteOf(
    target: GitTarget,
    branch: string,
    run: (argv: readonly string[]) => Promise<GitRunResult>
  ): Promise<string | undefined> {
    const configured = await run(pushRemoteArgv(branch));
    const fromBranch = configured.exitCode === 0 ? configured.stdout.trim() : "";
    if (fromBranch !== "" && fromBranch !== ".") return fromBranch;
    const listed = await run(remotesArgv());
    if (listed.exitCode !== 0 || listed.stdout.trim() === "") return undefined;
    return listed.stdout.split("\n").map((name) => name.trim()).filter(Boolean)[0];
  }

  private async remoteBranchExists(
    target: GitTarget,
    remote: string,
    branch: string,
    signal?: AbortSignal
  ): Promise<boolean> {
    const verified = await this.gitRunner.run(
      verifyCommitArgv(`refs/remotes/${remote}/${branch}`),
      target.checkoutRoot,
      { read: true, signal }
    );
    return verified.exitCode === 0;
  }

  /**
   * @description Push the current branch to its push remote without force
   * @summary Sets the upstream when the branch had none. Refusals answer a stable code,
   * never git text and never force.
   * @param {string} workspaceId - registered workspace id.
   * @param {GitTargetOptions} [options] - repository/worktree selection.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @return {Promise<GitPushResult>} `{ ok: true }` or a refusal code.
   * @method
   */
  async push(
    workspaceId: string,
    options: GitTargetOptions = {},
    ...args: MaybeContextualArg<any>
  ): Promise<GitPushResult> {
    const { log } = (await this.logCtx(args, "push", true)).for(this.push);
    const target = await this.requireTarget(workspaceId, options);
    const run = (argv: readonly string[]) =>
      this.gitRunner.run(argv, target.checkoutRoot, { read: true, signal: options.signal });
    const branchResult = await run(currentBranchArgv());
    const branch = branchResult.exitCode === 0 ? branchResult.stdout.trim() : "";
    if (branch === "") return { ok: false, code: "detached" };
    const remote = await this.pushRemoteOf(target, branch, run);
    if (remote === undefined) return { ok: false, code: "no-remote" };
    const upstreamBefore = await run(upstreamArgv());
    const hadUpstream = upstreamBefore.exitCode === 0 && upstreamBefore.stdout.trim() !== "";
    let result: GitRunResult;
    try {
      result = await this.gitRunner.run(pushArgv(remote, "HEAD", branch), target.checkoutRoot, {
        read: false,
        signal: options.signal,
        timeoutMs: GIT_PUSH_TIMEOUT_MS,
      });
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      if (/timed out/i.test(message)) return { ok: false, code: "push-timeout" };
      throw error;
    }
    if (result.exitCode !== 0) {
      const code = pushFailureCode(`${result.stderr}\n${result.stdout}`);
      log.debug("Push refused", { code });
      return { ok: false, code };
    }
    if (!hadUpstream) {
      await this.gitRunner
        .run(setUpstreamArgv(remote, branch), target.checkoutRoot, {
          read: false,
          signal: options.signal,
        })
        .catch(() => undefined);
    }
    log.debug("Pushed branch", { upstream: hadUpstream });
    return { ok: true };
  }

  /**
   * @description Discard the worktree changes of one path
   * @param {string} workspaceId - registered workspace id.
   * @param {unknown} path - workspace-relative path.
   * @param {GitTargetOptions} [options] - repository/worktree selection.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @return {Promise<void>} resolves once discarded.
   * @method
   */
  async discard(
    workspaceId: string,
    path: unknown,
    options: GitTargetOptions = {},
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    const { log } = (await this.logCtx(args, "discard", true)).for(
      this.discard
    );
    const target = await this.requireTarget(workspaceId, options);
    const relativePath = await this.checkedPath(target, path, true);
    await this.write(
      discardArgv(relativePath as string),
      target.checkoutRoot,
      options.signal
    );
    log.debug("Discarded git path");
  }

  /**
   * @description Revert one commit on the current branch
   * @param {string} workspaceId - registered workspace id.
   * @param {unknown} hash - commit hash.
   * @param {GitTargetOptions} [options] - repository/worktree selection.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @return {Promise<void>} resolves once reverted.
   * @method
   */
  async revert(
    workspaceId: string,
    hash: unknown,
    options: GitTargetOptions = {},
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    const { log } = (await this.logCtx(args, "revert", true)).for(
      this.revert
    );
    if (!isGitHash(hash)) {
      throw new GitValidationError("hash must be 7 to 64 hexadecimal digits");
    }
    const target = await this.requireTarget(workspaceId, options);
    await this.write(revertArgv(hash), target.checkoutRoot, options.signal);
    log.debug("Reverted git commit");
  }

  /**
   * @description Cherry-pick one commit onto the current branch
   * @param {string} workspaceId - registered workspace id.
   * @param {unknown} hash - commit hash.
   * @param {GitTargetOptions} [options] - repository/worktree selection.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @return {Promise<void>} resolves once picked.
   * @method
   */
  async cherryPick(
    workspaceId: string,
    hash: unknown,
    options: GitTargetOptions = {},
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    const { log } = (await this.logCtx(args, "cherryPick", true)).for(
      this.cherryPick
    );
    if (!isGitHash(hash)) {
      throw new GitValidationError("hash must be 7 to 64 hexadecimal digits");
    }
    const target = await this.requireTarget(workspaceId, options);
    await this.write(
      cherryPickArgv(hash),
      target.checkoutRoot,
      options.signal
    );
    log.debug("Cherry-picked git commit");
  }

  /** The old path of a staged rename whose new path is `path`. */
  private async renameSource(
    target: GitTarget,
    path: string,
    signal?: AbortSignal
  ): Promise<string | undefined> {
    const result = await this.gitRunner.run(
      stagedRenamesArgv(),
      target.checkoutRoot,
      { read: true, signal }
    );
    // Records are `R<score>`, old path, new path, each ended by NUL.
    const fields = result.stdout.split("\0");
    for (let index = 0; index + 2 < fields.length; index += 3) {
      if (fields[index + 2] === path) return fields[index + 1];
    }
    return undefined;
  }

  private async checkedPath(
    target: GitTarget,
    path: unknown,
    required: boolean = false
  ): Promise<string | undefined> {
    if (path === undefined || path === null) {
      if (required) throw new GitValidationError("path is required");
      return undefined;
    }
    const problem = relativePathProblem(path);
    if (problem !== null) throw new GitValidationError(problem);
    await confinePath(target.checkoutRoot, path);
    return path as string;
  }

  private async write(
    argv: readonly string[],
    cwd: string,
    signal?: AbortSignal,
    stdin?: string
  ): Promise<GitRunResult> {
    const result = await this.gitRunner.run(argv, cwd, {
      read: false,
      signal,
      ...(stdin !== undefined ? { stdin } : {}),
    });
    if (result.exitCode !== 0) {
      throw new GitUpstreamError(
        result.stderr.trim() || "git command failed"
      );
    }
    return result;
  }

  /**
   * @description All linked checkouts of the repository with change counts
   * @param {string} workspaceId - registered workspace id.
   * @param {GitTargetOptions} [options] - repository/worktree selection.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @return {Promise<GitWorktreeList>} the checkout list, current first.
   * @method
   */
  async worktrees(
    workspaceId: string,
    options: GitTargetOptions = {},
    ...args: MaybeContextualArg<any>
  ): Promise<GitWorktreeList> {
    const { log } = (await this.logCtx(args, "worktrees", true)).for(
      this.worktrees
    );
    const target = await this.requireTarget(workspaceId, options);
    const listed = await listedWorktrees(
      this.gitRunner,
      target.checkoutRoot,
      options.signal
    );
    const currentRoot = pathIdentity(target.repositoryRoot);
    // The same rule a removal applies: a linked checkout under the configured worktrees folder.
    const home = await Service.get<GitSettingsService>("harness-git-settings")
      .get(...args)
      .then(({ worktreesPath }) =>
        isValidWorktreesPath(worktreesPath)
          ? realpath(repoWorktreesDir(listed[0].path, worktreesPath))
          : undefined
      )
      .catch(() => undefined);
    const rows = await Promise.all(
      listed.map(async (entry, index) => {
        const changes = await this.gitRunner
          .run(statusPorcelainZArgv(), entry.path, { read: true })
          .then((result) =>
            result.exitCode === 0 ? parsePorcelainZ(result.stdout).length : undefined
          )
          .catch(() => undefined);
        const ownCommits =
          index === 0
            ? 0
            : await this.gitRunner
                .run(
                  entry.branch.startsWith(GIT_WORKTREE_BRANCH_PREFIX)
                    ? branchOwnCommitsArgv(entry.branch)
                    : unheldCommitsArgv(entry.head),
                  target.checkoutRoot,
                  { read: true, signal: options.signal }
                )
                .then((result) =>
                  result.exitCode === 0 ? Number(result.stdout.trim()) || 0 : undefined
                )
                .catch(() => undefined);
        const taskId =
          index > 0 ? await resolveWorkspaceTaskId(entry.path) : undefined;
        return {
          managed:
            index > 0 &&
            home !== undefined &&
            isManagedWorktreeOf(home, await realpath(entry.path).catch(() => entry.path)),
          path: entry.path,
          branch: entry.branch,
          head: entry.head,
          main: index === 0,
          current: pathIdentity(entry.path) === currentRoot,
          ...(changes === undefined ? {} : { changes }),
          ...(ownCommits === undefined ? {} : { ownCommits }),
          ...(taskId === undefined ? {} : { taskId }),
        };
      })
    );
    rows.sort((left, right) => Number(right.current) - Number(left.current));
    log.debug("Read git worktrees", { worktrees: rows.length });
    return { root: target.repositoryRoot, worktrees: rows };
  }
}

function parseCopyTargets(output: string): Set<string> {
  const targets = new Set<string>();
  const tokens = output.split("\0");
  for (let index = 0; index < tokens.length; index += 1) {
    const status = tokens[index] ?? "";
    if (status === "") continue;
    if (status.startsWith("C") || status.startsWith("R")) {
      const target = tokens[index + 2];
      if (status.startsWith("C") && target) targets.add(target);
      index += 2;
    } else {
      index += 1;
    }
  }
  return targets;
}

function parseCount(value: unknown, fallback: number, max: number): number {
  if (value === undefined || value === null || value === "") return fallback;
  const number = typeof value === "number" ? value : Number(value);
  if (!Number.isInteger(number) || number <= 0) {
    throw new GitValidationError("count must be a positive integer");
  }
  return Math.min(number, max);
}

function parseSkip(value: unknown): number {
  if (value === undefined || value === null || value === "") return 0;
  const number = typeof value === "number" ? value : Number(value);
  if (!Number.isInteger(number) || number < 0) {
    throw new GitValidationError("skip must be a non-negative integer");
  }
  return number;
}

function numstatPathsOf(raw: string): string[] | undefined {
  const fields = raw.split("\0");
  const paths: string[] = [];
  const seen = new Set<string>();
  let bytes = 0;
  const add = (path: string): boolean => {
    if (path === "" || seen.has(path)) return true;
    bytes += Buffer.byteLength(path) + 1;
    if (bytes > 8000) return false;
    paths.push(path);
    seen.add(path);
    return true;
  };
  for (let index = 0; index < fields.length; index += 1) {
    const record = fields[index]!;
    if (record === "") continue;
    const xy = record.slice(0, 2);
    if (xy !== "??" && !add(record.slice(3))) return undefined;
    if ((xy[0] === "R" || xy[0] === "C") && fields[index + 1] !== undefined) {
      if (!add(fields[index + 1]!)) return undefined;
      index += 1;
    }
  }
  return paths;
}
