/**
 * @module harness-git/shared/contracts
 * @description Wire contracts and pure validators of the git plugin.
 * @summary Shared by the backend routes and the browser screen: the shapes of
 * the `/workspaces/:workspaceId/git` routes, the files-plugin mark, line and
 * blame shapes, the stable operation error codes, and the limits and path,
 * hash and revision rules applied before any git command runs. No Node or
 * Angular type crosses this file.
 */

/** Most status rows a status route returns before `truncated`. */
export const GIT_STATUS_LIMIT = 2000;

/** Most paths `POST /commit` accepts in one `paths` list. */
export const GIT_COMMIT_PATHS_MAX = 2000;

/** Largest total byte size of the `paths` list of `POST /commit`. */
export const GIT_COMMIT_PATHS_MAX_BYTES = 131072;

/** Changed paths above this many bytes skip the `+n -n` line counts. */
export const GIT_NUMSTAT_PATHSPEC_MAX_BYTES = 8000;

/** Largest stdout or stderr one git command may produce. */
export const GIT_OUTPUT_MAX_BYTES = 8388608;

/** Longest one git command may run. */
export const GIT_TIMEOUT_MS = 30000;

/** Largest preview file served by the preview address. */
export const GIT_PREVIEW_MAX_BYTES = 20971520;

/** Longest path accepted from a request. */
export const GIT_MAX_PATH_LENGTH = 4096;

/** Most preview tickets alive at the same time. */
export const GIT_MAX_PREVIEW_TICKETS = 64;

/** Characters fed to the model when suggesting a commit message. */
export const GIT_SUGGEST_DIFF_LIMIT = 12000;

/** Largest file the file read route returns as text. */
export const GIT_FILE_MAX_BYTES = 5242880;

/** Branch prefix of every managed worktree. */
export const GIT_WORKTREE_BRANCH_PREFIX = "wt/";

/** Name of the update source of one workspace's git state; the item is the workspace id. */
export const GIT_WORKSPACE_UPDATES = "GitWorkspace";

/** Longest one `git push` may run: a `pre-push` hook may run tests. */
export const GIT_PUSH_TIMEOUT_MS = 300000;

/** Longest title of a pull request. */
export const GIT_PR_TITLE_MAX = 256;

/** Longest description of a pull request. */
export const GIT_PR_DESCRIPTION_MAX = 65536;

/** Most commits the pull-request view lists; `total` carries the rest. */
export const GIT_PR_COMMITS_MAX = 50;

/** Blocking codes of the pull-request view, in the order the first that holds wins. */
export const GIT_PULL_REQUEST_BLOCKING_CODES = [
  "detached",
  "no-remote",
  "remote-not-github",
  "gh-missing",
  "gh-signed-out",
  "github-unreachable",
  "repository-not-found",
  "base-not-found",
  "on-base",
  "behind",
  "no-commits",
] as const;

/** Every stable code of the pull-request routes, blocking or of a refusal. */
export const GIT_PULL_REQUEST_CODES = [
  ...GIT_PULL_REQUEST_BLOCKING_CODES,
  "changed",
  "push-signed-out",
  "push-refused",
  "push-timeout",
  "draft-unsupported",
  "not-allowed",
  "create-failed",
] as const;

/** Stable code of a pull-request state or of a refusal. */
export type GitPullRequestCode = (typeof GIT_PULL_REQUEST_CODES)[number];

/** One commit of the branch that will be pushed. */
export interface GitPullRequestCommit {
  /** Full commit hash. */
  hash: string;
  subject: string;
}

/** Commits of the branch that GitHub does not have yet. */
export interface GitPullRequestPush {
  total: number;
  /** At most {@link GIT_PR_COMMITS_MAX} rows, newest first. */
  commits: GitPullRequestCommit[];
}

/** Open pull request of the branch. */
export interface GitPullRequestExisting {
  number: number;
  url: string;
}

/** Wire shape of `GET .../git/pull-request`; at most one `blocked` code. */
export interface GitPullRequestView {
  host?: string;
  remote?: string;
  /** `owner/name` of the repository that holds the branch. */
  repository?: string;
  /** `owner/name` of the repository that receives the pull request (the parent of a fork). */
  baseRepository?: string;
  branch?: string;
  base?: string;
  /** Local head commit of the branch. */
  head?: string;
  /** Head of the branch on GitHub; `null` while the branch is not there. */
  remoteHead?: string | null;
  /** Head of the base known here, if any. */
  from?: string;
  push?: GitPullRequestPush;
  /** Files not committed; they never block. */
  uncommitted: number;
  title: string;
  description: string;
  existing?: GitPullRequestExisting;
  blocked?: GitPullRequestCode;
}

/** Body of `POST .../git/pull-request`, as the person confirmed it. */
export interface GitPullRequestRequest {
  /** Host of the push address that was shown (`github.com` or an enterprise host). */
  host: string;
  remote: string;
  repository: string;
  baseRepository: string;
  branch: string;
  base: string;
  head: string;
  /** `null` while the branch is not on GitHub. */
  remoteHead: string | null;
  title: string;
  description: string;
  draft: boolean;
}

/** Outcome of one confirmation: created, already there, or a refusal code. */
export type GitPullRequestCreateResult =
  | { ok: true; number: number; url: string; created: boolean }
  | { ok: false; code: GitPullRequestCode; pushed: boolean };

/** Body of `POST .../git/pull-request/suggest`. */
export interface GitPullRequestSuggestRequest {
  from: string;
  head: string;
  /** Present description the model fills in. */
  description: string;
}

/** Wire shape of `POST .../git/pull-request/suggest`. */
export interface GitPullRequestSuggestion {
  title: string;
  description: string;
  provider: string;
  model: string;
}

/** Line counts of one file side, or its binary marker. */
export type GitLineCounts =
  | { additions: number; deletions: number }
  | { binary: true };

/** One parsed entry of `git status --porcelain=v1 -z`. */
export interface GitStatusEntry {
  /** Repository-relative path (the new path for a rename or copy). */
  path: string;
  /** Two-letter index/worktree status, for example `M `, ` M` or `??`. */
  xy: string;
  /** Line counts of the index side. */
  staged?: GitLineCounts;
  /** Line counts of the worktree side. */
  unstaged?: GitLineCounts;
}

/** Wire shape of `GET .../git/status`. */
export interface GitStatusResult {
  isRepo: boolean;
  branch?: string;
  upstream?: string;
  ahead?: number;
  behind?: number;
  /** Repository root of the checkout that was read. */
  root?: string;
  /** Every repository found for the workspace, in discovery order. */
  repositories: string[];
  entries: GitStatusEntry[];
  truncated: boolean;
}

/** State git reports for one path in the files plugin. */
export type WorkspaceFilesGitCode =
  | "untracked"
  | "added"
  | "modified"
  | "renamed"
  | "copied"
  | "deleted"
  | "conflict";

/** Wire shape of `GET .../git/marks`; paths are relative to the workspace. */
export interface WorkspaceFilesGitStatus {
  /** False outside a git repository. */
  readonly repository: boolean;
  /** Paths are relative to the workspace root. */
  readonly entries: readonly { readonly path: string; readonly code: WorkspaceFilesGitCode }[];
}

/** Wire shape of `GET .../git/lines`; `line` is 1-based. */
export interface WorkspaceFilesGitLines {
  readonly lines: readonly {
    readonly line: number;
    readonly kind: "added" | "changed" | "removed";
  }[];
}

/** Wire shape of `GET .../git/blame`. */
export interface WorkspaceFilesGitBlame {
  readonly author: string;
  /** ISO 8601 author date. */
  readonly date: string;
  readonly summary: string;
  readonly commit: string;
}

/** Wire shape of `GET .../git/diff` and `GET .../git/commit-diff`. */
export interface GitDiffResult {
  diff: string;
}

/** Wire shape of `GET .../git/show`. */
export interface GitShowResult {
  content: string | null;
}

/** Wire shape of `GET .../git/file`. */
export interface GitFileResult {
  kind: "text" | "binary" | "too-large";
  content?: string;
  size: number;
}

/** One local branch row. */
export interface GitBranchRow {
  name: string;
  current: boolean;
}

/** Wire shape of `GET .../git/branches`; `null` outside a repository. */
export interface GitBranchesView {
  root: string;
  branch: string;
  branches: GitBranchRow[];
  dirtyFiles: number;
  untrackedFiles: number;
  conflicts: number;
  operationInProgress: boolean;
}

/** One `git log` row. */
export interface GitLogEntry {
  /** Short hash. */
  hash: string;
  /** Full 40-character hash. */
  hashFull: string;
  subject: string;
  author: string;
  /** ISO 8601 author date. */
  date: string;
  /** Ref decorations (`%D` with `--decorate=short`); empty when none. */
  refs: string;
}

/** One commit of the topology graph. */
export interface GitGraphEntry {
  hash: string;
  hashFull: string;
  parents: string[];
  subject: string;
  message: string;
  author: string;
  authorTime: number;
  refs: string[];
}

/** Wire shape of `GET .../git/graph`. */
export interface GitGraphResult {
  root: string;
  branch: string;
  entries: GitGraphEntry[];
  hasMore: boolean;
}

/** One linked checkout of the repository. */
export interface GitWorktree {
  path: string;
  /** Branch name without `refs/heads/`, or `HEAD` when detached. */
  branch: string;
  /** Full HEAD oid. */
  head: string;
  /** Whether this is the primary checkout. */
  main: boolean;
  /** Whether this checkout contains the workspace root. */
  current: boolean;
  /** Number of changed rows in the checkout; absent when git could not read the status. */
  changes?: number;
  /** Whether the harness may remove it: a linked checkout under the worktrees folder. */
  managed?: boolean;
  /**
   * Commits of the checkout that exist only there (none on another branch, tag or remote); `0` for the
   * primary checkout. Read for the Worktrees settings section: a worktree with none, no change and no
   * conversation is unused. Absent when git could not read it.
   */
  ownCommits?: number;
  /** Task of the board that owns this folder, when its workspace record names one. */
  taskId?: string;
}

/** Wire shape of `GET .../git/worktrees`. */
export interface GitWorktreeList {
  root: string;
  worktrees: GitWorktree[];
}

/** Wire shape of `GET .../git/config`. */
export interface GitFeatureConfig extends GitViewOptions {
  autoIsolate: boolean;
  autoBaseline: "current" | "default";
  worktreesHome: string;
  /** Whether the diff viewer masks secrets. */
  redactDiff: boolean;
}

/** Which side the file list of the Changes tab takes. */
export type GitFileListPosition = "auto" | "left" | "right";

/** Persistent view options of the Changes tab, stored on the {@link GitSettings} row. */
export interface GitViewOptions {
  /** Draw old and new columns side by side. */
  diffSideBySide: boolean;
  /** Wrap long lines instead of scrolling them sideways. */
  diffWrap: boolean;
  /** Reload diffs with `git diff -w`. */
  diffHideWhitespace: boolean;
  /** Show the file list column. */
  fileListOpen: boolean;
  /** Side of the file list; `auto` stacks it above the diffs on a narrow panel. */
  fileListPosition: GitFileListPosition;
  /** Group the files by folder. */
  fileTree: boolean;
}

/** Defaults of the view options; an older row without them reads these. */
export const DEFAULT_GIT_VIEW_OPTIONS: Readonly<GitViewOptions> = {
  diffSideBySide: false,
  diffWrap: true,
  diffHideWhitespace: false,
  fileListOpen: false,
  fileListPosition: "left",
  fileTree: false,
};

/** One file of `GET .../git/branch-changes`. */
export interface GitBranchChangeEntry {
  /** Repository-relative path; the new path for a rename. */
  path: string;
  /** Old path of a rename or copy. */
  from?: string;
  /** Status letter: `A`, `D`, `M`, `R`, `C` or `U` (untracked). */
  letter: string;
  counts?: GitLineCounts;
}

/** Wire shape of `GET .../git/branch-changes`. */
export interface GitBranchChanges {
  /** Base branch the merge-base was taken against, or `null` without a base or commits. */
  base: { name: string; hash: string } | null;
  entries: GitBranchChangeEntry[];
  truncated: boolean;
  /** Commits of the branch since the merge-base with the base. */
  commitCount: number;
}

/** Why `GET .../git/push` reports the branch cannot be pushed. */
export type GitPushBlocked = "detached" | "no-remote";

/** Wire shape of `GET .../git/push`. */
export interface GitPushState {
  branch?: string;
  remote?: string;
  upstream?: string;
  ahead?: number;
  blocked?: GitPushBlocked;
}

/** Stable refusal codes of `POST .../git/push`. */
export type GitPushCode =
  | "detached"
  | "no-remote"
  | "behind"
  | "push-signed-out"
  | "push-refused"
  | "push-timeout";

/** Wire shape of `POST .../git/push`. */
export type GitPushResult = { ok: true } | { ok: false; code: GitPushCode };

/** What `POST .../git/commit` commits besides the message. */
export interface GitCommitSelection {
  /** Commit every change, untracked included. */
  includeUnstaged?: boolean;
  /** Commit exactly these repository-relative paths. */
  paths?: readonly string[];
}

/** Stable rejection codes of branch and worktree operations. */
export type GitErrorCode =
  | "conflicts-present"
  | "operation-in-progress"
  | "branch-in-other-worktree"
  | "tracked-changes-would-be-overwritten"
  | "untracked-changes-would-be-overwritten"
  | "target-branch-not-found"
  | "invalid-branch-name"
  | "branch-already-exists"
  | "workspace-unknown"
  | "invalid-worktree-name"
  | "worktree-already-exists"
  | "worktree-dirty"
  | "worktree-not-found"
  | "worktree-is-main"
  | "base-ref-not-found"
  | "internal";

/** What a forced worktree removal would destroy. */
export type GitRemovalLoss = "uncommitted-files" | "own-commits";

/** The losses a request names, unknown entries dropped; anything but a list names none. */
export function removalLosses(value: unknown): GitRemovalLoss[] {
  return (["uncommitted-files", "own-commits"] as const).filter(
    (loss) => Array.isArray(value) && value.includes(loss)
  );
}

/**
 * One rejected operation with the data its copy needs. `losses` comes with the
 * `worktree-dirty` refusal of a worktree removal.
 */
export interface GitOperationError {
  code: GitErrorCode;
  message: string;
  paths?: string[];
  moreFiles?: number;
  losses?: GitRemovalLoss[];
}

/** Outcome of one switch or branch creation. */
export type GitSwitchResult =
  | { ok: true; branch: string }
  | { ok: false; error: GitOperationError };

/** Outcome of one worktree creation. */
export type GitWorktreeAddResult =
  | { ok: true; path: string; branch: string; name: string; warning?: string }
  | { ok: false; error: GitOperationError };

/** Outcome of one worktree removal. */
export type GitWorktreeRemoveResult =
  /** `keptBranch` names the branch git refused to delete; `warning` says it in English. */
  | { ok: true; warning?: string; keptBranch?: string }
  | { ok: false; error: GitOperationError };

/**
 * @description The pull request that delivers a task
 * @summary Declared again here because a plugin backend does not import the core.
 * @interface TaskPullRequest
 */
export interface TaskPullRequest {
  host: string;
  repository: string;
  number: number;
  url: string;
}

/** One check of the present commit of a pull request; `conclusion` is the word of the site in lower case. */
export interface PullRequestCheck {
  name: string;
  workflow?: string;
  result: "pass" | "fail" | "pending";
  conclusion: string;
  url?: string;
  /** What the check itself says, at most 1,000 characters. */
  summary?: string;
  /** Number of the job, only for the actions of the site: its log can be read. */
  job?: string;
}

/** One comment of a pull request, on a line or general; `opens` is the first of its conversation. */
export interface PullRequestComment {
  id: string;
  kind: "line" | "general";
  thread?: string;
  author: string;
  /** Owner, member or collaborator of the repository, or an application. */
  trusted: boolean;
  app: boolean;
  byAuthor: boolean;
  opens: boolean;
  file?: string;
  line?: number;
  text: string;
  url: string;
}

/** One review of a pull request that asks for changes or comments. */
export interface PullRequestReview {
  id: string;
  author: string;
  trusted: boolean;
  state: "changes" | "comment";
  text: string;
  url: string;
}

/** How a pull request stands, as one reading of the site. */
export interface PullRequestState {
  number: number;
  url: string;
  state: "open" | "merged" | "closed";
  head: string;
  base: string;
  mergedCommit?: string;
  conflict: "yes" | "no" | "unknown";
  decision?: "approved" | "changes";
  checks: PullRequestCheck[];
  reviews: PullRequestReview[];
  comments: PullRequestComment[];
}

/** Why the state of a pull request could not be read. */
export type PullRequestProblem =
  | "no-program"
  | "signed-out"
  | "unreachable"
  | "not-found";

/**
 * @description Folder and branch of a code task, as the core task flow names it
 * @summary Declared again here because a plugin backend does not import the core.
 * @interface TaskWorktree
 */
export interface TaskWorktree {
  path: string;
  branch: string;
  /** Branch it goes back to. */
  base: string;
  /** Commit or tree it started from. */
  baseCommit: string;
  /** Registered workspace of the folder. */
  workspaceId: string;
}

/** What a folder changed since a commit or a snapshot; the patch is empty past 64 KiB. */
export interface TaskChange {
  patch: string;
  stat: string;
  files: string[];
  empty: boolean;
  bytes: number;
}

/** Outcome of a merge into a branch. */
export type TaskMergeResult =
  | { ok: true; commit: string }
  | {
      ok: false;
      reason: "conflict" | "dirty" | "wrong-branch" | "busy";
      files: string[];
      detail: string;
    };

/** What a branch changed, in numbers; `added` and `removed` are absent for a file that is not text. */
export interface TaskSummary {
  commits: number;
  files: { path: string; added?: number; removed?: number }[];
  filesTruncated?: true;
}

/**
 * @description The folder, branch and merge seam the git plugin gives the task flow
 * @interface TaskDelivery
 */
export interface TaskDelivery {
  present(worktree: TaskWorktree): Promise<boolean>;
  head(worktree: TaskWorktree): Promise<string>;
  summary(worktree: TaskWorktree, since: string): Promise<TaskSummary>;
  available(workspaceId: string): Promise<{ ok: boolean; branch?: string }>;
  open(request: { taskId: string; workspaceId: string; from?: string }): Promise<TaskWorktree>;
  start(worktree: TaskWorktree): Promise<string>;
  commitAll(
    worktree: TaskWorktree,
    message: string
  ): Promise<{ committed: boolean; movedFrom?: string; problem?: string }>;
  snapshot(path: string): Promise<string>;
  changes(path: string, since: string): Promise<TaskChange>;
  merged(worktree: TaskWorktree): Promise<boolean>;
  merge(request: {
    path: string;
    into: string;
    branch: string;
    message: string;
    leaveConflict?: true;
  }): Promise<TaskMergeResult>;
  close(
    worktree: TaskWorktree,
    workspaceId: string,
    options?: { keepBranch?: true; pushed?: string }
  ): Promise<{ removed: boolean; warning?: string }>;
  /** Opens the pull request of an approved main task; given only by a delivery that can push. */
  pullRequest?(request: {
    workspaceId: string;
    path: string;
    base: string;
    title: string;
    description: string;
  }): Promise<{ ok: true; url: string; number: number } | { ok: false; reason: string }>;
  /** Reads how a pull request stands on its site; given only by a delivery that can read the site. */
  pullRequestState?(
    ref: TaskPullRequest
  ): Promise<
    { ok: true; state: PullRequestState } | { ok: false; reason: PullRequestProblem }
  >;
  /** The last 20 lines of the steps that failed; nothing when they cannot be read. */
  pullRequestLog?(ref: TaskPullRequest, job: string): Promise<string | undefined>;
  /** Sends the head of the folder to the branch of an open pull request. Never forces. */
  updatePullRequest?(request: {
    workspaceId: string;
    path: string;
    base: string;
    ref: TaskPullRequest;
  }): Promise<
    | { ok: true; head: string; pushed: boolean }
    | { ok: false; reason: "behind" | "ended" | "refused"; detail: string }
  >;
  /** The main checkout of the repository of a linked folder; absent for a main one, a folder inside it and no repository. */
  mainFolder?(path: string): Promise<string | undefined>;
  /** Fetches a branch of the remote and merges it into the folder. */
  bring?(request: {
    path: string;
    branch: string;
    from: "branch" | "base";
    base: string;
    ref: TaskPullRequest;
    leaveConflict?: true;
    onlyAhead?: true;
  }): Promise<
    | { ok: true; changed: boolean }
    | { ok: false; reason: "conflict"; files: string[]; from: string }
    | { ok: false; reason: "no-remote" | "failed"; detail: string }
  >;
}

/** Wire shape of `GET .../git/suggest`. */
export interface GitSuggestInfo {
  enabled: boolean;
  available: boolean;
}

/** Wire shape of `POST .../git/suggest`. */
export interface GitMessageSuggestion {
  message: string;
  provider: string;
  model: string;
}

/** Wire shape of `GET .../git/preview`. */
export interface GitPreviewAddress {
  url: string;
}

/**
 * @description Tell whether a path is a safe workspace-relative path
 * @summary Refuses a non-string, an empty path, one over 4096 characters, one
 * containing NUL, an absolute path (`/x`, `~/x`, `C:\x`, `\x`) and any `.` or
 * `..` segment.
 * @param {unknown} value - the request path.
 * @return {string | null} the rejection reason, or null when accepted.
 * @function relativePathProblem
 */
export function relativePathProblem(value: unknown): string | null {
  if (typeof value !== "string" || value.length === 0) return "a path is required";
  if (value.length > GIT_MAX_PATH_LENGTH) {
    return `a path must be at most ${GIT_MAX_PATH_LENGTH} characters`;
  }
  if (value.includes("\0")) return "a path must not contain NUL";
  if (/^(?:\/|~|[A-Za-z]:|\\\\)/.test(value)) return "a path must be workspace-relative";
  const segments = value.split(/[\\/]/);
  if (segments.some((segment) => segment === "..")) {
    return "a path must not contain '..'";
  }
  if (segments.some((segment) => segment === "." || segment === "")) {
    return "a path must not contain empty or '.' segments";
  }
  return null;
}

/**
 * @description Tell whether a value is a usable relative path
 * @param {unknown} value - the request path.
 * @return {boolean} true when accepted.
 * @function isRelativePath
 */
export function isRelativePath(value: unknown): value is string {
  return relativePathProblem(value) === null;
}

/**
 * @description Tell whether a commit hash has the accepted form
 * @summary Seven to sixty-four hexadecimal digits; anything else (including a
 * flag such as `--output=x`) is refused.
 * @param {unknown} value - the request hash.
 * @return {boolean} true when accepted.
 * @function isGitHash
 */
export function isGitHash(value: unknown): value is string {
  return typeof value === "string" && /^[0-9a-fA-F]{7,64}$/.test(value);
}

/**
 * @description Tell whether a revision has the accepted form
 * @summary `HEAD`, `:0`, a commit hash, or a commit hash followed by `^`.
 * @param {unknown} value - the request revision.
 * @return {boolean} true when accepted.
 * @function isGitRevision
 */
export function isGitRevision(value: unknown): value is string {
  return (
    typeof value === "string" &&
    (value === "HEAD" || value === ":0" || /^[0-9a-fA-F]{7,64}\^?$/.test(value))
  );
}

/**
 * @description Map a porcelain status pair onto the files mark code
 * @param {string} xy - two-letter status, for example `??` or `R `.
 * @return {WorkspaceFilesGitCode} the mark code.
 * @function gitMarkCode
 */
export function gitMarkCode(xy: string): WorkspaceFilesGitCode {
  if (xy === "??") return "untracked";
  const x = xy[0] ?? " ";
  const y = xy[1] ?? " ";
  if (x === "U" || y === "U" || (x === "A" && y === "A") || (x === "D" && y === "D")) {
    return "conflict";
  }
  const letter = x !== " " && x !== "?" ? x : y;
  if (letter === "A") return "added";
  if (letter === "D") return "deleted";
  if (letter === "R") return "renamed";
  if (letter === "C") return "copied";
  return "modified";
}
