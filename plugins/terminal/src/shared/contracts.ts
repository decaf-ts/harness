import type { Context } from "@decaf-ts/core";
import type { TerminalQuestionAnswer, TerminalQuestionItem } from "./interactions";
import type {
  TerminalAttachRequest,
  TerminalInfo,
  TerminalPinScope,
  TerminalResizeResult,
  TerminalSettingsData,
  TerminalSettingsPatch,
  TerminalSkipWaitResult,
  TerminalStatus,
  TerminalStreamOptions,
  TerminalTranscript,
  TerminalWatchRequest,
} from "./live";

/**
 * @description Minimal event-bus surface used by the terminal plugin
 * @summary Keeps the plugin decoupled from `src/backend/core/events`: bundles receive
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
  /**
   * @param {string} event - channel name.
   * @param {"emit" | "serial" | "parallel" | "waterfall" | "bail"} mode - dispatch mode of the channel.
   * @param {(...args: any[]) => unknown} handler - listener to register.
   * @param {...any} args - optional contextual arguments.
   * @returns {function(): void} disposer that removes the listener.
   */
  register?(
    event: string,
    mode: "emit" | "serial" | "parallel" | "waterfall" | "bail",
    handler: (...args: any[]) => unknown,
    ...args: any[]
  ): () => void;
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
  /**
   * @param {string} sessionId - durable session id.
   * @param {...any} args - optional contextual arguments.
   * @returns {Promise<unknown>} the session row; rejects with `404` when there is none.
   */
  getSession?(sessionId: string, ...args: any[]): Promise<unknown>;
}

/**
 * @description The secret answers of the sessions, kept by the harness in memory
 * @summary The core service `harness-session-secrets`. The plugin keeps no copy.
 * @interface TerminalSessionSecrets
 * @category Plugins
 * @memberOf module:harness-terminal
 */
export interface TerminalSessionSecrets {
  /** Keeps the secret answers and returns the answers that may be stored. */
  capture(
    sessionId: string,
    questions: readonly TerminalQuestionItem[],
    answers: readonly TerminalQuestionAnswer[],
    ...args: any[]
  ): Promise<TerminalQuestionAnswer[]>;
  /** What to tell the model about the secret answers; empty when none is. */
  note(answers: readonly TerminalQuestionAnswer[]): string;
  /** The variables of a session, for the environment of a command of its agent. */
  environment(sessionId: string): Record<string, string>;
  /** Hides the secrets of the session, and of the sessions related to it, in the output of one process. */
  scrubber(sessionId: string): Promise<{ push(text: string): string; flush(): string }>;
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
 * @summary The bundle swaps the approval handler through this surface.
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
 * @description Builder of a command environment from the core filter
 * @summary Structural type of `childEnvironment` of the host, received in
 * `BundleContext.commandEnvironment`.
 * @typedef {function} TerminalEnvironmentBuilder
 * @category Plugins
 * @memberOf module:harness-terminal
 */
export type TerminalEnvironmentBuilder = (
  overrides?: Record<string, string | undefined>,
  options?: {
    source?: Record<string, string | undefined>;
    filter?: readonly string[];
    allowlist?: readonly string[];
  }
) => Record<string, string | undefined>;

/**
 * @description Builder of the whole server environment minus internal names
 * @summary Structural type of `environmentWithoutInternalNames` of the host,
 * received in `BundleContext.commandEnvironment`; the editable command filter
 * does not apply to it.
 * @typedef {function} TerminalWholeEnvironmentBuilder
 * @category Plugins
 * @memberOf module:harness-terminal
 */
export type TerminalWholeEnvironmentBuilder = (
  overrides?: Record<string, string | undefined>,
  options?: {
    source?: Record<string, string | undefined>;
  }
) => Record<string, string | undefined>;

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
  /** The host's builders of a terminal environment (capability `services`). */
  readonly commandEnvironment?: {
    /** Filtered environment builder, used by an agent terminal with an empty filter. */
    readonly childEnvironment: TerminalEnvironmentBuilder;
    /** Whole server environment minus internal names, used by a terminal of the user. */
    readonly environmentWithoutInternalNames: TerminalWholeEnvironmentBuilder;
  };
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
   * @param {Object} [options] - `always` keeps it mounted after the plugin is turned off.
   * @returns {function(): void} disposer that unmounts the controller.
   */
  registerController?(controller: any, options?: { always?: boolean }): () => void;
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
   * Registers what stays mounted after the plugin is turned off.
   * @param {TerminalBundleContext} ctx - the bundle runtime.
   * @returns {void | Promise<void>}
   */
  registerAlways?(ctx: TerminalBundleContext): void | Promise<void>;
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
 * @summary Implement it to give the terminal another backend. The live methods drive the
 * `/terminal/live/:client` routes (one updates item per page plus ordered commands).
 * @interface TerminalPtyTransport
 * @category Plugins
 * @memberOf module:harness-terminal
 */
export interface TerminalPtyTransport {
  /**
   * @description Follows the terminals of one page client
   * @summary Observes the `Terminal` updates item of the page and dispatches every piece to
   * `options.onEvent` until `options.signal` aborts or the connection is lost.
   * @param {string} client - page client id.
   * @param {TerminalStreamOptions} options - callbacks and abort signal.
   * @returns {Promise<void>} resolves when the stream ends; rejects with the reason of a loss.
   */
  stream(client: string, options: TerminalStreamOptions): Promise<void>;
  /**
   * @description Attach one terminal tab to its shell
   * @param {string} client - page client id.
   * @param {TerminalAttachRequest} request - terminal id, scope and optional size.
   * @returns {Promise<TerminalInfo>} the attached terminal.
   */
  attach(
    client: string,
    request: TerminalAttachRequest
  ): Promise<TerminalInfo>;
  /**
   * @description Read what one terminal printed without attaching a page to its shell
   * @param {string} client - page client id.
   * @param {string} id - terminal id.
   * @returns {Promise<TerminalTranscript>} the terminal description and its kept transcript.
   */
  transcript(client: string, id: string): Promise<TerminalTranscript>;
  /**
   * @description Write raw input to one terminal
   * @param {string} client - page client id.
   * @param {string} id - terminal id.
   * @param {string} data - raw input bytes.
   * @returns {Promise<void>} resolves once accepted.
   */
  liveInput(client: string, id: string, data: string): Promise<void>;
  /**
   * @description Resize one terminal's process terminal
   * @param {string} client - page client id.
   * @param {string} id - terminal id.
   * @param {number} cols - requested columns.
   * @param {number} rows - requested rows.
   * @returns {Promise<TerminalResizeResult>} dimensions applied after clamping.
   */
  liveResize(
    client: string,
    id: string,
    cols: number,
    rows: number
  ): Promise<TerminalResizeResult>;
  /**
   * @description Park one terminal so its process stays alive without a client
   * @param {string} client - page client id.
   * @param {string} id - terminal id.
   * @returns {Promise<void>} resolves once parked.
   */
  livePark(client: string, id: string): Promise<void>;
  /**
   * @description Close one terminal and kill its process
   * @param {string} client - page client id.
   * @param {string} id - terminal id.
   * @returns {Promise<void>} resolves once closed, also when already gone.
   */
  liveClose(client: string, id: string): Promise<void>;
  /**
   * @description Tell the server which workspace or session the page shows
   * @param {string} client - page client id.
   * @param {TerminalWatchRequest} request - watched scope.
   * @returns {Promise<void>} resolves once the scope is stored; a `list` event follows.
   */
  watch(client: string, request: TerminalWatchRequest): Promise<void>;
  /**
   * @description End the active agent waits of one terminal
   * @param {string} client - page client id.
   * @param {string} id - terminal id.
   * @returns {Promise<TerminalSkipWaitResult>} number of waits skipped.
   */
  skipWait(client: string, id: string): Promise<TerminalSkipWaitResult>;
  /**
   * @description Pin or unpin one terminal
   * @param {string} client - page client id.
   * @param {string} id - terminal id.
   * @param {TerminalPinScope | null} scope - pin scope, or `null` to unpin.
   * @returns {Promise<TerminalInfo>} the terminal after the change.
   */
  pin(
    client: string,
    id: string,
    scope: TerminalPinScope | null
  ): Promise<TerminalInfo>;
  /**
   * @description Read the backend availability and resolved shell
   * @returns {Promise<TerminalStatus>} status of the native terminal backend.
   */
  status(): Promise<TerminalStatus>;
  /**
   * @description Read the persisted terminal settings
   * @returns {Promise<TerminalSettingsData>} current settings.
   */
  getSettings(): Promise<TerminalSettingsData>;
  /**
   * @description Save a settings patch
   * @param {TerminalSettingsPatch} patch - fields to change.
   * @returns {Promise<TerminalSettingsData>} settings after the change.
   */
  saveSettings(
    patch: TerminalSettingsPatch
  ): Promise<TerminalSettingsData>;
}
