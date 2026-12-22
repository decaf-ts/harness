import type { Context } from "@decaf-ts/core";

/**
 * @description Supported event-bus dispatch strategies
 * @summary Mirrors the harness `EventBus` modes: `emit` is fire-and-forget,
 * `parallel` awaits every handler concurrently, `serial` awaits handlers in
 * registration order, `waterfall` feeds each handler's result into the next,
 * and `bail` stops at the first handler that returns a value.
 * @typedef {"emit" | "parallel" | "serial" | "waterfall" | "bail"} FilesDispatchMode
 * @memberOf module:harness-files
 */
export type FilesDispatchMode =
  | "emit"
  | "parallel"
  | "serial"
  | "waterfall"
  | "bail";

/**
 * @description Minimal event-bus contract consumed by the files bundle
 * @summary The bundle only needs to register one handler and let the harness
 * dispatch it. `register` returns a disposer used through `ctx.effect`, so
 * disabling the plugin removes the hook.
 * @interface FilesEventBus
 * @memberOf module:harness-files
 */
export interface FilesEventBus {
  /**
   * @description Register an event handler
   * @template C The payload type carried by the event.
   * @param {string} event - the event name, for example `agent/request`.
   * @param {FilesDispatchMode} mode - how the bus invokes the handler.
   * @param {Function} handler - receives the payload and the `next` continuation.
   * @param {...any} args - trailing contextual arguments forwarded by the bus.
   * @returns {Function} a disposer that unregisters the handler.
   */
  register<C>(
    event: string,
    mode: FilesDispatchMode,
    handler: (payload: C, next: (value?: C) => C | Promise<C>) => unknown,
    ...args: any[]
  ): () => void;
  /**
   * @description Dispatch an event through the registered handlers
   * @template C The payload type carried by the event.
   * @param {string} event - the event name.
   * @param {C} payload - the initial payload.
   * @param {...any} args - trailing contextual arguments forwarded to handlers.
   * @returns {Promise<C>} the resulting payload after dispatch.
   */
  dispatch<C>(event: string, payload: C, ...args: any[]): Promise<C>;
}

/**
 * @description One indexed workspace entry
 * @summary Paths are absolute on disk (`path`) and workspace-relative with
 * forward slashes (`relative`); `kind` distinguishes files from directories.
 * @interface FileEntry
 * @property {string} path - absolute filesystem path.
 * @property {string} relative - workspace-relative path using `/` separators.
 * @property {"file" | "dir"} kind - entry type.
 * @memberOf module:harness-files
 */
export interface FileEntry {
  /** Absolute filesystem path of the entry. */
  readonly path: string;
  /** Workspace-relative path using `/` as the separator. */
  readonly relative: string;
  /** Whether the entry is a file or a directory. */
  readonly kind: "file" | "dir";
}

/**
 * @description A normalized file-ignore rule
 * @summary `exact` rules compare a basename (case-insensitively unless
 * `caseSensitive`), while `regex` rules test the basename against `pattern`.
 * @interface FileIgnoreRule
 * @property {"exact" | "regex"} kind - matching strategy.
 * @property {string} pattern - basename or regular-expression source.
 * @property {boolean} caseSensitive - whether matching is case-sensitive.
 * @memberOf module:harness-files
 */
export interface FileIgnoreRule {
  /** Matching strategy: literal basename or regular expression. */
  readonly kind: "exact" | "regex";
  /** Literal basename or regular-expression source. */
  readonly pattern: string;
  /** Whether matching is case-sensitive. */
  readonly caseSensitive: boolean;
}

/**
 * @description Accepted form of an ignore rule
 * @summary A bare string is shorthand for a case-insensitive `exact` rule;
 * callers that need regex or case sensitivity pass a {@link FileIgnoreRule}.
 * @typedef {string | FileIgnoreRule} FileIgnoreRuleInput
 * @memberOf module:harness-files
 */
export type FileIgnoreRuleInput = string | FileIgnoreRule;

/**
 * @description Per-workspace ignore rules
 * @summary Combined with the global rules whenever the workspace root matches
 * after {@link workspacePathKey} normalization.
 * @interface WorkspaceIgnoreFiles
 * @property {string} workspace - the workspace root the rules apply to.
 * @property {FileIgnoreRuleInput[]} ignoreFiles - rules scoped to that workspace.
 * @memberOf module:harness-files
 */
export interface WorkspaceIgnoreFiles {
  /** Workspace root the rules apply to. */
  readonly workspace: string;
  /** Rules scoped to this workspace. */
  readonly ignoreFiles: FileIgnoreRuleInput[];
}

/**
 * @description Resolved `@file` plugin settings
 * @summary Projected from the persisted {@link FilesSettings} singleton row.
 * `ignoreFilesConfigured` records whether the global list was explicitly set,
 * which distinguishes "empty on purpose" from "never configured" so the
 * built-in defaults can be applied.
 * @interface AtFileSettings
 * @property {boolean} enabled - whether `@path` mentions are active.
 * @property {FileIgnoreRuleInput[]} ignoreFiles - global ignore rules.
 * @property {boolean} [ignoreFilesConfigured] - whether the global list was explicitly saved.
 * @property {WorkspaceIgnoreFiles[]} workspaceIgnoreFiles - per-workspace rules.
 * @property {boolean} [ignorePastedMentions] - whether pasted `@` tokens are ignored.
 * @memberOf module:harness-files
 */
export interface AtFileSettings {
  /** Whether `@path` mentions are active. */
  readonly enabled: boolean;
  /** Global ignore rules applied to every workspace. */
  readonly ignoreFiles: FileIgnoreRuleInput[];
  /** Whether the global list was explicitly saved rather than defaulted. */
  readonly ignoreFilesConfigured?: boolean;
  /** Per-workspace ignore rules. */
  readonly workspaceIgnoreFiles: WorkspaceIgnoreFiles[];
  /** Whether pasted `@` tokens are treated as plain text. */
  readonly ignorePastedMentions?: boolean;
  /** Glob patterns left out of the tree and the search. */
  readonly excludedPatterns?: string[];
  /** Whether chains of single folders show as one row. */
  readonly compactFolders?: boolean;
  /** Whether the editor marks the lines git sees as changed. */
  readonly gitGutter?: boolean;
  /** Ids of the applications pinned to the first level of the row menus. */
  readonly pinnedApps?: string[];
  /** Whether a file opens in place in the tab instead of in a tab of its own. */
  readonly openInPlace?: boolean;
  /** Whether closing or leaving unsaved text asks to discard it. */
  readonly askUnsaved?: boolean;
}

/**
 * @description One field mutation accepted by the settings service
 * @summary The `PUT /files/settings` route and
 * {@link FilesSettingsService.update} only accept one `{ field, value }` pair
 * per call; `value` is typed per field.
 * @typedef {object} AtFileSettingsUpdate
 * @property {"enabled" | "ignoreFiles" | "workspaceIgnoreFiles" | "ignorePastedMentions" | "excludedPatterns" | "compactFolders" | "gitGutter" | "pinnedApps" | "openInPlace" | "askUnsaved"} field - the settings field to change.
 * @property {boolean | string[] | FileIgnoreRuleInput[] | WorkspaceIgnoreFiles[]} value - the new value for that field.
 * @memberOf module:harness-files
 */
export type AtFileSettingsUpdate =
  | { readonly field: "enabled"; readonly value: boolean }
  | { readonly field: "ignoreFiles"; readonly value: FileIgnoreRuleInput[] }
  | {
      readonly field: "workspaceIgnoreFiles";
      readonly value: WorkspaceIgnoreFiles[];
    }
  | { readonly field: "ignorePastedMentions"; readonly value: boolean }
  | { readonly field: "excludedPatterns"; readonly value: string[] }
  | { readonly field: "compactFolders"; readonly value: boolean }
  | { readonly field: "gitGutter"; readonly value: boolean }
  | { readonly field: "pinnedApps"; readonly value: string[] }
  | { readonly field: "openInPlace"; readonly value: boolean }
  | { readonly field: "askUnsaved"; readonly value: boolean };

/**
 * @description Result of one bounded workspace walk
 * @summary `truncated` is `true` when the walk stopped at the configured
 * `maxIndexedFiles` cap, telling the picker to ask for a narrower query.
 * @interface WorkspaceIndex
 * @property {FileEntry[]} files - indexed entries sorted by relative path.
 * @property {boolean} truncated - whether the walk hit the file cap.
 * @memberOf module:harness-files
 */
export interface WorkspaceIndex {
  readonly files: readonly FileEntry[];
  /** Whether the walk stopped at the configured file cap. */
  readonly truncated: boolean;
}

/**
 * @description A validated workspace reference
 * @summary Produced by {@link resolveMention} for a token that exists inside
 * the workspace root. Only `relative` and `kind` are ever sent to the model.
 * @interface Mention
 * @property {string} relative - workspace-relative path.
 * @property {"file" | "dir"} kind - referenced entry type.
 * @memberOf module:harness-files
 */
export interface Mention {
  /** Workspace-relative path of the referenced entry. */
  readonly relative: string;
  /** Whether the reference points at a file or a directory. */
  readonly kind: "file" | "dir";
}

/**
 * @description One content block of a chat message
 * @summary Structural clone of the AI-SDK content-block shape; only `type` and
 * `text` are inspected by the mention rewrite, every other key is preserved.
 * @interface MentionContentBlock
 * @property {string} type - block discriminator, for example `text`.
 * @property {string} [text] - text carried by a `text` block.
 * @memberOf module:harness-files
 */
export interface MentionContentBlock {
  /** Block discriminator, for example `text`. */
  type: string;
  /** Text carried by a `text` block. */
  text?: string;
  /** Any additional AI-SDK block fields, preserved untouched. */
  [key: string]: any;
}

/**
 * @description Chat message shape inspected by the mention rewrite
 * @summary Only `role === "user"` text is scanned, so assistant and tool
 * output can never forge a workspace reference. Extra message fields are
 * preserved.
 * @interface MentionMessage
 * @property {string} [id] - optional message id.
 * @property {string} role - message role; only `user` is scanned.
 * @property {string | MentionContentBlock[]} content - plain text or content blocks.
 * @memberOf module:harness-files
 */
export interface MentionMessage {
  /** Optional message id. */
  id?: string;
  /** Message role; only `user` messages are scanned for mentions. */
  role: string;
  /** Plain text or a list of AI-SDK content blocks. */
  content: string | Array<MentionContentBlock>;
  /** Any additional message fields, preserved untouched. */
  [key: string]: any;
}

/**
 * @description Harness tool-registry slice used by the files plugin
 * @summary Resolved through the `harness-tools` service; the plugin only reads
 * the configured `workspaceRoot`.
 * @interface FilesToolRegistry
 * @memberOf module:harness-files
 */
export interface FilesToolRegistry {
  /**
   * @description Read the effective harness tool settings
   * @param {...any} args - trailing contextual arguments.
   * @returns {Record<string, any>} the settings object, including `workspaceRoot`.
   */
  settings(...args: any[]): Record<string, any>;
}

/**
 * @description Harness session-log slice used by the files plugin
 * @summary Resolved through the `harness-sessions` service; the plugin only
 * verifies that a client-supplied `sessionId` exists.
 * @interface FilesSessionLog
 * @memberOf module:harness-files
 */
export interface FilesSessionLog {
  /**
   * @description Read a durable session
   * @param {string} sessionId - the session to read.
   * @param {...any} args - trailing contextual arguments.
   * @returns {Promise<any>} the session row; rejects when it is unknown.
   */
  getSession(sessionId: string, ...args: any[]): Promise<any>;
}

/**
 * @description Metadata of the plugin currently being registered
 * @interface FilesInstalledPlugin
 * @property {string} name - package name.
 * @property {string} version - installed version.
 * @property {string} directory - installation directory.
 * @memberOf module:harness-files
 */
export interface FilesInstalledPlugin {
  /** Package name of the installed plugin. */
  readonly name: string;
  /** Installed version of the plugin. */
  readonly version: string;
  /** Installation directory of the plugin. */
  readonly directory: string;
}

/**
 * @description Harness bundle context handed to {@link filesBundle.register}
 * @summary The same seam the terminal and workflow plugins consume: models,
 * event handlers, and controllers are registered through it so disposal
 * unwinds the plugin contribution.
 * @interface FilesBundleContext
 * @property {Context<any>} context - root decaf context used for service calls.
 * @property {FilesEventBus} bus - harness event bus.
 * @property {FilesSessionLog} sessions - durable session log.
 * @property {FilesToolRegistry} tools - harness tool registry.
 * @property {FilesInstalledPlugin} plugin - metadata of this plugin.
 * @memberOf module:harness-files
 */
export interface FilesBundleContext {
  /** Root decaf context used for service calls. */
  readonly context: Context<any>;
  /** Harness event bus. */
  readonly bus: FilesEventBus;
  /** Durable session log. */
  readonly sessions: FilesSessionLog;
  /** Harness tool registry. */
  readonly tools: FilesToolRegistry;
  /** Metadata of the plugin being registered. */
  readonly plugin: FilesInstalledPlugin;
  /**
   * @description Register a decaf model with the harness persistence layer
   * @param {any} model - the model class to register.
   * @param {Object} [options] - registration options.
   * @param {boolean} [options.always] - keep the model registered while the plugin is disabled.
   * @returns {Function} a disposer that unregisters the model.
   */
  registerModel(model: any, options?: { always?: boolean }): () => void;
  /**
   * @description Attach a cleanup callback to the plugin lifetime
   * @param {Function} disposer - called when the plugin is unloaded.
   * @returns {void}
   */
  effect(disposer: () => void): void;
  /**
   * @description Optionally register a Nest controller
   * @param {any} controller - the controller class to mount.
   * @param {Object} [options] - registration options.
   * @param {boolean} [options.always] - keep the controller reachable while the plugin is disabled.
   * @returns {Function} a disposer that unmounts the controller.
   */
  registerController?(
    controller: any,
    options?: { always?: boolean }
  ): () => void;
}

/**
 * @description Manifest of a harness plugin bundle
 * @summary Loaded by the harness `PluginLoaderService` from the package's
 * `decaf.plugin.bundles` manifest.
 * @interface FilesHarnessBundle
 * @property {string} name - bundle name.
 * @memberOf module:harness-files
 */
export interface FilesHarnessBundle {
  /** Bundle name reported by the loader. */
  readonly name: string;
  /**
   * @description Register the always-available part of the bundle
   * @summary Runs for every discovered plugin, even while disabled, so the
   * settings controller, settings model, and service stay available.
   * @param {FilesBundleContext} ctx - the harness bundle context.
   * @returns {void | Promise<void>}
   */
  registerAlways?(ctx: FilesBundleContext): void | Promise<void>;
  /**
   * @description Register the bundle against the harness context
   * @param {FilesBundleContext} ctx - the harness bundle context.
   * @returns {void | Promise<void>}
   */
  register(ctx: FilesBundleContext): void | Promise<void>;
}

/**
 * @description Action performed when opening a workspace path
 * @summary `open` launches the resolved path with the platform handler;
 * `reveal` selects it in the platform file manager (the parent directory on
 * Linux).
 * @typedef {"open" | "reveal"} FileOpenAction
 * @memberOf module:harness-files
 * @category Plugins
 */
export type FileOpenAction = "open" | "reveal";

/**
 * @description Request to open one workspace-relative path
 * @summary The path is resolved canonically inside the configured workspace
 * root before launch; `action` defaults to `open`.
 * @interface FileOpenRequest
 * @property {string} path - workspace-relative path to open or reveal.
 * @property {FileOpenAction} [action] - open action; defaults to `open`.
 * @memberOf module:harness-files
 * @category Plugins
 */
export interface FileOpenRequest {
  readonly path: string;
  readonly action?: FileOpenAction;
}

/**
 * @description Request to open one workspace-relative path of a registered workspace
 * @summary Accepted by `POST /files/open` when `workspaceId` is present. With
 * it the body is exact (no other key), the peer must be loopback, and the
 * reply path is workspace-relative.
 * @interface WorkspaceFileOpenRequest
 * @property {string} workspaceId - registered workspace id.
 * @property {string} path - workspace-relative path to open or reveal.
 * @property {FileOpenAction} [action] - open action; defaults to `open`.
 * @memberOf module:harness-files
 * @category Plugins
 */
export interface WorkspaceFileOpenRequest {
  /** Registered workspace id. */
  readonly workspaceId: string;
  /** Workspace-relative path to open or reveal. */
  readonly path: string;
  /** Open action; defaults to `open`. */
  readonly action?: FileOpenAction;
}

/**
 * @description Outcome of an open-path request
 * @summary Reports the canonical path and action used; `dryRun` is true when
 * the launcher was skipped by configuration or test options.
 * @interface FileOpenResult
 * @property {true} opened - always true for a completed request.
 * @property {string} path - canonical path that was opened or revealed.
 * @property {FileOpenAction} action - action that was applied.
 * @property {boolean} dryRun - true when no process was launched.
 * @memberOf module:harness-files
 * @category Plugins
 */
export interface FileOpenResult {
  readonly opened: true;
  readonly path: string;
  readonly action: FileOpenAction;
  readonly dryRun: boolean;
}
