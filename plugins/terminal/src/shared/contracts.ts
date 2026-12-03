import type { Context } from "@decaf-ts/core";

/**
 * @description Minimal event-bus surface used by the terminal plugin
 * @summary Keeps the plugin decoupled from `src/core/events`: bundles receive
 * the harness `EventBus` through the bundle context and the terminal services
 * only need dispatch.
 * @interface TerminalEventBus
 * @category Plugins
 * @memberOf module:harness-terminal
 */
export interface TerminalEventBus {
  /**
   * @template C Payload type carried by the event.
   * @param {string} event - channel name.
   * @param {C} payload - event payload.
   * @param {...any} args - optional contextual arguments.
   * @returns {Promise<C>} the payload after listeners ran.
   */
  dispatch<C>(event: string, payload: C, ...args: any[]): Promise<C>;
}

/**
 * @description Minimal session-log surface used by the terminal plugin
 * @summary Terminal interactions append durable `terminal/*` events through the
 * harness session log.
 * @interface TerminalSessionLog
 * @category Plugins
 * @memberOf module:harness-terminal
 */
export interface TerminalSessionLog {
  /**
   * @param {string} sessionId - durable session id.
   * @param {string} type - event type, for example `terminal/question`.
   * @param {Record<string, any>} [payload] - event payload.
   * @param {...any} args - optional contextual arguments.
   * @returns {Promise<any>} the appended event.
   */
  append(
    sessionId: string,
    type: string,
    payload?: Record<string, any>,
    ...args: any[]
  ): Promise<any>;
}

/**
 * @description Current settings of a harness tool registry
 * @interface TerminalToolRegistrySettings
 * @category Plugins
 * @memberOf module:harness-terminal
 */
export interface TerminalToolRegistrySettings {
  /** Configured approval handler, when one is installed. */
  approvalHandler?: unknown;
}

/**
 * @description Minimal tool-registry surface used by the terminal plugin
 * @summary The bundle registers {@link AskUserQuestionTool} and swaps the
 * approval handler through this surface.
 * @interface TerminalToolRegistry
 * @category Plugins
 * @memberOf module:harness-terminal
 */
export interface TerminalToolRegistry {
  /**
   * @param {any} tool - tool instance to register.
   * @param {...any} args - optional contextual arguments.
   * @returns {function(): void} disposer that unregisters the tool.
   */
  register(tool: any, ...args: any[]): () => void;
  /**
   * @param {...any} args - optional contextual arguments.
   * @returns {TerminalToolRegistrySettings} the current tool settings.
   */
  settings(...args: any[]): TerminalToolRegistrySettings;
  /**
   * @param {Record<string, any>} config - settings to merge.
   * @param {...any} args - optional contextual arguments.
   * @returns {void}
   */
  configure(config: Record<string, any>, ...args: any[]): void;
}

/**
 * @description An installed plugin as reported to a bundle
 * @interface TerminalInstalledPlugin
 * @category Plugins
 * @memberOf module:harness-terminal
 */
export interface TerminalInstalledPlugin {
  /** Installed package name. */
  readonly name: string;
  /** Installed package version. */
  readonly version: string;
  /** Absolute package directory. */
  readonly directory: string;
}

/**
 * @description Runtime handed to a terminal bundle registration
 * @summary Mirrors the subset of the harness `BundleContext` the terminal
 * plugin uses. Every registration must return a disposer and be pushed through
 * {@link effect} so disabling the plugin is reversible.
 * @interface TerminalBundleContext
 * @category Plugins
 * @memberOf module:harness-terminal
 */
export interface TerminalBundleContext {
  /** Decaf context passed to tool registrations. */
  readonly context: Context<any>;
  /** Harness event bus. */
  readonly bus: TerminalEventBus;
  /** Harness session log. */
  readonly sessions: TerminalSessionLog;
  /** Harness tool registry. */
  readonly tools: TerminalToolRegistry;
  /** The installed plugin being registered. */
  readonly plugin: TerminalInstalledPlugin;
  /**
   * @param {any} model - persisted model class to register with the adapter.
   * @returns {function(): void} disposer that unregisters the model.
   */
  registerModel(model: any): () => void;
  /**
   * @param {function(): void} disposer - cleanup for a registration.
   * @returns {void}
   */
  effect(disposer: () => void): void;
  /**
   * @returns {function(): void} optional disposer when the server exposes SSE.
   */
  enableSse?(): () => void;
  /**
   * @param {any} controller - Nest controller class to mount.
   * @returns {function(): void} disposer that unmounts the controller.
   */
  registerController?(controller: any): () => void;
}

/**
 * @description A terminal harness bundle
 * @summary The unit the harness loader registers from this package.
 * `register` must push every disposer it creates through
 * {@link TerminalBundleContext.effect}.
 * @interface TerminalHarnessBundle
 * @category Plugins
 * @memberOf module:harness-terminal
 */
export interface TerminalHarnessBundle {
  /** Bundle name, `"terminal"`. */
  readonly name: string;
  /**
   * @param {TerminalBundleContext} ctx - the bundle runtime.
   * @returns {void | Promise<void>}
   */
  register(ctx: TerminalBundleContext): void | Promise<void>;
}
