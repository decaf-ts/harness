/**
 * @module harness-board-jira
 * @description Jira board-source plugin for the decaf harness.
 * @summary Contributes a `boardSource` catalog entry and registers a
 * server-side intake provider that delegates to
 * `@decaf-ts/integrations/io/jira`. Disabling the plugin disposes the provider,
 * leaving the local board and the GitHub source untouched.
 */

/**
 * @description Structural contribution envelope the loader accepts.
 * @interface PluginContributionLike
 */
export interface PluginContributionLike {
  kind: string;
  id: string;
  [key: string]: unknown;
}

/**
 * @description Structural view of the harness contribution registry.
 * @interface ContributionRegistryLike
 */
export interface ContributionRegistryLike {
  register(
    contribution: PluginContributionLike,
    options?: { pluginId?: string }
  ): () => void;
}

/**
 * @description Structural subset of the harness bundle context.
 * @interface HarnessBundleContext
 */
export interface HarnessBundleContext {
  readonly pluginId?: string;
  readonly contributions?: ContributionRegistryLike;
  registerContribution?(contribution: PluginContributionLike): () => void;
  effect(disposer: () => void): void;
}

/**
 * @description Structural harness bundle contract.
 * @interface HarnessBundle
 */
export interface HarnessBundle {
  readonly name: string;
  register(ctx: HarnessBundleContext): void | Promise<void>;
}

/**
 * @description Task statuses the board understands.
 * @typedef {('backlog'|'todo'|'in_progress'|'in_review'|'done'|'blocked'|'cancelled')} TaskStatus
 */
export type TaskStatus =
  | "backlog"
  | "todo"
  | "in_progress"
  | "in_review"
  | "done"
  | "blocked"
  | "cancelled";

/**
 * @description Task priorities the board understands.
 * @typedef {('low'|'medium'|'high'|'critical')} TaskPriority
 */
export type TaskPriority = "low" | "medium" | "high" | "critical";

/**
 * @description Normalized external task produced by a board-source provider.
 * @interface ExternalTaskInput
 */
export interface ExternalTaskInput {
  externalId: string;
  title: string;
  description?: string;
  status?: TaskStatus;
  priority?: TaskPriority;
  assignee?: string;
  externalUrl?: string;
  branch?: string;
}

/**
 * @description Server-side board-source provider contract.
 * @interface BoardSourceProvider
 */
export interface BoardSourceProvider {
  readonly id: string;
  readonly title: string;
  readonly provider: string;
  readonly source: "jira" | "github" | "local";
  readonly pluginId?: string;
  intake(): Promise<ExternalTaskInput[]>;
}

/**
 * @description Structural view of the harness board-source registry.
 * @interface BoardSourceRegistryLike
 */
export interface BoardSourceRegistryLike {
  register(provider: BoardSourceProvider): () => void;
}
