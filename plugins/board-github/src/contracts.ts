/**
 * @module harness-board-github
 * @description GitHub board-source plugin for the decaf harness.
 * @summary Contributes a `boardSource` catalog entry and registers a
 * server-side intake provider that delegates to
 * `@decaf-ts/integrations/devops/github`. Disabling the plugin disposes the
 * provider, leaving the local board and the Jira source untouched.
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
 * @description Resolves a stored secret reference to its value without
 * exposing the value to callers that only need to build a client.
 * @summary A reference is a `secretRef:NAME` token or a `${credential:NAME}`
 * token; the default resolver reads `NAME` from the environment via the
 * decaf `CredentialResolver`. Resolved values are handed straight to the
 * provider client and never logged or returned from `intake()`.
 * @interface BoardIntakeSecretResolver
 */
export interface BoardIntakeSecretResolver {
  resolve(reference: string): Promise<string>;
}

/**
 * @description Structural view of the effective integration binding handed to
 * a scoped intake. Only the non-secret configuration is needed to build a
 * client; the referenced credential is carried separately.
 * @interface BoardIntakeIntegration
 */
export interface BoardIntakeIntegration {
  binding?: {
    config?: Record<string, unknown>;
    enabled?: boolean;
    [key: string]: unknown;
  };
  [key: string]: unknown;
}

/**
 * @description Structural view of the effective credential binding handed to
 * a scoped intake. `secretRef` is a reference token, never a resolved value.
 * @interface BoardIntakeCredential
 */
export interface BoardIntakeCredential {
  binding?: {
    secretRef?: string;
    [key: string]: unknown;
  };
  [key: string]: unknown;
}

/**
 * @description Project/workspace scope and resolved bindings handed to a
 * scoped intake pull. Present only when the caller scopes the intake; an
 * unscoped pull passes `undefined` and the provider keeps its global
 * environment settings. `integration` is the effective enabled binding, and
 * `credential` carries binding metadata whose `secretRef` is a reference
 * token, never a resolved secret.
 * @interface BoardIntakeScope
 */
export interface BoardIntakeScope {
  organizationId?: string;
  projectId?: string;
  workspaceId?: string;
  integration?: BoardIntakeIntegration;
  credential?: BoardIntakeCredential;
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
  /**
   * @description Pull and normalize external items.
   * @param {BoardIntakeScope} [scope] - effective bindings for a scoped pull;
   * omitted for an unscoped pull that uses global settings.
   * @returns {Promise<ExternalTaskInput[]>} normalized external tasks.
   */
  intake(scope?: BoardIntakeScope): Promise<ExternalTaskInput[]>;
}

/**
 * @description Structural view of the harness board-source registry.
 * @interface BoardSourceRegistryLike
 */
export interface BoardSourceRegistryLike {
  register(provider: BoardSourceProvider): () => void;
}
