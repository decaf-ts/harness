/**
 * @module harness-hooks/shared/contracts
 * @description Wire contracts of the hooks plugin shared by the backend and the
 * Hooks settings section.
 * @summary Defines the hook dialect vocabulary, the dialect-neutral
 * {@link HookOutput} every hook point speaks, the persisted settings shape,
 * the source listing returned by `GET /hooks/sources` and the transport
 * contract the settings component consumes.
 */

import type {
  HookEntriesResponse,
  HookEntry,
  HookInput,
  HookPatch,
  HookScopeRef,
} from "./store.js";

/** Supported hook configuration dialects. */
export type HookDialect = "claude-code" | "codex";

/** Scope of one configured hook source file. */
export type HookSourceScope = "user" | "project";

/** Status reported for one hook source file. */
export type HookSourceStatus = "loaded" | "untrusted" | "missing" | "invalid";

/**
 * @description The decision a single hook produced
 * @summary `block` comes from exit code 2 or a top-level `decision: "block"`;
 * `allow`/`deny`/`ask` come from `hookSpecificOutput.permissionDecision`; `none`
 * means the hook expressed no decision.
 */
export type HookDecision = "allow" | "deny" | "ask" | "block" | "none";

/**
 * @description Dialect-neutral outcome decoded from one hook process run
 * @summary Every hook point speaks this document. `decision` is always
 * present; the remaining fields carry the recognized structured-output fields
 * and the captured process output.
 * @interface HookOutput
 * @category Hooks
 */
export interface HookOutput {
  /** Decoded decision (`none` when the hook expressed none). */
  decision: HookDecision;
  /** Process exit code, or `null` when the hook could not run or timed out. */
  exitCode: number | null;
  /** Trimmed stderr. */
  stderr: string;
  /** Trimmed stdout. */
  stdout: string;
  /** Whether the hook asked to halt explicitly (`false` halts). */
  continue?: boolean;
  /** Reason accompanying `continue: false`. */
  stopReason?: string;
  /** Reason accompanying the decision. */
  reason?: string;
  /** `hookSpecificOutput.hookEventName`, kept even on a mismatch. */
  hookEventName?: string;
  /** Extra context for the next request, capped at 10 000 characters. */
  additionalContext?: string;
  /** Warning surfaced to the user (recorded only, never honored). */
  systemMessage?: string;
  /** Requested tool-input rewrite (recorded only, never honored). */
  updatedInput?: Record<string, unknown>;
  /** Whether the hook timed out. */
  timedOut?: boolean;
  /** Non-blocking diagnostic for a failed or invalid run. */
  warning?: string;
}

/**
 * @description One configured command hook
 * @interface CommandHook
 * @category Hooks
 */
export interface CommandHook {
  /** Shell command line to run. */
  command: string;
  /** Optional per-hook timeout in seconds (overrides the default). */
  timeoutSec?: number;
}

/**
 * @description One matcher group of a hook event
 * @summary An absent, empty or `*` matcher matches everything.
 * @interface MatcherGroup
 * @category Hooks
 */
export interface MatcherGroup {
  matcher?: string;
  hooks: CommandHook[];
}

/**
 * @description One configured hook source entry
 * @interface HookSourceConfig
 * @category Hooks
 */
export interface HookSourceConfig {
  /** Stable source identity within the settings document. */
  id: string;
  /** Whether the source is a user or a project file. */
  scope: HookSourceScope;
  /** Dialect used to parse and run the file. */
  dialect: HookDialect;
  /** Configured path, possibly using `~` or `<workspace>` placeholders. */
  path: string;
}

/**
 * @description Persisted hooks plugin configuration
 * @interface HooksSettings
 * @category Hooks
 */
export interface HooksSettings {
  /** Master switch: while false no hook process is ever spawned. */
  enabled: boolean;
  /** Default per-hook timeout in seconds (1-600). */
  defaultTimeoutSec: number;
  /** Character cap for the persisted stderr summary (100-10 000). */
  stderrSummaryMaxChars: number;
  /** Forced continuations a Stop hook may request per turn (0-10). */
  maxStopContinuations: number;
  /** Extra environment variable names passed through to hook processes. */
  envPassthrough: string[];
  /** Project directory override for `${CLAUDE_PROJECT_DIR}` (empty = session cwd). */
  projectDir: string;
  /** Plugin root for `${CLAUDE_PLUGIN_ROOT}` (empty = unset). */
  pluginRoot: string;
  /** Configured hook sources in config order. */
  sources: HookSourceConfig[];
}

/**
 * @description One row returned by `GET /hooks/sources`
 * @interface HookSourceView
 * @category Hooks
 */
export interface HookSourceView {
  readonly id: string;
  readonly scope: HookSourceScope;
  readonly dialect: HookDialect;
  /** Configured path as written in the settings. */
  readonly path: string;
  /** Resolved absolute path, when it could be resolved. */
  readonly resolvedPath?: string;
  readonly status: HookSourceStatus;
  /** Event names found in the file (empty when missing or invalid). */
  readonly events: string[];
  /** Number of handlers skipped for being unsupported. */
  readonly skipped: number;
  /** SHA-256 of the file bytes when readable. */
  readonly sha256?: string;
  /** Workspace the row belongs to (project rows are resolved per workspace). */
  readonly workspace: string;
  /** Command lines of the source, shown read-only for untrusted files. */
  readonly commands?: string[];
  /** Validation or parse problem when the status is `invalid`. */
  readonly error?: string;
}

/**
 * @description Response body of `GET /hooks/sources`
 * @interface HookSourcesResponse
 * @category Hooks
 */
export interface HookSourcesResponse {
  readonly sources: HookSourceView[];
  readonly settings: HooksSettings;
  readonly workspace: string;
  /** Every command line across the listed sources, in source order. */
  readonly commands: string[];
}

/**
 * @description Request body of `POST /hooks/trust`
 * @interface HookTrustRequest
 * @category Hooks
 */
export interface HookTrustRequest {
  workspace: string;
  sourceId: string;
  sha256: string;
}

/**
 * @description Request body of `DELETE /hooks/trust`
 * @interface HookUntrustRequest
 * @category Hooks
 */
export interface HookUntrustRequest {
  workspace: string;
  sourceId: string;
}

/**
 * @description Trust response body
 * @interface HookTrustResponse
 * @category Hooks
 */
export interface HookTrustResponse {
  readonly trusted: boolean;
}

/**
 * @description Plugin status subset read by the settings section
 * @interface HookPluginStatus
 * @category Hooks
 */
export interface HookPluginStatus {
  readonly name?: string;
  readonly id?: string;
  readonly enabled: boolean;
  readonly config?: Record<string, unknown>;
}

/**
 * @description Transport the Hooks settings section uses to reach the server
 * @summary Implemented by the default HTTP client and replaceable through the
 * injection token in `ui/transport/`.
 * @interface HooksSettingsTransport
 * @category Hooks
 */
export interface HooksSettingsTransport {
  /** List resolved sources plus the effective settings. */
  sources(workspace?: string): Promise<HookSourcesResponse>;
  /** Trust a project source file at its current sha256. */
  trust(request: HookTrustRequest): Promise<HookTrustResponse>;
  /** Remove the trust of a project source file. */
  untrust(request: HookUntrustRequest): Promise<HookTrustResponse>;
  /** Save the plugin configuration through the config route. */
  saveConfig(config: HooksSettings): Promise<HookPluginStatus>;
  /** Enable the hooks plugin (used when the toggle turns it on while off). */
  enablePlugin(): Promise<HookPluginStatus>;
  /** Read the hooks plugin status, including its saved configuration. */
  pluginStatus(): Promise<HookPluginStatus | undefined>;
  /** Managed hooks, projects and import candidates of one scope. */
  entries(scope: HookScopeRef): Promise<HookEntriesResponse>;
  /** Create a hook; it is switched on only when `confirmed`. */
  createHook(body: HookScopeRef & HookInput & { confirmed?: boolean }): Promise<HookEntry>;
  /** Edit or switch a hook; switching on needs `confirmed`. */
  updateHook(id: string, body: HookScopeRef & HookPatch & { confirmed?: boolean }): Promise<HookEntry>;
  /** Delete a hook. */
  deleteHook(id: string, scope: HookScopeRef): Promise<{ id: string }>;
  /** Import one candidate, switched off. */
  importHook(body: HookScopeRef & { candidateId: string }): Promise<HookEntry>;
}
