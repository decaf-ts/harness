/**
 * @module harness-git/ui/transport/git.client
 * @description Default HTTP client of the git screens.
 * @summary Calls `/workspaces/:workspaceId/git/*` and the session history route with the bearer
 * token when there is one. A refused request throws {@link GitPluginError} with the server text.
 */
import { failureReason } from "@decaf-ts/harness-plugin-sdk/utils";
import {
  type GitBranchChanges,
  type GitCommitSelection,
  type GitPushResult,
  type GitPushState,
  type GitViewOptions,
  type GitRemovalLoss,
  GitPluginError,
  type GitBranchesView,
  type GitDiffResult,
  type GitFeatureConfig,
  type GitFileResult,
  type GitGraphResult,
  type GitLogEntry,
  type GitMessageSuggestion,
  type GitPreviewAddress,
  type GitPullRequestCreateResult,
  type GitPullRequestRequest,
  type GitPullRequestSuggestRequest,
  type GitPullRequestSuggestion,
  type GitPullRequestView,
  type GitShowResult,
  type GitStatusResult,
  type GitSuggestInfo,
  type GitSwitchResult,
  type GitWorktreeAddResult,
  type GitWorktreeList,
  type GitWorktreeRemoveResult,
} from "../../shared/index";
import type { GitDiffQuery, GitHistoryPage, GitTarget, IGitTransport } from "./git.transport";

/** Options of {@link GitClient}. */
export interface IGitClientOptions {
  /** Bearer token; no `Authorization` header when absent. */
  token?: string;
  /** Fetch implementation; defaults to the global `fetch`. */
  fetchImpl?: typeof fetch;
}

type Query = Readonly<Record<string, string | number | boolean | undefined>>;

/**
 * @description HTTP implementation of {@link IGitTransport}
 * @param {string} baseUrl - harness server base URL; empty means same origin.
 * @param {IGitClientOptions} [options] - token and fetch override.
 * @class GitClient
 */
export class GitClient implements IGitTransport {
  constructor(
    private readonly baseUrl: string,
    private readonly options: IGitClientOptions = {}
  ) {}

  status(workspaceId: string, target?: GitTarget): Promise<GitStatusResult> {
    return this.get(workspaceId, "status", target);
  }

  worktrees(workspaceId: string, target?: GitTarget): Promise<GitWorktreeList> {
    return this.get(workspaceId, "worktrees", target);
  }

  branches(workspaceId: string, target?: GitTarget): Promise<GitBranchesView | null> {
    return this.get(workspaceId, "branches", target);
  }

  branchChanges(workspaceId: string, target?: GitTarget): Promise<GitBranchChanges> {
    return this.get(workspaceId, "branch-changes", target);
  }

  log(
    workspaceId: string,
    count: number,
    skip: number,
    target?: GitTarget
  ): Promise<GitLogEntry[]> {
    return this.get(workspaceId, "log", target, { count, skip });
  }

  graph(
    workspaceId: string,
    count: number,
    branch?: string,
    target?: GitTarget
  ): Promise<GitGraphResult> {
    return this.get(workspaceId, "graph", target, { count, branch });
  }

  diff(
    workspaceId: string,
    path: string | undefined,
    staged: boolean,
    target?: GitTarget,
    query?: GitDiffQuery
  ): Promise<GitDiffResult> {
    return this.get(workspaceId, "diff", target, {
      path,
      staged: staged || undefined,
      base: query?.base,
      from: query?.from,
      whitespace: query?.ignoreWhitespace ? "ignore" : undefined,
    });
  }

  commitDiff(
    workspaceId: string,
    hash: string,
    target?: GitTarget,
    query?: Pick<GitDiffQuery, "ignoreWhitespace">
  ): Promise<GitDiffResult> {
    return this.get(workspaceId, "commit-diff", target, {
      hash,
      whitespace: query?.ignoreWhitespace ? "ignore" : undefined,
    });
  }

  show(
    workspaceId: string,
    rev: string,
    path: string,
    target?: GitTarget
  ): Promise<GitShowResult> {
    return this.get(workspaceId, "show", target, { rev, path });
  }

  file(workspaceId: string, path: string, target?: GitTarget): Promise<GitFileResult> {
    return this.get(workspaceId, "file", target, { path });
  }

  stage(workspaceId: string, path?: string, target?: GitTarget): Promise<void> {
    return this.post(workspaceId, "stage", { path }, target);
  }

  unstage(workspaceId: string, path?: string, target?: GitTarget): Promise<void> {
    return this.post(workspaceId, "unstage", { path }, target);
  }

  commit(
    workspaceId: string,
    message: string,
    target?: GitTarget,
    selection?: GitCommitSelection
  ): Promise<void> {
    return this.post(workspaceId, "commit", { message, ...selection }, target);
  }

  pushState(workspaceId: string, target?: GitTarget): Promise<GitPushState> {
    return this.get(workspaceId, "push", target);
  }

  push(workspaceId: string, target?: GitTarget): Promise<GitPushResult> {
    return this.post(workspaceId, "push", {}, target);
  }

  discard(workspaceId: string, path: string, target?: GitTarget): Promise<void> {
    return this.post(workspaceId, "discard", { path }, target);
  }

  revert(workspaceId: string, hash: string, target?: GitTarget): Promise<void> {
    return this.post(workspaceId, "revert", { hash }, target);
  }

  cherryPick(workspaceId: string, hash: string, target?: GitTarget): Promise<void> {
    return this.post(workspaceId, "cherry-pick", { hash }, target);
  }

  switchBranch(
    workspaceId: string,
    branch: string,
    target?: GitTarget
  ): Promise<GitSwitchResult> {
    return this.post(workspaceId, "switch", { branch }, target);
  }

  createBranch(workspaceId: string, name: string, target?: GitTarget): Promise<GitSwitchResult> {
    return this.post(workspaceId, "create-branch", { name }, target);
  }

  addWorktree(
    workspaceId: string,
    name: string,
    baseRef?: string,
    target?: GitTarget
  ): Promise<GitWorktreeAddResult> {
    return this.post(
      workspaceId,
      "worktree-add",
      baseRef === undefined ? { name } : { name, baseRef },
      target
    );
  }

  removeWorktree(
    workspaceId: string,
    worktreePath: string,
    options?: { readonly acceptLosses?: readonly GitRemovalLoss[]; readonly deleteBranch?: boolean },
    target?: GitTarget
  ): Promise<GitWorktreeRemoveResult> {
    return this.post(
      workspaceId,
      "worktree-remove",
      {
        worktreePath,
        acceptLosses: options?.acceptLosses ?? [],
        deleteBranch: options?.deleteBranch === true,
      },
      target
    );
  }

  config(workspaceId: string): Promise<GitFeatureConfig> {
    return this.get(workspaceId, "config");
  }

  setRedaction(workspaceId: string, redactDiff: boolean): Promise<unknown> {
    return this.post(workspaceId, "redaction", { redactDiff });
  }

  setViewOptions(workspaceId: string, patch: Partial<GitViewOptions>): Promise<GitViewOptions> {
    return this.post(workspaceId, "view-options", patch);
  }

  suggestInfo(workspaceId: string): Promise<GitSuggestInfo> {
    return this.get(workspaceId, "suggest");
  }

  suggest(
    workspaceId: string,
    target?: GitTarget,
    selection?: GitCommitSelection
  ): Promise<GitMessageSuggestion> {
    return this.post(workspaceId, "suggest", { ...selection }, target);
  }

  pullRequest(
    workspaceId: string,
    base?: string,
    target?: GitTarget
  ): Promise<GitPullRequestView> {
    return this.get(workspaceId, "pull-request", target, { base });
  }

  createPullRequest(
    workspaceId: string,
    request: GitPullRequestRequest,
    target?: GitTarget
  ): Promise<GitPullRequestCreateResult> {
    return this.post(workspaceId, "pull-request", request, target);
  }

  suggestPullRequest(
    workspaceId: string,
    request: GitPullRequestSuggestRequest,
    target?: GitTarget
  ): Promise<GitPullRequestSuggestion> {
    return this.post(workspaceId, "pull-request/suggest", request, target);
  }

  async preview(workspaceId: string, path: string): Promise<string> {
    const { url } = await this.get<GitPreviewAddress>(workspaceId, "preview", undefined, { path });
    return new URL(url, this.baseUrl || globalThis.location?.href).toString();
  }

  history(sessionId: string, after: number): Promise<GitHistoryPage> {
    return this.request(
      `/sessions/${encodeURIComponent(sessionId)}/history?after=${after}&limit=1000`
    );
  }

  private get<T>(
    workspaceId: string,
    verb: string,
    target?: GitTarget,
    query?: Query
  ): Promise<T> {
    return this.request(this.route(workspaceId, verb, { ...query, ...target }));
  }

  private post<T>(
    workspaceId: string,
    verb: string,
    body: object,
    target?: GitTarget
  ): Promise<T> {
    return this.request(this.route(workspaceId, verb, {}), { ...body, ...target });
  }

  private route(workspaceId: string, verb: string, query: Query): string {
    const params = new URLSearchParams();
    for (const [name, value] of Object.entries(query)) {
      if (value !== undefined && value !== "") params.set(name, String(value));
    }
    const text = params.toString();
    return `/workspaces/${encodeURIComponent(workspaceId)}/git/${verb}${text ? `?${text}` : ""}`;
  }

  private async request<T>(route: string, body?: object): Promise<T> {
    const headers: Record<string, string> = {};
    if (this.options.token) headers["Authorization"] = `Bearer ${this.options.token}`;
    if (body) headers["Content-Type"] = "application/json";
    const send = this.options.fetchImpl ?? globalThis.fetch.bind(globalThis);
    const response = await send(`${this.baseUrl}${route}`, {
      method: body ? "POST" : "GET",
      headers,
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    const text = await response.text();
    if (!response.ok) throw new GitPluginError(failureText(text, response.status), "GitPluginError", response.status);
    return (text ? JSON.parse(text) : null) as T;
  }
}

/** The message of an error body, or the status when the body carries none. */
function failureText(text: string, status: number): string {
  try {
    const reason = failureReason(JSON.parse(text));
    if (reason) return reason;
  } catch {
    // Not JSON: the body is the message.
  }
  return text || `HTTP ${status}`;
}
