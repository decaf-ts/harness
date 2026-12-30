import "reflect-metadata";
import { Controller, Get, Param, Post, Req } from "@nestjs/common";
import { DecafRequestContext } from "@decaf-ts/for-nest";
import { Service } from "@decaf-ts/core";
import type {
  GitBranchChanges,
  GitBranchesView,
  GitDiffResult,
  GitFeatureConfig,
  GitFileResult,
  GitGraphResult,
  GitLogEntry,
  GitMessageSuggestion,
  GitPreviewAddress,
  GitPullRequestCreateResult,
  GitPullRequestSuggestion,
  GitPullRequestView,
  GitPushResult,
  GitPushState,
  GitShowResult,
  GitStatusResult,
  GitSuggestInfo,
  GitSwitchResult,
  GitViewOptions,
  GitWorktreeAddResult,
  GitWorktreeList,
  GitWorktreeRemoveResult,
  WorkspaceFilesGitBlame,
  WorkspaceFilesGitLines,
  WorkspaceFilesGitStatus,
} from "../../shared/contracts.js";
import { removalLosses } from "../../shared/contracts.js";
import { GitForbiddenError, GitValidationError } from "../../shared/errors.js";
import type { GitRepositoryService } from "../services/GitRepositoryService.js";
import type { GitBranchService } from "../services/GitBranchService.js";
import type { GitCommitMessageService } from "../services/GitCommitMessageService.js";
import type { GitPullRequestService } from "../services/GitPullRequestService.js";
import type { GitPreviewService } from "./git-preview.route.js";
import type { GitSettingsService } from "../services/GitSettingsService.js";
import { decideLocalOnlyAccess } from "../workspace-gate.js";
import { worktreesHome } from "../worktree-home.js";

interface PeerRequest {
  readonly socket?: { readonly remoteAddress?: string };
  readonly params?: Record<string, string>;
  readonly query?: Record<string, unknown>;
  readonly body?: unknown;
}

function repository(): GitRepositoryService {
  return Service.get<GitRepositoryService>("harness-git-repository");
}

function settings(): GitSettingsService {
  return Service.get<GitSettingsService>("harness-git-settings");
}

function branches(): GitBranchService {
  return Service.get<GitBranchService>("harness-git-branch");
}

function messages(): GitCommitMessageService {
  return Service.get<GitCommitMessageService>("harness-git-message");
}

function pullRequests(): GitPullRequestService {
  return Service.get<GitPullRequestService>("harness-git-pull-request");
}

function optionalString(value: unknown, field: string): string | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== "string" || value === "") {
    throw new GitValidationError(`${field} must be a non-empty string`);
  }
  return value;
}

function requiredString(value: unknown, field: string): string {
  const text = optionalString(value, field);
  if (text === undefined) throw new GitValidationError(`${field} is required`);
  return text;
}

function optionalNumber(value: unknown, field: string): number | undefined {
  if (value === undefined || value === "") return undefined;
  if (typeof value === "number") return value;
  if (typeof value === "string" && /^-?\d+$/.test(value.trim())) {
    return Number(value.trim());
  }
  throw new GitValidationError(`${field} must be an integer`);
}

function flag(value: unknown): boolean {
  return value === true || value === "true" || value === "1";
}

function requireLocal(request?: PeerRequest): void {
  const access = decideLocalOnlyAccess(request?.socket?.remoteAddress);
  if (!access.allowed) {
    throw new GitForbiddenError(
      access.reason ?? "Git changes are only allowed from the local machine"
    );
  }
}

function objectBody(request?: PeerRequest): Record<string, unknown> {
  const body = request?.body;
  if (body === undefined || body === null) return {};
  if (typeof body !== "object" || Array.isArray(body)) {
    throw new GitValidationError("The request body must be a JSON object");
  }
  return body as Record<string, unknown>;
}

function targetOf(query: Record<string, unknown>): {
  repo?: string;
  worktree?: string;
} {
  return {
    repo: optionalString(query.repo, "repo"),
    worktree: optionalString(query.worktree, "worktree"),
  };
}

/**
 * @description REST surface of the git plugin under a workspace
 * @summary Mounted at `/workspaces/:workspaceId/git` while the git plugin is
 * enabled; every route answers `404` while it is off or for an unknown
 * workspace. Read routes follow the REST authentication rule; change routes
 * additionally require a loopback peer and check it before any lookup.
 * @class GitController
 * @category Plugins
 */
@Controller("workspaces/:workspaceId/git")
export class GitController {
  static readonly description =
    "Serves the git routes of a workspace: status, diffs, marks, branches, worktrees, commit messages and the preview address.";

  constructor(private readonly context: DecafRequestContext) {}

  /**
   * @description Working-tree status of the selected checkout
   * @param {string} workspaceId - registered workspace id.
   * @param {PeerRequest} request - request carrying the optional selectors.
   * @return {Promise<GitStatusResult>} status, entries and line counts.
   * @method
   */
  @Get("status")
  status(
    @Param("workspaceId") workspaceId: string,
    @Req() request?: PeerRequest
  ): Promise<GitStatusResult> {
    const query = request?.query ?? {};
    return repository().status(workspaceId, targetOf(query), this.context);
  }

  /**
   * @description Git marks of the workspace files plugin
   * @param {string} workspaceId - registered workspace id.
   * @return {Promise<WorkspaceFilesGitStatus>} workspace-relative marks.
   * @method
   */
  @Get("marks")
  marks(@Param("workspaceId") workspaceId: string): Promise<WorkspaceFilesGitStatus> {
    return repository().marks(workspaceId, this.context);
  }

  /**
   * @description Changed line kinds of one workspace file
   * @param {string} workspaceId - registered workspace id.
   * @param {PeerRequest} request - query carrying `path`.
   * @return {Promise<WorkspaceFilesGitLines>} line kinds.
   * @method
   */
  @Get("lines")
  lines(
    @Param("workspaceId") workspaceId: string,
    @Req() request?: PeerRequest
  ): Promise<WorkspaceFilesGitLines> {
    const query = request?.query ?? {};
    return repository().lines(
      workspaceId,
      requiredString(query.path, "path"),
      this.context
    );
  }

  /**
   * @description Blame of one line of a workspace file
   * @param {string} workspaceId - registered workspace id.
   * @param {PeerRequest} request - query carrying `path` and `line`.
   * @return {Promise<WorkspaceFilesGitBlame | null>} the blame row, or null.
   * @method
   */
  @Get("blame")
  blame(
    @Param("workspaceId") workspaceId: string,
    @Req() request?: PeerRequest
  ): Promise<WorkspaceFilesGitBlame | null> {
    const query = request?.query ?? {};
    const line = optionalNumber(query.line, "line");
    return repository().blame(
      workspaceId,
      requiredString(query.path, "path"),
      line,
      this.context
    );
  }

  /**
   * @description Unified diff of the worktree or the index, optionally from a base revision
   * @param {string} workspaceId - registered workspace id.
   * @param {PeerRequest} request - query carrying `path`, `staged`, `base`, `from`, `whitespace`, `repo` and `worktree`.
   * @return {Promise<GitDiffResult>} the patch text.
   * @method
   */
  @Get("diff")
  diff(
    @Param("workspaceId") workspaceId: string,
    @Req() request?: PeerRequest
  ): Promise<GitDiffResult> {
    const query = request?.query ?? {};
    const path = optionalString(query.path, "path");
    const base = optionalString(query.base, "base");
    const from = optionalString(query.from, "from");
    return repository().diff(
      workspaceId,
      path,
      flag(query.staged),
      {
        ...targetOf(query),
        ...(base !== undefined ? { base } : {}),
        ...(from !== undefined ? { from } : {}),
        ignoreWhitespace: query.whitespace === "ignore",
      },
      this.context
    );
  }

  /**
   * @description Patch of one commit
   * @param {string} workspaceId - registered workspace id.
   * @param {PeerRequest} request - query carrying `hash`, `whitespace`, `repo` and `worktree`.
   * @return {Promise<GitDiffResult>} the patch text.
   * @method
   */
  @Get("commit-diff")
  commitDiff(
    @Param("workspaceId") workspaceId: string,
    @Req() request?: PeerRequest
  ): Promise<GitDiffResult> {
    const query = request?.query ?? {};
    return repository().commitDiff(
      workspaceId,
      requiredString(query.hash, "hash"),
      { ...targetOf(query), ignoreWhitespace: query.whitespace === "ignore" },
      this.context
    );
  }

  /**
   * @description Files that differ between the merge-base with the base branch and the worktree
   * @param {string} workspaceId - registered workspace id.
   * @param {PeerRequest} request - query carrying optional `repo` and `worktree`.
   * @return {Promise<GitBranchChanges>} base, entries, truncated flag and commit count.
   * @method
   */
  @Get("branch-changes")
  branchChanges(
    @Param("workspaceId") workspaceId: string,
    @Req() request?: PeerRequest
  ): Promise<GitBranchChanges> {
    const query = request?.query ?? {};
    return repository().branchChanges(workspaceId, targetOf(query), this.context);
  }

  /**
   * @description Content of one file at a revision
   * @param {string} workspaceId - registered workspace id.
   * @param {PeerRequest} request - query carrying `rev`, `path`, `repo` and `worktree`.
   * @return {Promise<GitShowResult>} the content, or null when absent.
   * @method
   */
  @Get("show")
  show(
    @Param("workspaceId") workspaceId: string,
    @Req() request?: PeerRequest
  ): Promise<GitShowResult> {
    const query = request?.query ?? {};
    return repository().show(
      workspaceId,
      requiredString(query.rev, "rev"),
      requiredString(query.path, "path"),
      targetOf(query),
      this.context
    );
  }

  /**
   * @description Read one file of the selected checkout
   * @param {string} workspaceId - registered workspace id.
   * @param {PeerRequest} request - query carrying `path`, `repo` and `worktree`.
   * @return {Promise<GitFileResult>} text, binary or too-large.
   * @method
   */
  @Get("file")
  file(
    @Param("workspaceId") workspaceId: string,
    @Req() request?: PeerRequest
  ): Promise<GitFileResult> {
    const query = request?.query ?? {};
    return repository().file(
      workspaceId,
      requiredString(query.path, "path"),
      targetOf(query),
      this.context
    );
  }

  /**
   * @description Local branch list with the current branch marked
   * @param {string} workspaceId - registered workspace id.
   * @param {PeerRequest} request - query carrying `repo` and `worktree`.
   * @return {Promise<GitBranchesView | null>} the view, or null outside a repository.
   * @method
   */
  @Get("branches")
  branches(
    @Param("workspaceId") workspaceId: string,
    @Req() request?: PeerRequest
  ): Promise<GitBranchesView | null> {
    const query = request?.query ?? {};
    return repository().branches(workspaceId, targetOf(query), this.context);
  }

  /**
   * @description Recent commit history, lazily pageable
   * @param {string} workspaceId - registered workspace id.
   * @param {PeerRequest} request - query carrying `count`, `skip`, `repo` and `worktree`.
   * @return {Promise<GitLogEntry[]>} the rows newest first.
   * @method
   */
  @Get("log")
  log(
    @Param("workspaceId") workspaceId: string,
    @Req() request?: PeerRequest
  ): Promise<GitLogEntry[]> {
    const query = request?.query ?? {};
    return repository().logEntries(
      workspaceId,
      query.count,
      query.skip,
      targetOf(query),
      this.context
    );
  }

  /**
   * @description Bounded, read-only commit topology
   * @param {string} workspaceId - registered workspace id.
   * @param {PeerRequest} request - query carrying `count`, `branch`, `repo` and `worktree`.
   * @return {Promise<GitGraphResult>} the graph page.
   * @method
   */
  @Get("graph")
  graph(
    @Param("workspaceId") workspaceId: string,
    @Req() request?: PeerRequest
  ): Promise<GitGraphResult> {
    const query = request?.query ?? {};
    return repository().graph(
      workspaceId,
      query.count,
      query.branch,
      targetOf(query),
      this.context
    );
  }

  /**
   * @description All linked checkouts of the repository
   * @param {string} workspaceId - registered workspace id.
   * @param {PeerRequest} request - query carrying `repo` and `worktree`.
   * @return {Promise<GitWorktreeList>} the checkout list.
   * @method
   */
  @Get("worktrees")
  worktrees(
    @Param("workspaceId") workspaceId: string,
    @Req() request?: PeerRequest
  ): Promise<GitWorktreeList> {
    const query = request?.query ?? {};
    return repository().worktrees(workspaceId, targetOf(query), this.context);
  }

  /**
   * @description Effective feature configuration and managed worktree home
   * @param {string} workspaceId - registered workspace id.
   * @return {Promise<GitFeatureConfig>} auto-isolation flags, worktree home and diff masking.
   * @method
   */
  @Get("config")
  async config(@Param("workspaceId") workspaceId: string): Promise<GitFeatureConfig> {
    const live = await settings().get(this.context);
    const root = await repository()
      .repositoryRoot(workspaceId, {}, this.context)
      .catch(() => null);
    return {
      autoIsolate: live.autoIsolate,
      autoBaseline: live.autoBaseline,
      worktreesHome: worktreesHome(root ?? undefined, live.worktreesPath),
      redactDiff: await settings().redactDiff(this.context),
      ...(await settings().viewOptions(this.context)),
    };
  }

  /**
   * @description Save a partial change of the Changes tab view options
   * @param {string} workspaceId - registered workspace id.
   * @param {PeerRequest} request - body carrying any of the six view fields.
   * @return {Promise<GitViewOptions>} the six fields after the change.
   * @method
   */
  @Post("view-options")
  async viewOptions(
    @Param("workspaceId") workspaceId: string,
    @Req() request?: PeerRequest
  ): Promise<GitViewOptions> {
    requireLocal(request);
    await repository().repositoryRoot(workspaceId, {}, this.context);
    return settings().setViewOptions(objectBody(request), this.context);
  }

  /**
   * @description Save whether the diff viewer masks secrets
   * @param {string} workspaceId - registered workspace id.
   * @param {PeerRequest} request - body carrying the `redactDiff` boolean.
   * @return {Promise<{ redactDiff: boolean }>} the saved choice.
   * @method
   */
  @Post("redaction")
  async redaction(
    @Param("workspaceId") workspaceId: string,
    @Req() request?: PeerRequest
  ): Promise<{ redactDiff: boolean }> {
    requireLocal(request);
    const { redactDiff } = objectBody(request);
    if (typeof redactDiff !== "boolean") {
      throw new GitValidationError("redactDiff must be a boolean");
    }
    return { redactDiff: await settings().setRedactDiff(redactDiff, this.context) };
  }

  /**
   * @description Stage one path or every change
   * @param {string} workspaceId - registered workspace id.
   * @param {PeerRequest} request - body carrying optional `path`, `repo` and `worktree`.
   * @return {Promise<{ ok: true }>} acknowledgement.
   * @method
   */
  @Post("stage")
  async stage(
    @Param("workspaceId") workspaceId: string,
    @Req() request?: PeerRequest
  ): Promise<{ ok: true }> {
    requireLocal(request);
    const body = objectBody(request);
    await repository().stage(
      workspaceId,
      body.path,
      targetOf(body),
      this.context
    );
    return { ok: true };
  }

  /**
   * @description Unstage one path or every change
   * @param {string} workspaceId - registered workspace id.
   * @param {PeerRequest} request - body carrying optional `path`, `repo` and `worktree`.
   * @return {Promise<{ ok: true }>} acknowledgement.
   * @method
   */
  @Post("unstage")
  async unstage(
    @Param("workspaceId") workspaceId: string,
    @Req() request?: PeerRequest
  ): Promise<{ ok: true }> {
    requireLocal(request);
    const body = objectBody(request);
    await repository().unstage(
      workspaceId,
      body.path,
      targetOf(body),
      this.context
    );
    return { ok: true };
  }

  /**
   * @description Commit the staged changes, every change or exactly the chosen paths
   * @param {string} workspaceId - registered workspace id.
   * @param {PeerRequest} request - body carrying `message`, optional `includeUnstaged`, `paths`, `repo` and `worktree`.
   * @return {Promise<{ ok: true }>} acknowledgement.
   * @method
   */
  @Post("commit")
  async commit(
    @Param("workspaceId") workspaceId: string,
    @Req() request?: PeerRequest
  ): Promise<{ ok: true }> {
    requireLocal(request);
    const body = objectBody(request);
    await repository().commit(
      workspaceId,
      body.message,
      {
        ...targetOf(body),
        ...(body.includeUnstaged !== undefined
          ? { includeUnstaged: body.includeUnstaged as boolean }
          : {}),
        ...(body.paths !== undefined ? { paths: body.paths as string[] } : {}),
      },
      this.context
    );
    return { ok: true };
  }

  /**
   * @description Push the current branch to its push remote
   * @param {string} workspaceId - registered workspace id.
   * @param {PeerRequest} request - body carrying optional `repo` and `worktree`.
   * @return {Promise<GitPushResult>} success or a stable refusal code.
   * @method
   */
  @Post("push")
  async push(
    @Param("workspaceId") workspaceId: string,
    @Req() request?: PeerRequest
  ): Promise<GitPushResult> {
    requireLocal(request);
    const body = objectBody(request);
    return repository().push(workspaceId, targetOf(body), this.context);
  }

  /**
   * @description Where the branch stands for pushing
   * @param {string} workspaceId - registered workspace id.
   * @param {PeerRequest} request - query carrying optional `repo` and `worktree`.
   * @return {Promise<GitPushState>} branch, remote, upstream, ahead and a blocking code.
   * @method
   */
  @Get("push")
  pushState(
    @Param("workspaceId") workspaceId: string,
    @Req() request?: PeerRequest
  ): Promise<GitPushState> {
    const query = request?.query ?? {};
    return repository().pushState(workspaceId, targetOf(query), this.context);
  }

  /**
   * @description Discard the worktree changes of one path
   * @param {string} workspaceId - registered workspace id.
   * @param {PeerRequest} request - body carrying `path`, `repo` and `worktree`.
   * @return {Promise<{ ok: true }>} acknowledgement.
   * @method
   */
  @Post("discard")
  async discard(
    @Param("workspaceId") workspaceId: string,
    @Req() request?: PeerRequest
  ): Promise<{ ok: true }> {
    requireLocal(request);
    const body = objectBody(request);
    await repository().discard(
      workspaceId,
      body.path,
      targetOf(body),
      this.context
    );
    return { ok: true };
  }

  /**
   * @description Revert one commit onto the current branch
   * @param {string} workspaceId - registered workspace id.
   * @param {PeerRequest} request - body carrying `hash`, `repo` and `worktree`.
   * @return {Promise<{ ok: true }>} acknowledgement.
   * @method
   */
  @Post("revert")
  async revert(
    @Param("workspaceId") workspaceId: string,
    @Req() request?: PeerRequest
  ): Promise<{ ok: true }> {
    requireLocal(request);
    const body = objectBody(request);
    await repository().revert(
      workspaceId,
      body.hash,
      targetOf(body),
      this.context
    );
    return { ok: true };
  }

  /**
   * @description Cherry-pick one commit onto the current branch
   * @param {string} workspaceId - registered workspace id.
   * @param {PeerRequest} request - body carrying `hash`, `repo` and `worktree`.
   * @return {Promise<{ ok: true }>} acknowledgement.
   * @method
   */
  @Post("cherry-pick")
  async cherryPick(
    @Param("workspaceId") workspaceId: string,
    @Req() request?: PeerRequest
  ): Promise<{ ok: true }> {
    requireLocal(request);
    const body = objectBody(request);
    await repository().cherryPick(
      workspaceId,
      body.hash,
      targetOf(body),
      this.context
    );
    return { ok: true };
  }

  /**
   * @description Switch the checked-out branch through the guarded switch
   * @param {string} workspaceId - registered workspace id.
   * @param {PeerRequest} request - body carrying `branch`, `repo` and `worktree`.
   * @return {Promise<GitSwitchResult>} success with the branch or the refusal.
   * @method
   */
  @Post("switch")
  async switchBranch(
    @Param("workspaceId") workspaceId: string,
    @Req() request?: PeerRequest
  ): Promise<GitSwitchResult> {
    requireLocal(request);
    const body = objectBody(request);
    return branches().switchBranch(
      workspaceId,
      requiredString(body.branch, "branch"),
      targetOf(body),
      this.context
    );
  }

  /**
   * @description Create a branch from the current HEAD and switch to it
   * @param {string} workspaceId - registered workspace id.
   * @param {PeerRequest} request - body carrying `name`, `repo` and `worktree`.
   * @return {Promise<GitSwitchResult>} success with the branch or the refusal.
   * @method
   */
  @Post("create-branch")
  async createBranch(
    @Param("workspaceId") workspaceId: string,
    @Req() request?: PeerRequest
  ): Promise<GitSwitchResult> {
    requireLocal(request);
    const body = objectBody(request);
    return branches().createBranch(
      workspaceId,
      requiredString(body.name, "name"),
      targetOf(body),
      this.context
    );
  }

  /**
   * @description Create a managed worktree on a new `wt/<name>` branch
   * @param {string} workspaceId - registered workspace id.
   * @param {PeerRequest} request - body carrying `name`, optional `baseRef`, `repo` and `worktree`.
   * @return {Promise<GitWorktreeAddResult>} the created worktree or the refusal.
   * @method
   */
  @Post("worktree-add")
  async addWorktree(
    @Param("workspaceId") workspaceId: string,
    @Req() request?: PeerRequest
  ): Promise<GitWorktreeAddResult> {
    requireLocal(request);
    const body = objectBody(request);
    const name = requiredString(body.name, "name");
    const baseRef =
      body.baseRef === undefined
        ? undefined
        : typeof body.baseRef === "string"
          ? body.baseRef
          : (() => {
              throw new GitValidationError("baseRef must be a string");
            })();
    return branches().addWorktree(
      workspaceId,
      name,
      baseRef,
      targetOf(body),
      this.context
    );
  }

  /**
   * @description Remove a managed worktree
   * @param {string} workspaceId - registered workspace id.
   * @param {PeerRequest} request - body carrying `worktreePath`, optional `acceptLosses` and `deleteBranch`, `repo` and `worktree`. A `force` flag is ignored.
   * @return {Promise<GitWorktreeRemoveResult>} success or the refusal.
   * @method
   */
  @Post("worktree-remove")
  async removeWorktree(
    @Param("workspaceId") workspaceId: string,
    @Req() request?: PeerRequest
  ): Promise<GitWorktreeRemoveResult> {
    requireLocal(request);
    const body = objectBody(request);
    return branches().removeWorktree(
      workspaceId,
      requiredString(body.worktreePath, "worktreePath"),
      { acceptLosses: removalLosses(body.acceptLosses), deleteBranch: body.deleteBranch === true },
      targetOf(body),
      this.context
    );
  }

  /**
   * @description Report whether commit message generation is enabled and available
   * @param {string} workspaceId - registered workspace id.
   * @return {Promise<GitSuggestInfo>} enabled and available flags.
   * @method
   */
  @Get("suggest")
  suggestInfo(@Param("workspaceId") workspaceId: string): Promise<GitSuggestInfo> {
    void workspaceId;
    return messages().info(this.context);
  }

  /**
   * @description Generate one commit message from the changes that would be committed
   * @param {string} workspaceId - registered workspace id.
   * @param {PeerRequest} request - body carrying optional `includeUnstaged`, `paths`, `repo` and `worktree`.
   * @return {Promise<GitMessageSuggestion>} the message and the model used.
   * @method
   */
  @Post("suggest")
  async suggest(
    @Param("workspaceId") workspaceId: string,
    @Req() request?: PeerRequest
  ): Promise<GitMessageSuggestion> {
    requireLocal(request);
    const body = objectBody(request);
    return messages().suggest(
      workspaceId,
      {
        ...targetOf(body),
        ...(body.includeUnstaged !== undefined
          ? { includeUnstaged: body.includeUnstaged as boolean }
          : {}),
        ...(body.paths !== undefined ? { paths: body.paths as string[] } : {}),
      },
      this.context
    );
  }

  /**
   * @description Where the branch stands against GitHub, for the pull-request box
   * @param {string} workspaceId - registered workspace id.
   * @param {PeerRequest} request - query carrying optional `base`, `repo` and `worktree`.
   * @return {Promise<GitPullRequestView>} the view, with at most one blocking code.
   * @method
   */
  @Get("pull-request")
  pullRequest(
    @Param("workspaceId") workspaceId: string,
    @Req() request?: PeerRequest
  ): Promise<GitPullRequestView> {
    requireLocal(request);
    const query = request?.query ?? {};
    const base = optionalString(query.base, "base");
    return pullRequests().view(
      workspaceId,
      { ...(base !== undefined ? { base } : {}), ...targetOf(query) },
      this.context
    );
  }

  /**
   * @description Push the confirmed commit and create its pull request
   * @param {string} workspaceId - registered workspace id.
   * @param {PeerRequest} request - body carrying the confirmed fields plus optional `repo` and `worktree`.
   * @return {Promise<GitPullRequestCreateResult>} the created pull request or a refusal code.
   * @method
   */
  @Post("pull-request")
  createPullRequest(
    @Param("workspaceId") workspaceId: string,
    @Req() request?: PeerRequest
  ): Promise<GitPullRequestCreateResult> {
    requireLocal(request);
    const body = objectBody(request);
    return pullRequests().create(
      workspaceId,
      body,
      targetOf(body),
      this.context
    );
  }

  /**
   * @description Suggest a title and description for the pull request
   * @param {string} workspaceId - registered workspace id.
   * @param {PeerRequest} request - body carrying `from`, `head`, optional `description`, `repo` and `worktree`.
   * @return {Promise<GitPullRequestSuggestion>} the split texts and the model used.
   * @method
   */
  @Post("pull-request/suggest")
  suggestPullRequest(
    @Param("workspaceId") workspaceId: string,
    @Req() request?: PeerRequest
  ): Promise<GitPullRequestSuggestion> {
    requireLocal(request);
    const body = objectBody(request);
    const from = requiredString(body.from, "from");
    const head = requiredString(body.head, "head");
    const description = body.description;
    if (description !== undefined && typeof description !== "string") {
      throw new GitValidationError("description must be a string");
    }
    return messages().suggestPullRequest(
      workspaceId,
      { from, head, description: (description as string | undefined) ?? "" },
      targetOf(body),
      this.context
    );
  }

  /**
   * @description Issue the preview address of one workspace file
   * @param {string} workspaceId - registered workspace id.
   * @param {PeerRequest} request - query carrying `path`.
   * @return {Promise<GitPreviewAddress>} the address of the file.
   * @method
   */
  @Get("preview")
  preview(
    @Param("workspaceId") workspaceId: string,
    @Req() request?: PeerRequest
  ): Promise<GitPreviewAddress> {
    const query = request?.query ?? {};
    return Service.get<GitPreviewService>("harness-git-preview").issue(
      workspaceId,
      requiredString(query.path, "path"),
      this.context
    );
  }
}
