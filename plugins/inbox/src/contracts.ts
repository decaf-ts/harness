/**
 * @description Severity of an inbox item
 * @typedef {('info'|'success'|'warning'|'error')} InboxSeverity
 * @category Plugins
 * @memberOf module:harness-inbox
 */
export type InboxSeverity = "info" | "success" | "warning" | "error";

/**
 * @description Read state of an inbox item
 * @typedef {('unread'|'read')} InboxStatus
 * @category Plugins
 * @memberOf module:harness-inbox
 */
export type InboxStatus = "unread" | "read";

/**
 * @description Coarse source category of an inbox item
 * @typedef {('session'|'interaction'|'workflow'|'task'|'ai'|'plugin'|'workspace'|'other')} InboxCategory
 * @category Plugins
 * @memberOf module:harness-inbox
 */
export type InboxCategory =
  | "session"
  | "interaction"
  | "workflow"
  | "task"
  | "ai"
  | "plugin"
  | "workspace"
  | "other";

/**
 * @description Public projection of one persisted inbox item
 * @interface InboxItemView
 * @category Plugins
 * @memberOf module:harness-inbox
 */
export interface InboxItemView {
  /** Unique item id. */
  readonly id: string;
  /** Event-derived kind, for example `interaction/approval`. */
  readonly kind: string;
  /** Short human-readable title. */
  readonly title: string;
  /** Optional longer body. */
  readonly body?: string;
  /** Severity controlling how the item is styled. */
  readonly severity: InboxSeverity;
  /** Current read state. */
  readonly status: InboxStatus;
  /** Coarse source category. */
  readonly category: InboxCategory;
  /** Owning session, when the source event belongs to one. */
  readonly sessionId?: string;
  /** Correlation id, for example an interaction id used to auto-resolve items. */
  readonly refId?: string;
  /** Millisecond timestamp of the source event. */
  readonly occurredAt: number;
  /** Millisecond timestamp the item was marked read. */
  readonly readAt?: number;
}

/**
 * @description Filter accepted by the inbox list endpoint
 * @interface InboxListFilter
 * @category Plugins
 * @memberOf module:harness-inbox
 */
export interface InboxListFilter {
  /** Restrict to one read state. */
  readonly status?: InboxStatus;
  /** Restrict to one category. */
  readonly category?: InboxCategory;
  /** Restrict to one exact kind. */
  readonly kind?: string;
  /** Restrict to one session. */
  readonly sessionId?: string;
  /** Maximum number of items to return. */
  readonly limit?: number;
}

/**
 * @description Draft the projection service turns into a persisted item
 * @interface InboxDraft
 * @category Plugins
 * @memberOf module:harness-inbox
 */
export interface InboxDraft {
  /** Event-derived kind. */
  readonly kind: string;
  /** Short human-readable title. */
  readonly title: string;
  /** Optional longer body. */
  readonly body?: string;
  /** Severity controlling how the item is styled. */
  readonly severity: InboxSeverity;
  /** Coarse source category. */
  readonly category: InboxCategory;
  /** Owning session, when applicable. */
  readonly sessionId?: string;
  /** Correlation id used to auto-resolve the item. */
  readonly refId?: string;
  /** Millisecond timestamp of the source event; defaults to now. */
  readonly occurredAt?: number;
}

/**
 * @description Minimal shape of a plugin contribution this bundle registers
 * @interface PluginContributionLike
 * @category Plugins
 * @memberOf module:harness-inbox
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
 * @memberOf module:harness-inbox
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
 * @memberOf module:harness-inbox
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
 * @description Bundle context handed to the inbox bundle's `register` hook
 * @summary Mirrors the harness bundle surface the inbox uses. Every
 * registration is pushed through `effect` so disabling the plugin unwinds it.
 * @interface HarnessBundleContext
 * @category Plugins
 * @memberOf module:harness-inbox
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
   * @param {function(): void} disposer - cleanup to run when the plugin unloads.
   * @returns {void}
   */
  effect(disposer: () => void): void;
}

/**
 * @description A named plugin bundle with a registration hook
 * @interface HarnessBundle
 * @category Plugins
 * @memberOf module:harness-inbox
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
