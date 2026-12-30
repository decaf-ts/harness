import type { TaskWorktree } from "./types";

/**
 * @description What a folder changed since a commit or a snapshot
 * @summary `files` is the list of changed paths; `patch` is the whole diff when
 * it fits in 64 KiB and empty when it does not. `bytes` is 65,537 for a patch
 * that passed the limit.
 * @interface TaskChange
 * @category Tasks
 */
export interface TaskChange {
  patch: string;
  stat: string;
  files: string[];
  empty: boolean;
  bytes: number;
}

/**
 * @description Outcome of a merge into a branch
 * @summary `ok` carries the new commit. A refusal names its reason, the files
 * that are in conflict or in the way of the merge, and a detail text.
 * @typedef {object} TaskMergeResult
 * @category Tasks
 */
export type TaskMergeResult =
  | { ok: true; commit: string }
  | {
      ok: false;
      reason: "conflict" | "dirty" | "wrong-branch" | "busy";
      files: string[];
      detail: string;
    };

/**
 * @description What a branch changed, in numbers
 * @summary `added` and `removed` are absent for a file that is not text.
 * @interface TaskSummary
 * @category Tasks
 */
export interface TaskSummary {
  commits: number;
  files: { path: string; added?: number; removed?: number }[];
  filesTruncated?: true;
}

/**
 * @description The pull request that delivers a task
 * @summary Its host, `owner/name` repository, number and address.
 * @interface TaskPullRequest
 * @category Tasks
 */
export interface TaskPullRequest {
  host: string;
  repository: string;
  number: number;
  url: string;
}

/**
 * @description One check of the present commit of a pull request
 * @summary `conclusion` is the word of the site in lower case; `job` is
 * present only for a check of the actions of the site.
 * @interface PullRequestCheck
 * @category Tasks
 */
export interface PullRequestCheck {
  name: string;
  workflow?: string;
  result: "pass" | "fail" | "pending";
  /** Word of the site, lower case, such as `failure` or `timed_out`. */
  conclusion: string;
  url?: string;
  /** What the check itself says, at most 1,000 characters. */
  summary?: string;
  /** Number of the job, only for the actions of the site: its log can be read. */
  job?: string;
}

/**
 * @description One comment of a pull request, on a line or general
 * @summary `opens` is the first of its conversation; `line` is the line of
 * the thread or its original line when the thread moved.
 * @interface PullRequestComment
 * @category Tasks
 */
export interface PullRequestComment {
  id: string;
  kind: "line" | "general";
  thread?: string;
  author: string;
  /** Owner, member or collaborator of the repository, or an application. */
  trusted: boolean;
  app: boolean;
  byAuthor: boolean;
  /** The first of its conversation. */
  opens: boolean;
  file?: string;
  line?: number;
  text: string;
  url: string;
}

/**
 * @description One review of a pull request that asks for changes or comments
 * @interface PullRequestReview
 * @category Tasks
 */
export interface PullRequestReview {
  id: string;
  author: string;
  trusted: boolean;
  state: "changes" | "comment";
  text: string;
  url: string;
}

/**
 * @description How a pull request stands, as one reading of the site
 * @interface PullRequestState
 * @category Tasks
 */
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

/**
 * @description Why the state of a pull request could not be read
 * @typedef {string} PullRequestProblem
 * @category Tasks
 */
export type PullRequestProblem =
  | "no-program"
  | "signed-out"
  | "unreachable"
  | "not-found";

/**
 * @description The folder, branch and merge seam of a code task
 * @summary Given by a plugin (the git plugin with `useDelivery`); the core
 * never names git. Every method answers a value for a refusal; only an
 * unexpected failure throws.
 * @interface TaskDelivery
 * @category Tasks
 */
export interface TaskDelivery {
  /** Whether the folder of a task is still there and is a worktree of the repository. */
  present(worktree: TaskWorktree): Promise<boolean>;
  /** Commit the branch of the task is at. */
  head(worktree: TaskWorktree): Promise<string>;
  /** Commits and files between `since` and the branch of the task, at most 100 files. */
  summary(worktree: TaskWorktree, since: string): Promise<TaskSummary>;
  /** Whether a folder of its own can be made for this workspace, and its present branch. */
  available(workspaceId: string): Promise<{ ok: boolean; branch?: string }>;
  /** Makes, or finds again, the folder of a task. `from` is a branch; absent is the one checked out. */
  open(request: { taskId: string; workspaceId: string; from?: string }): Promise<TaskWorktree>;
  /** The commit the branch of a task shares with its base now: what the task changed is what came after it. */
  start(worktree: TaskWorktree): Promise<string>;
  /** Commits everything left in the folder of a task. `movedFrom`: the work was on this branch and was brought to the one of the task. `problem`: nothing was committed, for the reason given. */
  commitAll(
    worktree: TaskWorktree,
    message: string
  ): Promise<{ committed: boolean; movedFrom?: string; problem?: string }>;
  /** What the content of a folder is now, as one id; changes nothing in it. */
  snapshot(path: string): Promise<string>;
  /** What changed in the folder since an id of `snapshot` or a commit. */
  changes(path: string, since: string): Promise<TaskChange>;
  /** Whether the branch of the task is inside its base now (`git merge-base --is-ancestor`). */
  merged(worktree: TaskWorktree): Promise<boolean>;
  /** Merges a branch into the branch checked out at `path`, which must be `into`. */
  merge(request: {
    path: string;
    into: string;
    branch: string;
    message: string;
    leaveConflict?: true;
  }): Promise<TaskMergeResult>;
  /** Removes the folder and the branch when nothing would be lost; `keepBranch` keeps the branch, `pushed` names a commit already on the site. */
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
