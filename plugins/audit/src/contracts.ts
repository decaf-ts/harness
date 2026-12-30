/**
 * @description Coarse category of an audit entry
 * @typedef {('session'|'interaction'|'workflow'|'task'|'plugin'|'workspace'|'ai'|'permission'|'skills'|'prompt'|'goal'|'change'|'other')} AuditCategory
 * @category Plugins
 * @memberOf module:harness-audit
 */
export type AuditCategory =
  | "session"
  | "interaction"
  | "workflow"
  | "task"
  | "plugin"
  | "workspace"
  | "ai"
  | "permission"
  | "skills"
  | "prompt"
  | "goal"
  | "change"
  | "other";

/**
 * @description Severity of an audit entry
 * @typedef {('info'|'success'|'warning'|'error')} AuditSeverity
 * @category Plugins
 * @memberOf module:harness-audit
 */
export type AuditSeverity = "info" | "success" | "warning" | "error";

/**
 * @description Public projection of one persisted audit entry
 * @interface AuditEntryView
 * @category Plugins
 * @memberOf module:harness-audit
 */
export interface AuditEntryView {
  /** Unique entry id. */
  readonly id: string;
  /** Millisecond timestamp of the audited event. */
  readonly at: number;
  /** Coarse category. */
  readonly category: AuditCategory;
  /** Dotted or slashed action identifying what happened. */
  readonly action: string;
  /** Human-readable summary line. */
  readonly summary: string;
  /** Optional actor (agent, user, or subsystem). */
  readonly actor?: string;
  /** Owning session, when applicable. */
  readonly sessionId?: string;
  /** Correlation id for the affected object. */
  readonly refId?: string;
  /** Optional severity. */
  readonly severity?: AuditSeverity;
  /** Optional bounded structured detail. */
  readonly details?: Record<string, unknown>;
}

/**
 * @description Filter accepted by the audit list endpoint
 * @interface AuditListFilter
 * @category Plugins
 * @memberOf module:harness-audit
 */
export interface AuditListFilter {
  /** Restrict to one category. */
  readonly category?: AuditCategory;
  /** Restrict to one exact action. */
  readonly action?: string;
  /** Restrict to one session. */
  readonly sessionId?: string;
  /** Inclusive lower bound timestamp (ms). */
  readonly since?: number;
  /** Inclusive upper bound timestamp (ms). */
  readonly until?: number;
  /** Maximum number of entries to return. */
  readonly limit?: number;
}

/**
 * @description Draft the projection service turns into a persisted entry
 * @interface AuditDraft
 * @category Plugins
 * @memberOf module:harness-audit
 */
export interface AuditDraft {
  /** Coarse category. */
  readonly category: AuditCategory;
  /** Dotted or slashed action identifying what happened. */
  readonly action: string;
  /** Human-readable summary line. */
  readonly summary: string;
  /** Optional actor (agent, user, or subsystem). */
  readonly actor?: string;
  /** Owning session, when applicable. */
  readonly sessionId?: string;
  /** Correlation id for the affected object. */
  readonly refId?: string;
  /** Optional severity. */
  readonly severity?: AuditSeverity;
  /** Optional bounded structured detail. */
  readonly details?: Record<string, unknown>;
  /** Millisecond timestamp of the event; defaults to now. */
  readonly at?: number;
}

/**
 * @description Minimal shape of a plugin contribution this bundle registers
 * @interface PluginContributionLike
 * @category Plugins
 * @memberOf module:harness-audit
 */
export interface PluginContributionLike {
  /** Contribution kind, for example `page` or `statusItem`. */
  kind: string;
  /** Stable contribution id. */
  id: string;
  /** Additional contribution-specific fields. */
  [key: string]: unknown;
}

/**
 * @description Minimal event-bus surface used for subscriptions
 * @interface EventBusLike
 * @category Plugins
 * @memberOf module:harness-audit
 */
export interface EventBusLike {
  /**
   * @template C Event payload type.
   * @param {string} event - channel name.
   * @param {string} mode - dispatch mode, for example `emit`.
   * @param {function(C, any): any} handler - event handler.
   * @param {...any} args - optional contextual arguments.
   * @returns {function(): void} a disposer that removes the subscription.
   */
  register(
    event: string,
    mode: string,
    handler: (payload: any, next?: any) => any,
    ...args: any[]
  ): () => void;
}

/**
 * @description Registry that accepts plugin contributions
 * @interface ContributionRegistryLike
 * @category Plugins
 * @memberOf module:harness-audit
 */
export interface ContributionRegistryLike {
  /**
   * @param {PluginContributionLike} contribution - the contribution to register.
   * @param {object} [options] - registration options.
   * @param {string} [options.pluginId] - owning plugin id.
   * @returns {function(): void} a disposer that unwinds the contribution.
   */
  register(
    contribution: PluginContributionLike,
    options?: { pluginId?: string }
  ): () => void;
}

/**
 * @description Bundle context handed to the audit bundle's `register` hook
 * @summary Mirrors the harness bundle surface the audit uses. Every
 * registration is pushed through `effect` so disabling the plugin unwinds it.
 * @interface HarnessBundleContext
 * @category Plugins
 * @memberOf module:harness-audit
 */
export interface HarnessBundleContext {
  /** Id of the plugin that owns the context. */
  readonly pluginId?: string;
  /** Trailing decaf context for persistence and subscriptions. */
  readonly context?: unknown;
  /** Harness event bus the projection subscribes with. */
  readonly bus?: EventBusLike;
  /** Shared contribution registry, when the host exposes one. */
  readonly contributions?: ContributionRegistryLike;
  /**
   * @param {unknown} model - the model class to register.
   * @returns {function(): void} a disposer that unregisters the model.
   */
  registerModel?(model: unknown): () => void;
  /**
   * @param {PluginContributionLike} contribution - a page contribution.
   * @returns {function(): void} a disposer that unwinds the registration.
   */
  registerPage?(contribution: PluginContributionLike): () => void;
  /**
   * @param {PluginContributionLike} contribution - a generic contribution.
   * @returns {function(): void} a disposer that unwinds the registration.
   */
  registerContribution?(contribution: PluginContributionLike): () => void;
  /**
   * @param {unknown} controller - the controller class to mount.
   * @returns {function(): void} a disposer that unmounts the controller.
   */
  registerController?(controller: unknown): () => void;
  /**
   * @param {function(): (void|Promise<void>)} disposer - cleanup to run when the plugin unloads.
   * @returns {void}
   */
  effect(disposer: () => void | Promise<void>): void;
}

/**
 * @description A named plugin bundle with a registration hook
 * @interface HarnessBundle
 * @category Plugins
 * @memberOf module:harness-audit
 */
export interface HarnessBundle {
  /** Bundle name, matching the plugin id. */
  readonly name: string;
  /**
   * @param {HarnessBundleContext} ctx - the host bundle context.
   * @returns {void | Promise<void>} a promise when registration is async.
   */
  register(ctx: HarnessBundleContext): void | Promise<void>;
}
