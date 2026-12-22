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

/** Status of one PTY process, carried by `TerminalPtyInfo.status`. */
export type TerminalPtyStatus =
  | { kind: "running"; state: "running" }
  | {
      kind: "exited";
      state: "exited" | "failed";
      exitCode: number | null;
      signal?: string | null;
    };

/** Owner-visible metadata carried by PTY snapshot and state frames. */
export interface TerminalPtyInfo {
  /** Backend PTY session id. */
  sessionId: string;
  /** Session type reported by the PTY runtime. */
  type?: string;
  /** Optional human-readable session name. */
  name?: string;
  /** Optional process id. */
  pid?: number;
  /** Current process status. */
  status: TerminalPtyStatus;
}

/** Complete rendered screen returned by the open and reconnect routes. */
export interface TerminalPtySnapshotFrame {
  /** Frame discriminator. */
  type: "snapshot";
  /** Monotonic screen revision used to skip unchanged polls. */
  sequence: number;
  /** Last rendered screen text reported by the runtime. */
  screen: string;
  /** Rendered screen lines; joined with CRLF before an emulator reset. */
  lines: readonly string[];
  /** Total scrollback line count reported by the runtime. */
  totalLines?: number;
  /** Session metadata and process status. */
  info: TerminalPtyInfo;
  /** Whether the backend accepts input for the session. */
  writable: boolean;
  /** Optional message of the day included by `open`. */
  motd?: string;
}

/** Incremental scrollback page returned by the output route. */
export interface TerminalPtyOutputFrame {
  /** Frame discriminator. */
  type: "output";
  /** Screen revision at the time of the read. */
  sequence: number;
  /** Session the output belongs to. */
  sessionId: string;
  /** Output text of the page. */
  text: string;
  /** Total scrollback line count reported by the runtime. */
  totalLines: number;
  /** First line of the page. */
  lineBegin: number;
  /** Last line of the page. */
  lineEnd: number;
  /** Whether the page was cut by the byte limit. */
  truncated: boolean;
}

/** State frame returned by resize and close requests. */
export interface TerminalPtyStateFrame {
  /** Frame discriminator. */
  type: "state";
  /** Session metadata and process status. */
  info: TerminalPtyInfo;
  /** Whether the backend accepts input for the session. */
  writable: boolean;
}

/** Acknowledgement frame returned by input requests. */
export interface TerminalPtyAckFrame {
  /** Frame discriminator. */
  type: "ack";
  /** Session the input was written to. */
  sessionId: string;
  /** Whether the backend accepted the write. */
  accepted: boolean;
  /** Optional signal echoed by the runtime. */
  signal?: string;
  /** Optional target process group echoed by the runtime. */
  targetPgid?: number;
}

/**
 * @description Transport the terminal panel drives a PTY session through
 * @summary Implement it to give the terminal another backend; the default implementation calls the
 * `/terminal/pty/sessions` routes.
 * @interface TerminalPtyTransport
 * @category Plugins
 * @memberOf module:harness-terminal
 */
export interface TerminalPtyTransport {
  /**
   * Open a new persistent PTY session for one owner.
   * @param {string} owner - PTY owner resolved from the host session id.
   * @param {object} [request] - Optional spawn request body; sent as `{}` when absent.
   * @returns {Promise<TerminalPtySnapshotFrame>} Initial snapshot frame.
   */
  open(
    owner: string,
    request?: Record<string, unknown>
  ): Promise<TerminalPtySnapshotFrame>;
  /**
   * Read the current rendered screen of a session.
   * @param {string} owner - PTY owner.
   * @param {string} id - Backend PTY session id.
   * @returns {Promise<TerminalPtySnapshotFrame>} Current snapshot frame.
   */
  reconnect(owner: string, id: string): Promise<TerminalPtySnapshotFrame>;
  /**
   * Write raw input to a session.
   * @param {string} owner - PTY owner.
   * @param {string} id - Backend PTY session id.
   * @param {string} data - Raw bytes from the emulator data event.
   * @param {boolean} [submit] - Whether the backend appends a newline; defaults to `false`.
   * @returns {Promise<TerminalPtyAckFrame>} Acknowledgement frame.
   */
  input(
    owner: string,
    id: string,
    data: string,
    submit?: boolean
  ): Promise<TerminalPtyAckFrame>;
  /**
   * Resize the PTY screen grid.
   * @param {string} owner - PTY owner.
   * @param {string} id - Backend PTY session id.
   * @param {number} cols - Integer column count.
   * @param {number} rows - Integer row count.
   * @returns {Promise<TerminalPtyStateFrame>} State frame after the resize.
   */
  resize(
    owner: string,
    id: string,
    cols: number,
    rows: number
  ): Promise<TerminalPtyStateFrame>;
  /**
   * Close a session and terminate its process.
   * @param {string} owner - PTY owner.
   * @param {string} id - Backend PTY session id.
   * @returns {Promise<TerminalPtyStateFrame>} Exited state frame.
   */
  close(owner: string, id: string): Promise<TerminalPtyStateFrame>;
}
