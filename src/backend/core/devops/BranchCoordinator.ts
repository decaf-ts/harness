/**
 * @description Workspace/branch coordinator for M2 board tasks.
 * @summary Turns a task plus its project into a deterministic branch plan
 * (Jira id when linked, else spec id; base = `Project.defaultBranch`) and
 * creates/checks out that branch inside a per-task workspace repository using
 * the local `@decaf-ts/integrations/devops/git` `GitService`. The git module is
 * imported lazily so this file stays safe to load in the browser bundle.
 *
 * Credentials are never handled here: the caller resolves them through
 * `@decaf-ts/integrations/secrets` and passes a git credential helper (or an
 * `env` map) to {@link BranchCoordinator.ensureBranch}. Error text is redacted
 * of URL userinfo and any supplied secret values before it leaves the module.
 */
import { BranchCoordinationError } from "./errors";
import { deriveBranchName, DEFAULT_BASE_BRANCH, isValidBranchName } from "./branchStrategy";
import { redact } from "./redact";
import { childEnvironment, isolatedEnvironment } from "../tools/childEnvironment";
import type {
  BranchNamingStrategy,
  BranchPlan,
  EnsureBranchRequest,
  EnsureBranchResult,
  PlanTaskBranchInput,
  PlanTaskWorkspaceInput,
  WorkspaceBranchPlan,
} from "./types";

/**
 * @description Options for {@link BranchCoordinator}.
 * @interface BranchCoordinatorConfig
 */
export interface BranchCoordinatorConfig {
  /** Default naming strategy applied when a call omits one. */
  strategy?: BranchNamingStrategy;
  /** Git executable name or path (default `git`). */
  gitBinary?: string;
  /** Per-command timeout in milliseconds. */
  timeoutMs?: number;
}

/** Structural subset of the lazily imported `GitService` used here. */
interface GitServiceLike {
  isRepository(): Promise<boolean>;
  currentBranch(): Promise<string>;
  checkout(ref: string, options?: { create?: boolean }): Promise<unknown>;
  revParse(ref: string): Promise<string>;
  run(
    args: string[],
    options?: { allowFailure?: boolean; timeoutMs?: number }
  ): Promise<{ stdout: string; stderr: string; code: number }>;
}

/** Constructor config accepted by the imported `GitService`. */
interface GitClientConfig {
  cwd: string;
  gitBinary?: string;
  env?: Record<string, string>;
  timeoutMs?: number;
}

/**
 * @description Coordinates task workspace branches.
 * @summary Stateless aside from configuration; safe to construct once and
 * reuse. All git interaction is delegated to `GitService`.
 * @class BranchCoordinator
 * @example
 * ```typescript
 * const coordinator = new BranchCoordinator();
 * const plan = coordinator.planForTask({ task, project, jiraEnabled: true });
 * const result = await coordinator.ensureBranch({
 *   repoPath: plan.workspacePath,
 *   plan,
 * });
 * ```
 */
export class BranchCoordinator {
  private readonly strategy: BranchNamingStrategy;
  private readonly gitBinary?: string;
  private readonly timeoutMs?: number;

  constructor(config: BranchCoordinatorConfig = {}) {
    this.strategy = { ...(config.strategy ?? {}) };
    this.gitBinary = config.gitBinary;
    this.timeoutMs = config.timeoutMs;
  }

  /**
   * @description Build the branch plan for a task.
   * @summary Chooses the base from `Project.defaultBranch` (falling back to the
   * strategy base, then `main`), the identity from the Jira link or spec id,
   * and validates the result. This is the value the backend records when a task
   * transitions to `in_progress`.
   * @param {PlanTaskBranchInput} input - task, project, ids and strategy.
   * @return {BranchPlan} the resolved branch plan.
   * @throws {BranchCoordinationError} `BRANCH_IDENTITY_MISSING`,
   * `BRANCH_NAME_INVALID`, or `BRANCH_BASE_MISSING`.
   * @method planForTask
   * @memberOf BranchCoordinator
   */
  planForTask(input: PlanTaskBranchInput): BranchPlan {
    const { task, project } = input;
    if (!task || typeof task.id !== "string" || !task.id.trim()) {
      throw new BranchCoordinationError(
        "BRANCH_IDENTITY_MISSING",
        "a task with a non-empty id is required to plan a branch"
      );
    }
    const strategy: BranchNamingStrategy = {
      ...this.strategy,
      ...(input.strategy ?? {}),
    };
    const base = this.resolveBase(project?.defaultBranch, strategy.base);

    const explicitJira = input.jiraId?.trim();
    const jiraEnabled =
      input.jiraEnabled ??
      (Boolean(explicitJira) || task.source === "jira");
    const jiraId = jiraEnabled
      ? explicitJira ||
        (task.source === "jira" ? task.externalId : undefined)
      : undefined;
    const specId =
      input.specId?.trim() ||
      (task.source === "jira" ? undefined : task.externalId) ||
      task.id;

    const resolved = deriveBranchName(
      {
        jiraId,
        specId,
        taskId: task.id,
        projectKey: project?.key,
        source: input.source,
        jiraLinked: jiraEnabled,
      },
      strategy
    );

    if (resolved.branch === base) {
      throw new BranchCoordinationError(
        "BRANCH_NAME_INVALID",
        `derived task branch "${resolved.branch}" collides with the base branch; adjust the branchTemplate`
      );
    }

    return {
      ...resolved,
      base,
      projectId: task.projectId ?? project?.id,
      taskId: task.id,
      ...(task.branch ? { existing: task.branch } : {}),
    };
  }

  /**
   * @description Build a workspace-scoped branch plan.
   * @summary Same rules as {@link BranchCoordinator.planForTask} plus the
   * workspace root; the returned value is what the backend persists on the
   * per-task workspace and copies into `Task.branch`.
   * @param {PlanTaskWorkspaceInput} input - task/project/ids and workspace path.
   * @return {WorkspaceBranchPlan} the plan bound to a workspace path.
   * @method planTaskWorkspace
   * @memberOf BranchCoordinator
   */
  planTaskWorkspace(input: PlanTaskWorkspaceInput): WorkspaceBranchPlan {
    const workspacePath = input.workspacePath?.trim();
    if (!workspacePath) {
      throw new BranchCoordinationError(
        "BRANCH_REPO_INVALID",
        "a non-empty workspacePath is required to plan a task workspace branch"
      );
    }
    const plan = this.planForTask(input);
    return { ...plan, workspacePath };
  }

  /**
   * @description Create or check out the planned branch in a git workspace.
   * @summary Verifies the path is a git work tree, validates the branch name
   * with `git check-ref-format`, reuses an existing branch, and otherwise cuts
   * the branch from the project base (local `refs/heads/<base>` or
   * `origin/<base>`). Idempotent: a second call reports `created: false`.
   * @param {EnsureBranchRequest} request - repo path, plan, and git options.
   * @return {Promise<EnsureBranchResult>} the applied branch and evidence.
   * @throws {BranchCoordinationError} with a code + remediation for any failure.
   * @method ensureBranch
   * @memberOf BranchCoordinator
   */
  async ensureBranch(
    request: EnsureBranchRequest
  ): Promise<EnsureBranchResult> {
    const repoPath = request?.repoPath?.trim();
    if (!repoPath) {
      throw new BranchCoordinationError(
        "BRANCH_REPO_INVALID",
        "a non-empty repoPath is required to coordinate a branch"
      );
    }
    const plan = request.plan;
    if (!plan || !isValidBranchName(plan.branch)) {
      throw new BranchCoordinationError(
        "BRANCH_NAME_INVALID",
        `the branch plan is missing a valid git branch name: "${plan?.branch ?? ""}"`
      );
    }
    if (plan.base === plan.branch) {
      throw new BranchCoordinationError(
        "BRANCH_NAME_INVALID",
        "the task branch must differ from its base branch"
      );
    }

    // Values passed through env may be credentials; keep them out of messages.
    const secretValues = Object.values(request.env ?? {});
    let git: GitServiceLike;
    try {
      // Variable specifier keeps the node-only git module out of browser
      // bundles; it is resolved lazily at call time by the server runtime.
      const specifier: string = "@decaf-ts/integrations/devops/git";
      const module = (await import(specifier)) as Record<string, unknown>;
      const Constructor = module.GitService;
      if (typeof Constructor !== "function") {
        throw new BranchCoordinationError(
          "BRANCH_REPO_INVALID",
          `${specifier} does not export GitService`
        );
      }
      git = new (Constructor as new (config: GitClientConfig) => GitServiceLike)({
        cwd: repoPath,
        gitBinary: request.gitBinary ?? this.gitBinary,
        env: isolatedEnvironment(
          childEnvironment((request.env ?? {}) as NodeJS.ProcessEnv)
        ) as Record<string, string>,
        timeoutMs: request.timeoutMs ?? this.timeoutMs,
      });
    } catch (error: unknown) {
      if (error instanceof BranchCoordinationError) throw error;
      throw this.wrap(
        "BRANCH_REPO_INVALID",
        "cannot initialise the git client for the workspace",
        error,
        secretValues
      );
    }

    let isRepo: boolean;
    try {
      isRepo = await git.isRepository();
    } catch (error: unknown) {
      throw this.wrap(
        "BRANCH_REPO_INVALID",
        `"${repoPath}" is not a readable git work tree`,
        error,
        secretValues
      );
    }
    if (!isRepo) {
      throw new BranchCoordinationError(
        "BRANCH_REPO_INVALID",
        `"${repoPath}" is not inside a git work tree`
      );
    }

    try {
      const formatted = await git.run(
        ["check-ref-format", "--branch", plan.branch],
        { allowFailure: true }
      );
      if (formatted.code !== 0) {
        throw new BranchCoordinationError(
          "BRANCH_NAME_INVALID",
          `git rejected the branch name "${plan.branch}": ${redact(
            formatted.stderr.trim(),
            secretValues
          )}`
        );
      }

      let previousBranch: string | undefined;
      try {
        previousBranch = (await git.currentBranch()) || undefined;
      } catch {
        previousBranch = undefined;
      }

      const exists = await this.refExists(git, `refs/heads/${plan.branch}`);
      if (exists) {
        if (previousBranch !== plan.branch) {
          await git.checkout(plan.branch);
        }
        return {
          repoPath,
          branch: plan.branch,
          base: plan.base,
          source: plan.source,
          created: false,
          ...(previousBranch && previousBranch !== plan.branch
            ? { previousBranch }
            : {}),
        };
      }

      const startPoint = await this.resolveStartPoint(git, plan.base);
      await git.run(["checkout", "-b", plan.branch, startPoint]);
      return {
        repoPath,
        branch: plan.branch,
        base: plan.base,
        source: plan.source,
        created: true,
        ...(previousBranch ? { previousBranch } : {}),
        startPoint,
      };
    } catch (error: unknown) {
      if (error instanceof BranchCoordinationError) throw error;
      throw this.wrap(
        "BRANCH_CREATE_FAILED",
        `failed to create or check out branch "${plan.branch}" in "${repoPath}"`,
        error,
        secretValues
      );
    }
  }

  /**
   * @description Plan and materialize a task branch in one call.
   * @param {PlanTaskBranchInput} input - planning input; also carries `repoPath`.
   * @param {string} input.repoPath - the workspace repository path.
   * @return {Promise<object>} `{ plan, result }` — the plan and the applied branch.
   * @method ensureForTask
   * @memberOf BranchCoordinator
   */
  async ensureForTask(
    input: PlanTaskBranchInput & { repoPath: string }
  ): Promise<{ plan: BranchPlan; result: EnsureBranchResult }> {
    const { repoPath, ...planInput } = input;
    const plan = this.planForTask(planInput);
    const result = await this.ensureBranch({ repoPath, plan });
    return { plan, result };
  }

  private resolveBase(
    projectDefault: string | undefined,
    strategyBase: string | undefined
  ): string {
    const base =
      projectDefault?.trim() ||
      strategyBase?.trim() ||
      DEFAULT_BASE_BRANCH;
    if (!isValidBranchName(base)) {
      throw new BranchCoordinationError(
        "BRANCH_BASE_MISSING",
        `the project base branch is not a valid git branch name: "${base}"`
      );
    }
    return base;
  }

  private async refExists(
    git: GitServiceLike,
    ref: string
  ): Promise<boolean> {
    const result = await git.run(
      ["show-ref", "--verify", "--quiet", ref],
      { allowFailure: true }
    );
    return result.code === 0;
  }

  private async resolveStartPoint(
    git: GitServiceLike,
    base: string
  ): Promise<string> {
    if (await this.refExists(git, `refs/heads/${base}`)) {
      return `refs/heads/${base}`;
    }
    if (await this.refExists(git, `refs/remotes/origin/${base}`)) {
      return `origin/${base}`;
    }
    throw new BranchCoordinationError(
      "BRANCH_BASE_MISSING",
      `base branch "${base}" was not found locally or at origin/${base}`
    );
  }

  private wrap(
    code:
      | "BRANCH_REPO_INVALID"
      | "BRANCH_CREATE_FAILED",
    context: string,
    error: unknown,
    secrets: string[]
  ): BranchCoordinationError {
    const detail =
      error instanceof Error ? error.message : String(error);
    return new BranchCoordinationError(
      code,
      `${context}: ${redact(detail, secrets)}`
    );
  }
}
