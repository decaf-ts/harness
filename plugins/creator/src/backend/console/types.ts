/**
 * @description Supported creator console request actions.
 * @summary `install` adds a new plugin, `update` replaces an installed plugin,
 * and `remove` deletes an installed plugin. The action is derived from the
 * natural-language prompt unless the caller supplies it explicitly.
 * @typedef {"install" | "update" | "remove"} CreatorAction
 * @memberOf module:harness-creator
 * @category Plugins
 */
export type CreatorAction = "install" | "update" | "remove";

/**
 * @description Lifecycle states of a creator request.
 * @summary The happy path is `draft → planned → preview → approved → applied →
 * rolled_back`; `failed` records a stage error and `cancelled` is a terminal
 * state reachable from any non-applied status.
 * @typedef {"draft" | "planned" | "preview" | "approved" | "applied" | "rolled_back" | "failed" | "cancelled"} CreatorRequestStatus
 * @memberOf module:harness-creator
 * @category Plugins
 */
export type CreatorRequestStatus =
  | "draft"
  | "planned"
  | "preview"
  | "approved"
  | "applied"
  | "rolled_back"
  | "failed"
  | "cancelled";

/**
 * @description Outcome recorded for a creator audit event.
 * @summary `ok` marks a successful action, `denied` an explicit rejection,
 * `failed` a stage error, and `noop` an idempotent re-apply or rollback that
 * changed nothing.
 * @typedef {"ok" | "denied" | "failed" | "noop"} CreatorAuditOutcome
 * @memberOf module:harness-creator
 * @category Plugins
 */
export type CreatorAuditOutcome = "ok" | "denied" | "failed" | "noop";

/**
 * @description A single human-readable step in a creator plan.
 * @interface CreatorPlanStep
 * @memberOf module:harness-creator
 * @category Plugins
 */
export interface CreatorPlanStep {
  /** Stable machine id for the stage (for example `apply`). */
  id: string;
  /** Short human-readable title shown to the operator. */
  title: string;
  /** Optional elaboration describing what the step does or its limits. */
  detail?: string;
}

/**
 * @description Source of a creator proposal's files
 * @typedef CreatorSourceKind
 * @memberOf module:harness-creator
 * @category Plugins
 */
export type CreatorSourceKind = "scaffold" | "local" | "files";

/**
 * @description One authored source file in a creator proposal
 * @interface CreatorSourceFile
 * @memberOf module:harness-creator
 * @category Plugins
 */
export interface CreatorSourceFile {
  /** POSIX relative path confined to the package root. */
  path: string;
  /** UTF-8 text content; binary proposals use a local source directory. */
  content: string;
}

/**
 * @description Size and digest metadata for one creator source file
 * @interface CreatorSourceFileMeta
 * @memberOf module:harness-creator
 * @category Plugins
 */
export interface CreatorSourceFileMeta {
  /** POSIX relative path confined to the package root. */
  path: string;
  /** UTF-8 byte length. */
  size: number;
  /** SHA-256 digest of the content. */
  sha256: string;
}

/**
 * @description Outcome of one confined build, typecheck, or test step
 * @interface CreatorBuildStepResult
 * @memberOf module:harness-creator
 * @category Plugins
 */
export interface CreatorBuildStepResult {
  /** Package script name (`build`, `typecheck`, or `test`). */
  script: string;
  /** Executed argv (`npm run <script> --silent`). */
  argv: string[];
  /** Exit status, or `null` on timeout/signal. */
  exitCode: number | null;
  /** Wall-clock duration in milliseconds. */
  durationMs: number;
  /** Redacted bounded stdout tail. */
  stdoutTail: string;
  /** Redacted bounded stderr tail. */
  stderrTail: string;
  /** Whether the step was killed by a timeout. */
  timedOut: boolean;
}

/**
 * @description Aggregated result of the creator build stage
 * @interface CreatorBuildResult
 * @memberOf module:harness-creator
 * @category Plugins
 */
export interface CreatorBuildResult {
  /** Executed build/typecheck/test steps in order. */
  commands: CreatorBuildStepResult[];
  /** Informational note, for example when no scripts were declared. */
  note?: string;
  /** Total build stage duration in milliseconds. */
  durationMs?: number;
}

/**
 * @description Policy guardrail decision for a creator proposal
 * @interface CreatorPolicyDecision
 * @memberOf module:harness-creator
 * @category Plugins
 */
export interface CreatorPolicyDecision {
  /** Whether the proposal passed the protected-area guardrail. */
  allowed: boolean;
  /** Redacted violation labels, empty when allowed. */
  violations: string[];
  /** Number of files inspected. */
  checkedFiles: number;
}

/**
 * @description Optional parts of a scaffolded plugin; the server side always comes.
 * @interface CreatorPluginParts
 * @memberOf module:harness-creator
 * @category Plugins
 */
export interface CreatorPluginParts {
  /** A panel of the right panel. */
  screen: boolean;
  /** A settings model with its routes. */
  settings: boolean;
  /** A model tool. */
  tool: boolean;
}

/**
 * @description Immutable plan produced for a creator request.
 * @summary Captures the resolved action, plugin identity, provenance, ordered
 * steps, risks, and the `planHash` used to bind an approval to what was
 * previewed. The plan is redacted before it is stored or returned.
 * @interface CreatorPlan
 * @memberOf module:harness-creator
 * @category Plugins
 */
export interface CreatorPlan {
  /** What a scaffolded plugin gets; absent for `local` and `files` proposals. */
  parts?: CreatorPluginParts;
  /** Plan schema version; currently always `1`. */
  version: 1;
  /** The resolved request action. */
  action: CreatorAction;
  /** Validated lowercase npm package name of the target plugin. */
  pluginName: string;
  /** Optional registry URL used when installing the package. */
  registry?: string;
  /** Optional confined local source directory for an update/install. */
  source?: string;
  /** Whether the package is scaffolded from the prompt, copied locally, or authored as files. */
  sourceKind: CreatorSourceKind;
  /** SHA-256 over sorted authored source file hashes, when `sourceKind` is `files`. */
  filesDigest?: string;
  /** Redacted one-line summary of the plan. */
  summary: string;
  /** Ordered steps the pipeline executes for this action. */
  steps: CreatorPlanStep[];
  /** Human-readable risks surfaced before approval. */
  risks: string[];
  /** `env:`/`secret:` references extracted from the prompt, never their values. */
  secretReferences: string[];
  /** Epoch milliseconds when the plan was built. */
  createdAt: number;
  /** SHA-256 over the action, identity, provenance, and redacted prompt. */
  planHash: string;
}

/**
 * @description One file hashed in a sandboxed package tree.
 * @interface CreatorPreviewFile
 * @memberOf module:harness-creator
 * @category Plugins
 */
export interface CreatorPreviewFile {
  /** POSIX-style path relative to the package root. */
  path: string;
  /** File size in bytes. */
  size: number;
  /** SHA-256 digest, or `unhashed:<size>` when the file exceeds the hash cap. */
  sha256: string;
}

/**
 * @description Sanitized `decaf.plugin` manifest projection for a preview.
 * @interface CreatorPreviewManifest
 * @memberOf module:harness-creator
 * @category Plugins
 */
export interface CreatorPreviewManifest {
  /** Package name. */
  name: string;
  /** Package version. */
  version: string;
  /** Optional plugin id declared by the manifest. */
  id?: string;
  /** Optional manifest API version. */
  apiVersion?: number;
  /** Optional plugin entry module. */
  entry?: string;
  /** Declared bundle entrypoints. */
  bundles: string[];
  /** Declared plugin capabilities. */
  capabilities: string[];
}

/**
 * @description Result of scanning request and package content for secrets.
 * @interface CreatorSecretScan
 * @memberOf module:harness-creator
 * @category Plugins
 */
export interface CreatorSecretScan {
  /** Whether any secret pattern or reference was detected. */
  found: boolean;
  /** Sorted kinds of detected secrets (for example `openai-key`). */
  kinds: string[];
  /** Sorted `env:`/`secret:` references, never the referenced values. */
  secretReferences: string[];
}

/**
 * @description Preview of the sandboxed files an apply would produce.
 * @summary A preview is built from a hashed tree and a diff against the
 * installed state. It carries file metadata and a secret scan, never file
 * contents or secret values.
 * @interface CreatorPreview
 * @memberOf module:harness-creator
 * @category Plugins
 */
export interface CreatorPreview {
  /** Target plugin package name. */
  pluginName: string;
  /** Target plugin version. */
  version: string;
  /** Where the previewed content came from: scaffold, files, local copy, or installed package. */
  sourceKind: "scaffold" | "local" | "files" | "installed";
  /** Whether the plugin is already installed before the change. */
  baseState: "not-installed" | "installed";
  /** Sanitized manifest projection, when readable. */
  manifest?: CreatorPreviewManifest;
  /** Hashed files in the previewed tree. */
  files: CreatorPreviewFile[];
  /** Number of files in `files`. */
  fileCount: number;
  /** Whether hashing stopped early because of a configured limit. */
  truncated: boolean;
  /** Secret scan across the request metadata and scanned package files. */
  secretScan: CreatorSecretScan;
  /** Human-readable summary of the preview. */
  summary: string;
  /** Single digest over plugin identity, manifest, sorted file hashes, and capabilities. */
  digest: string;
  /** Confined build/test results when the build stage ran. */
  build?: CreatorBuildResult;
  /** Protected-area policy decision for the previewed content. */
  policy?: CreatorPolicyDecision;
  /** Epoch milliseconds when the preview was generated. */
  generatedAt: number;
}

/**
 * @description A single file-level change in a creator diff.
 * @interface CreatorDiffEntry
 * @memberOf module:harness-creator
 * @category Plugins
 */
export interface CreatorDiffEntry {
  /** POSIX-style path relative to the package root. */
  path: string;
  /** Change kind. */
  kind: "added" | "removed" | "changed";
  /** Prior SHA-256 digest, for removed or changed files. */
  beforeSha256?: string;
  /** New SHA-256 digest, for added or changed files. */
  afterSha256?: string;
  /** Prior size in bytes, for removed or changed files. */
  beforeSize?: number;
  /** New size in bytes, for added or changed files. */
  afterSize?: number;
}

/**
 * @description File-level diff between the installed and previewed state.
 * @interface CreatorDiff
 * @memberOf module:harness-creator
 * @category Plugins
 */
export interface CreatorDiff {
  /** Whether the diff is measured against an installed or absent plugin. */
  base: "not-installed" | "installed";
  /** Request action the diff belongs to. */
  action: CreatorAction;
  /** Sorted file-level changes. */
  entries: CreatorDiffEntry[];
  /** Number of added files. */
  added: number;
  /** Number of removed files. */
  removed: number;
  /** Number of changed files. */
  changed: number;
  /** Whether either tree was scanned with a truncated result. */
  truncated: boolean;
  /** Human-readable `added/changed/removed` summary. */
  summary: string;
  /** Epoch milliseconds when the diff was generated. */
  generatedAt: number;
}

/**
 * @description Explicit operator approval recorded for a request.
 * @interface CreatorApproval
 * @memberOf module:harness-creator
 * @category Plugins
 */
export interface CreatorApproval {
  /** Whether the request was approved. */
  approved: boolean;
  /** Redacted actor label derived from the verified human credential or nonce. */
  actor: string;
  /** Optional redacted approval note. */
  note?: string;
  /** Digest of the exact preview the approver saw. */
  previewDigest: string;
  /** Epoch milliseconds when the decision was recorded. */
  at: number;
}

/**
 * @description Sanitized view of the plugin returned by the loader after apply.
 * @interface CreatorApplyPlugin
 * @memberOf module:harness-creator
 * @category Plugins
 */
export interface CreatorApplyPlugin {
  /** Installed plugin name. */
  name: string;
  /** Installed plugin version. */
  version: string;
  /** Whether the plugin is enabled after apply; installation never auto-enables. */
  enabled: boolean;
  /** Bundle names registered by the plugin; empty while it is not enabled. */
  bundles: string[];
  /** Optional trust model reported by the loader. */
  trustModel?: string;
}

/**
 * @description Recorded result of an apply stage.
 * @summary Applying is idempotent and audited. `idempotencyKey` is derived from
 * the request id, plan hash, and approval time so a repeated apply resolves to
 * the same outcome.
 * @interface CreatorApply
 * @memberOf module:harness-creator
 * @category Plugins
 */
export interface CreatorApply {
  /** Terminal status marker; always `applied`. */
  status: "applied";
  /** Action that was applied. */
  action: CreatorAction;
  /** Target plugin name. */
  pluginName: string;
  /** Redacted actor label derived from the verified human credential or nonce. */
  actor?: string;
  /** Sanitized installed plugin details, absent on a no-op. */
  plugin?: CreatorApplyPlugin;
  /** Version this request put in place, used to guard rollback against newer installs. */
  appliedVersion?: string;
  /** Version present before an update or removal. */
  previousVersion?: string;
  /** Whether the plugin was enabled before an update or removal. */
  previousEnabled?: boolean;
  /** Whether that version had the link to the harness packages; its restore gets it again. */
  previousLinked?: boolean;
  /** Whether the apply changed nothing (for example removing an absent plugin). */
  noop: boolean;
  /** Whether a rollback backup/snapshot is available for this apply. */
  rollbackAvailable?: boolean;
  /** Stable key that makes a repeated apply idempotent. */
  idempotencyKey: string;
  /** Epoch milliseconds when the apply completed. */
  at: number;
}

/**
 * @description Recorded result of a rollback stage.
 * @interface CreatorRollback
 * @memberOf module:harness-creator
 * @category Plugins
 */
export interface CreatorRollback {
  /** Terminal status marker; always `rolled_back`. */
  status: "rolled_back";
  /** Action that was rolled back. */
  action: CreatorAction;
  /** Target plugin name. */
  pluginName: string;
  /** Redacted actor label derived from the verified human credential or nonce. */
  actor?: string;
  /** Stable key that makes a repeated rollback idempotent. */
  idempotencyKey: string;
  /** Epoch milliseconds when the rollback completed. */
  at: number;
}

/**
 * @description Redacted, client-facing projection of a creator request.
 * @summary Every string is passed through the redactor, so no secret value is
 * exposed in the plan, preview, diff, approval, apply, rollback, or error.
 * @interface CreatorRequestView
 * @memberOf module:harness-creator
 * @category Plugins
 */
export interface CreatorRequestView {
  /** Request identifier (UUID). */
  id: string;
  /** Redacted natural-language request. */
  prompt: string;
  /** Resolved request action. */
  action: CreatorAction;
  /** Redacted target package name, when known. */
  target?: string;
  /** Redacted registry URL, when supplied. */
  registry?: string;
  /** Current lifecycle status. */
  status: CreatorRequestStatus;
  /** Plan, once planned. */
  plan?: CreatorPlan;
  /** Sandbox preview, once built. */
  preview?: CreatorPreview;
  /** File-level diff, once built. */
  diff?: CreatorDiff;
  /** Recorded approval, once approved or rejected. */
  approval?: CreatorApproval;
  /** Apply result, once applied. */
  apply?: CreatorApply;
  /** Rollback result, once rolled back. */
  rollback?: CreatorRollback;
  /** Redacted last error message, when the request failed. */
  error?: string;
  /** Whether rollback is available for an applied request. */
  rollbackAvailable?: boolean;
  /** Authored proposal file metadata (hashes only, never content). */
  sourceFiles?: CreatorSourceFileMeta[];
  /** Epoch milliseconds when the request was created. */
  createdAt: number;
  /** Epoch milliseconds when the request was last updated. */
  updatedAt: number;
}

/**
 * @description Redacted, client-facing projection of an audit event.
 * @interface CreatorAuditView
 * @memberOf module:harness-creator
 * @category Plugins
 */
export interface CreatorAuditView {
  /** Audit event identifier. */
  id: string;
  /** Request the event belongs to. */
  requestId: string;
  /** Pipeline stage (for example `plan`, `apply`, `rollback`). */
  stage: string;
  /** Action recorded for the stage. */
  action: string;
  /** Stage outcome. */
  outcome: CreatorAuditOutcome;
  /** Optional redacted message. */
  message?: string;
  /** Optional redacted metadata (identifiers, counts, hashes). */
  metadata?: Record<string, unknown>;
  /** Epoch milliseconds when the event was recorded. */
  createdAt: number;
}

/**
 * @description Body accepted when creating a creator request.
 * @summary Fields are `unknown` because they arrive from the HTTP layer and are
 * validated by the planner; each is coerced or rejected there.
 * @interface CreateCreatorRequestInput
 * @memberOf module:harness-creator
 * @category Plugins
 */
export interface CreateCreatorRequestInput {
  /** Natural-language request; required and limited to 4000 characters. */
  prompt?: unknown;
  /** Optional explicit action; inferred from the prompt when omitted. */
  action?: unknown;
  /** Optional target package name. */
  target?: unknown;
  /** Optional http(s) registry URL. */
  registry?: unknown;
  /** Optional local source directory, confined to the configured roots. */
  source?: unknown;
  /** Optional authored proposal files materialized in the per-request sandbox. */
  files?: unknown;
}

/**
 * @description Body accepted when planning a request.
 * @interface PlanCreatorRequestInput
 * @memberOf module:harness-creator
 * @category Plugins
 */
export interface PlanCreatorRequestInput {
  /** Parts of a scaffolded plugin; what is left out is read from the prompt. */
  parts?: Partial<Record<keyof CreatorPluginParts, unknown>>;
  /** Optional explicit action overriding the request. */
  action?: unknown;
  /** Optional target package name overriding the request. */
  target?: unknown;
  /** Optional registry URL overriding the request. */
  registry?: unknown;
  /** Optional local source directory for the plan. */
  source?: unknown;
  /** Optional authored proposal files overriding the persisted source files. */
  files?: unknown;
}

/**
 * @description Body accepted when approving a request.
 * @interface ApproveCreatorRequestInput
 * @memberOf module:harness-creator
 * @category Plugins
 */
export interface ApproveCreatorRequestInput {
  /** Approval decision; must be an explicit boolean (`{}` is rejected, not approved). */
  approved?: unknown;
  /** Verified actor supplied by the server after authenticating the human; never trusted from the HTTP body. */
  actor?: unknown;
  /** Optional note recorded with the decision. */
  note?: unknown;
  /** Optional digest of the preview the approver saw; a mismatch is rejected with 409. */
  previewDigest?: unknown;
}

/**
 * @description Input accepted when applying or rolling back a request.
 * @interface CreatorMutationInput
 * @memberOf module:harness-creator
 * @category Plugins
 */
export interface CreatorMutationInput {
  /** Verified actor supplied by the server after authenticating the human. */
  actor?: unknown;
}

/**
 * @description Sanitized status of a plugin as reported by the harness loader.
 * @interface CreatorPluginStatus
 * @memberOf module:harness-creator
 * @category Plugins
 */
export interface CreatorPluginStatus {
  /** Plugin name. */
  name: string;
  /** Installed version. */
  version: string;
  /** Installed package directory. */
  directory: string;
  /** Bundle names registered by the plugin; empty while it is not enabled. */
  bundles: readonly string[];
  /** Whether the plugin is enabled. */
  enabled: boolean;
  /** Optional trust model reported by the loader. */
  trustModel?: string;
  /** Optional loader error reported for the plugin. */
  error?: string;
}

/**
 * @description Options accepted when installing a plugin through the loader.
 * @interface CreatorPluginInstallOptions
 * @memberOf module:harness-creator
 * @category Plugins
 */
export interface CreatorPluginInstallOptions {
  /** Optional registry URL to install from. */
  registry?: string;
  /** Optional install root override. */
  root?: string;
}

/**
 * @description Minimal subset of the harness plugin loader the console uses.
 * @summary The creator console mounts only when the host exposes an object with
 * this shape. Install is approval-gated by the pipeline; it never enables a
 * plugin, and `setEnabled` is optional.
 * @interface CreatorPluginOperations
 * @memberOf module:harness-creator
 * @category Plugins
 */
export interface CreatorPluginOperations {
  /**
   * @description List the plugins known to the loader.
   * @param {...any} args Trailing decaf contextual arguments forwarded by the loader.
   * @return {Promise<CreatorPluginStatus[]>} the sanitized plugin statuses.
   */
  status(...args: any[]): Promise<CreatorPluginStatus[]>;
  /**
   * @description Install a plugin package without enabling it.
   * @param {string} spec The package spec or confined local directory to install.
   * @param {CreatorPluginInstallOptions} [options] Install options.
   * @param {...any} args Trailing decaf contextual arguments forwarded by the loader.
   * @return {Promise<CreatorPluginStatus>} the installed plugin status.
   */
  install(
    spec: string,
    options?: CreatorPluginInstallOptions,
    ...args: any[]
  ): Promise<CreatorPluginStatus>;
  /**
   * @description Remove an installed plugin.
   * @param {string} name The plugin name to remove.
   * @param {...any} args Trailing decaf contextual arguments forwarded by the loader.
   * @return {Promise<CreatorPluginStatus>} the removed plugin status.
   */
  remove(name: string, ...args: any[]): Promise<CreatorPluginStatus>;
  /**
   * @description Enable or disable an installed plugin.
   * @param {string} name The plugin name to toggle.
   * @param {boolean} enabled The desired enabled state.
   * @param {...any} args Trailing decaf contextual arguments forwarded by the loader.
   * @return {Promise<CreatorPluginStatus>} the updated plugin status.
   */
  setEnabled?(
    name: string,
    enabled: boolean,
    ...args: any[]
  ): Promise<CreatorPluginStatus>;
}
