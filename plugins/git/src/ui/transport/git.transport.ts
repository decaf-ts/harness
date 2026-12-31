/**
 * @module harness-git/ui/transport/git.transport
 * @description Contract between the git screens and the server.
 * @summary One method per route a screen calls. The screens take an implementation from their
 * `transport` input, then from {@link GIT_TRANSPORT}, then build a {@link GitClient}.
 */
import { InjectionToken, type Provider, type Type } from "@angular/core";
import type {
  GitBranchChanges,
  GitCommitSelection,
  GitPushResult,
  GitPushState,
  GitRemovalLoss,
  GitViewOptions,
  GitBranchesView,
  GitDiffResult,
  GitFeatureConfig,
  GitFileResult,
  GitGraphResult,
  GitLogEntry,
  GitMessageSuggestion,
  GitPullRequestCreateResult,
  GitPullRequestRequest,
  GitPullRequestSuggestRequest,
  GitPullRequestSuggestion,
  GitPullRequestView,
  GitShowResult,
  GitStatusResult,
  GitSuggestInfo,
  GitSwitchResult,
  GitWorktreeAddResult,
  GitWorktreeList,
  GitWorktreeRemoveResult,
} from "../../shared/index";

/** Repository and checkout a request is about; absent fields mean the server default. */
export interface GitTarget {
  /** One of `GitStatusResult.repositories`. */
  readonly repo?: string;
  /** Path of a listed worktree. */
  readonly worktree?: string;
}

/** Extra options of a worktree diff read. */
export interface GitDiffQuery {
  /** Base revision: `HEAD` or a commit hash (diff from base to worktree). */
  readonly base?: string;
  /** Old path of a rename. */
  readonly from?: string;
  /** Ignore whitespace (`git diff -w`). */
  readonly ignoreWhitespace?: boolean;
}

/** One durable session event, as much of it as the session lens reads. */
export interface GitSessionEvent {
  readonly seq: number;
  readonly type: string;
  readonly payload: Record<string, unknown>;
  readonly ts: number;
}

/** One page of the durable history of a session. */
export interface GitHistoryPage {
  readonly records: readonly GitSessionEvent[];
  readonly hasMore: boolean;
  /** Last sequence delivered; the next `after`. */
  readonly cursor: number;
}

/** Server calls of the git screens. */
export interface IGitTransport {
  status(workspaceId: string, target?: GitTarget): Promise<GitStatusResult>;
  worktrees(workspaceId: string, target?: GitTarget): Promise<GitWorktreeList>;
  branches(workspaceId: string, target?: GitTarget): Promise<GitBranchesView | null>;
  branchChanges(workspaceId: string, target?: GitTarget): Promise<GitBranchChanges>;
  log(workspaceId: string, count: number, skip: number, target?: GitTarget): Promise<GitLogEntry[]>;
  graph(
    workspaceId: string,
    count: number,
    branch?: string,
    target?: GitTarget
  ): Promise<GitGraphResult>;
  diff(
    workspaceId: string,
    path: string | undefined,
    staged: boolean,
    target?: GitTarget,
    query?: GitDiffQuery
  ): Promise<GitDiffResult>;
  commitDiff(
    workspaceId: string,
    hash: string,
    target?: GitTarget,
    query?: Pick<GitDiffQuery, "ignoreWhitespace">
  ): Promise<GitDiffResult>;
  show(workspaceId: string, rev: string, path: string, target?: GitTarget): Promise<GitShowResult>;
  file(workspaceId: string, path: string, target?: GitTarget): Promise<GitFileResult>;
  stage(workspaceId: string, path?: string, target?: GitTarget): Promise<void>;
  unstage(workspaceId: string, path?: string, target?: GitTarget): Promise<void>;
  commit(
    workspaceId: string,
    message: string,
    target?: GitTarget,
    selection?: GitCommitSelection
  ): Promise<void>;
  /** Where the current branch stands for pushing. */
  pushState(workspaceId: string, target?: GitTarget): Promise<GitPushState>;
  /** Pushes the current branch to its push remote, never forcing. */
  push(workspaceId: string, target?: GitTarget): Promise<GitPushResult>;
  discard(workspaceId: string, path: string, target?: GitTarget): Promise<void>;
  revert(workspaceId: string, hash: string, target?: GitTarget): Promise<void>;
  cherryPick(workspaceId: string, hash: string, target?: GitTarget): Promise<void>;
  switchBranch(workspaceId: string, branch: string, target?: GitTarget): Promise<GitSwitchResult>;
  createBranch(workspaceId: string, name: string, target?: GitTarget): Promise<GitSwitchResult>;
  addWorktree(
    workspaceId: string,
    name: string,
    baseRef?: string,
    target?: GitTarget
  ): Promise<GitWorktreeAddResult>;
  removeWorktree(
    workspaceId: string,
    worktreePath: string,
    options?: { readonly acceptLosses?: readonly GitRemovalLoss[]; readonly deleteBranch?: boolean },
    target?: GitTarget
  ): Promise<GitWorktreeRemoveResult>;
  config(workspaceId: string): Promise<GitFeatureConfig>;
  /** Saves whether the diff viewer masks secrets. */
  setRedaction(workspaceId: string, redactDiff: boolean): Promise<unknown>;
  /** Saves a partial set of the view options and answers all six. */
  setViewOptions(workspaceId: string, patch: Partial<GitViewOptions>): Promise<GitViewOptions>;
  suggestInfo(workspaceId: string): Promise<GitSuggestInfo>;
  suggest(
    workspaceId: string,
    target?: GitTarget,
    selection?: GitCommitSelection
  ): Promise<GitMessageSuggestion>;
  /** Where the branch stands against GitHub; `base` absent uses the default branch of the repository. */
  pullRequest(workspaceId: string, base?: string, target?: GitTarget): Promise<GitPullRequestView>;
  /** Pushes the confirmed commit and creates the pull request, answering a code when refused. */
  createPullRequest(
    workspaceId: string,
    request: GitPullRequestRequest,
    target?: GitTarget
  ): Promise<GitPullRequestCreateResult>;
  /** Asks the model of the commit messages for the title and description of the pull request. */
  suggestPullRequest(
    workspaceId: string,
    request: GitPullRequestSuggestRequest,
    target?: GitTarget
  ): Promise<GitPullRequestSuggestion>;
  /** Absolute address of one workspace file, loadable without the token. */
  preview(workspaceId: string, path: string): Promise<string>;
  history(sessionId: string, after: number): Promise<GitHistoryPage>;
}

/** Application-wide transport of the git screens; optional. */
export const GIT_TRANSPORT = new InjectionToken<IGitTransport>("GIT_TRANSPORT");

/**
 * @description Provides an application-wide git transport
 * @param {Type<IGitTransport>} clazz - injectable implementation.
 * @returns {Provider} the provider of {@link GIT_TRANSPORT}.
 */
export function provideGitTransport(clazz: Type<IGitTransport>): Provider {
  return { provide: GIT_TRANSPORT, useClass: clazz };
}
