/**
 * @module harness/core/devops
 * @description Branch coordination types for the M2 board/project/workspace
 * surface.
 * @summary Describes how a deterministic task branch name is derived (Jira id
 * when linked, otherwise the spec id), how the base branch is chosen from
 * `Project.defaultBranch`, and the plan/result shapes exchanged with the git
 * creation step. The concrete git work is delegated to
 * `@decaf-ts/integrations/devops/git`; nothing here spawns a process.
 */

/**
 * @description Origin of the identifier a branch is named after.
 * @typedef {('jira'|'spec')} BranchIdentitySource
 */
export type BranchIdentitySource = "jira" | "spec";

/**
 * @description How a task branch name is rendered.
 * @summary `template` supports the placeholders `{id}`, `{jiraId}`,
 * `{specId}`, `{taskId}` and `{projectKey}`; `{id}` resolves to the chosen
 * identity (Jira id when linked, otherwise the spec id). The default template
 * is `{id}`, matching the repository's `DECAF-123` / `SAA-3261` branch
 * convention.
 * @interface BranchNamingStrategy
 */
export interface BranchNamingStrategy {
  /** Template rendered into the branch name (default `{id}`). */
  template?: string;
  /** Fallback base branch when the project has no `defaultBranch` (default `main`). */
  base?: string;
  /** Lowercase the rendered branch name (default `false`). */
  lowercase?: boolean;
  /** Prefer a linked Jira id over a spec id when both are present (default `true`). */
  preferJira?: boolean;
}

/**
 * @description Inputs used to choose and name a task's branch.
 * @interface BranchIdentityInput
 */
export interface BranchIdentityInput {
  /** Jira issue key (for example `SAA-3261`) when the task is linked to Jira. */
  jiraId?: string;
  /** Spec id used when the task is not Jira-linked. */
  specId?: string;
  /** Harness task id, used as a last-resort spec identity. */
  taskId?: string;
  /** Project key, available to the branch template. */
  projectKey?: string;
  /** Force a source instead of applying the prefer-Jira rule. */
  source?: BranchIdentitySource;
  /** Whether the Jira link is usable (mirrors `JIRA_ENABLED`). Default `true`. */
  jiraLinked?: boolean;
}

/**
 * @description Resolved branch name and the identity it came from.
 * @interface ResolvedBranchName
 */
export interface ResolvedBranchName {
  /** The deterministic git branch name. */
  branch: string;
  /** The sanitized identity the name was derived from. */
  identity: string;
  /** Which identifier kind won. */
  source: BranchIdentitySource;
}

/**
 * @description Project fields the coordinator reads.
 * @interface ProjectBranchScope
 */
export interface ProjectBranchScope {
  id?: string;
  key?: string;
  /** Base branch from `Project.defaultBranch`. */
  defaultBranch?: string;
}

/**
 * @description Task fields the coordinator reads.
 * @interface TaskBranchScope
 */
export interface TaskBranchScope {
  id: string;
  projectId?: string;
  /** External board id (`Task.externalId`), used as a Jira id for Jira tasks. */
  externalId?: string;
  /** `Task.source` (`local` | `jira` | `github`). */
  source?: string;
  /** A branch already recorded on the task, if any. */
  branch?: string;
}

/**
 * @description Input to {@link BranchCoordinator.planForTask}.
 * @interface PlanTaskBranchInput
 */
export interface PlanTaskBranchInput {
  task: TaskBranchScope;
  project?: ProjectBranchScope;
  /** Explicit spec id override (otherwise the task external/id fields are used). */
  specId?: string;
  /** Explicit Jira id override. */
  jiraId?: string;
  /** Mirrors `JIRA_ENABLED`; when `false` a linked Jira id is not used. */
  jiraEnabled?: boolean;
  /** Force a branch identity source instead of applying the prefer-Jira rule. */
  source?: BranchIdentitySource;
  strategy?: BranchNamingStrategy;
}

/**
 * @description A fully resolved plan for a task's workspace branch.
 * @interface BranchPlan
 * @extends ResolvedBranchName
 */
export interface BranchPlan extends ResolvedBranchName {
  /** Base branch the task branch must be created from. */
  base: string;
  projectId?: string;
  taskId: string;
  /** The branch already recorded on the task, if any. */
  existing?: string;
}

/**
 * @description Request to create/check out a planned branch in a repository.
 * @interface EnsureBranchRequest
 */
export interface EnsureBranchRequest {
  /** Absolute path of the workspace repository. */
  repoPath: string;
  plan: BranchPlan;
  /**
   * Extra environment variables for the git subprocess (for example a
   * credential helper). Values are passed through, never logged.
   */
  env?: Record<string, string>;
  /** Git executable name or path (default `git`). */
  gitBinary?: string;
  /** Per-command timeout in milliseconds. */
  timeoutMs?: number;
}

/**
 * @description Result of creating/checking out the planned branch.
 * @interface EnsureBranchResult
 */
export interface EnsureBranchResult {
  repoPath: string;
  branch: string;
  base: string;
  source: BranchIdentitySource;
  /** `true` when the branch was created in this call, `false` when reused. */
  created: boolean;
  /** Branch that was checked out before the call (omitted when unchanged). */
  previousBranch?: string;
  /** The ref the new branch was cut from (omitted when reused). */
  startPoint?: string;
}

/**
 * @description A workspace-scoped branch plan the backend persists.
 * @summary This is the value the backend applies when a task moves to
 * `in_progress` and a per-task workspace is created: `workspacePath` is the
 * workspace root, `branch`/`base`/`source` are recorded on the workspace and
 * copied into `Task.branch`.
 * @interface WorkspaceBranchPlan
 * @extends BranchPlan
 */
export interface WorkspaceBranchPlan extends BranchPlan {
  workspacePath: string;
}

/**
 * @description Input to {@link BranchCoordinator.planTaskWorkspace}.
 * @interface PlanTaskWorkspaceInput
 * @extends PlanTaskBranchInput
 */
export interface PlanTaskWorkspaceInput extends PlanTaskBranchInput {
  /** Workspace root the branch will be created in. */
  workspacePath: string;
}
