import type { ILastUsedModels } from "@decaf-ts/harness/shared";
import { HttpClient, HttpErrorResponse } from "@angular/common/http";
import type {
  HarnessGeneralValues,
  HarnessWorkspaceValues,
  WorkspaceApprovalRequest,
  WorkspaceSessionPermission,
} from "@harness/ui";
import { Injectable, inject } from "@angular/core";
import type {
  FlowStepContribution,
  LocaleNamespaceContribution,
  PageContribution,
  PanelContribution,
  ThemeContribution,
} from "@decaf-ts/ui-decorators/plugin";
import type {
  TerminalApprovalDecision,
  TerminalInteractionKind,
  TerminalInteractionSnapshot,
  TerminalQuestionResult,
} from "@decaf-ts/for-angular/terminal";
import type {
  SessionAutoResumeDecision,
  SessionAutoResumeView,
} from "@harness/ui";
import { HARNESS_RECOVERY_DESCRIPTOR } from "./harness-recovery.contract";
import { Logging } from "@decaf-ts/logging";
import { firstValueFrom } from "rxjs";
import {
  HarnessError,
} from "@decaf-ts/harness/shared";
import type {
  BrandingTarget,
  CommandDescriptor,
  CommandExecution,
  CommandSubmitAttachment,
  FeedbackCategory,
  GoalRef,
  GoalView,
  LlmProviderDescriptor,
  SkillCatalogEntry,
  SkillSourceView,
} from "@decaf-ts/harness/shared";
import type { AtFileSettings, AtFileSettingsUpdate } from "@decaf-ts/harness-files/ui";
import { generalSettingsValues } from "@decaf-ts/harness-core/ui";
import { DcfHarnessNoticesService } from "@decaf-ts/harness-core/ui/shell";
import type { GeneralSettingsValues } from "@decaf-ts/harness-core/ui";
import { workspaceSettingsValues } from "@decaf-ts/harness-workspaces/ui";
import type { WorkspaceSettingsValues } from "@decaf-ts/harness-workspaces/ui";
import { asError } from "../utils/errors";
import { chatMessageBody } from "../transport/chat-message-body";
import type { ChatMessageAttachment, ChatMessageModelSelection } from "../transport/chat-message-body";
import { Environment } from "../../environments/environment";
import type { HarnessUiEnv } from "../../environments/types";

/** One durable harness session as returned by the REST surface. */
export interface HarnessSession {
  sessionId: string;
  title: string;
  createdAt: string | Date;
  updatedAt: string | Date;
  model: string;
  /** Provider id associated with the session when known. */
  provider?: string;
  /** Reasoning effort of the last message, when one was chosen. */
  reasoningEffort?: string;
  status: string;
  /** Project scope when the session belongs to a project. */
  projectId?: string;
  /** Workspace scope when the session is bound to a workspace folder. */
  workspaceId?: string;
  /** Task/graph subtree root when the session was opened from a graph. */
  rootTaskId?: string;
  /** Session-specific settings; absent when the session has none. */
  settings?: Record<string, unknown>;
}

/**
 * @description Server-side graph-involvement signal for a session
 * @summary Reports whether the session called workflows, involves agent teams,
 * or owns task-graph work, so the client can hide the graph panel for a normal
 * conversation. Mirrors the BE-domain `/sessions/:id/graph` payload.
 * @interface HarnessGraphSignal
 * @category Client
 */
export interface HarnessGraphSignal {
  /** Session the signal describes. */
  sessionId: string;
  /** Whether the session involves workflows, agent teams, or task graphs. */
  involved: boolean;
  /** Whether workflow lifecycle events or tools were detected. */
  workflows: boolean;
  /** Whether agent-team lifecycle events or tools were detected. */
  agentTeams: boolean;
  /** Whether task-graph work was detected. */
  tasks: boolean;
  /** Human-readable reasons supporting the involvement flag. */
  reasons: string[];
  /** Task ids contributing to graph involvement. */
  taskIds: string[];
  /** Workflow ids contributing to graph involvement. */
  workflowIds: string[];
  /** Agent-team ids contributing to graph involvement. */
  teamIds: string[];
}

/** One application discovered by the open-with plugin. */
export interface HarnessOpenWithApp {
  id: string;
  name: string;
  kind: "file-manager" | "terminal" | "editor";
  icon: string | null;
}

/** Catalog response returned by `GET /open-with/apps`. */
export interface HarnessOpenWithApps {
  apps: HarnessOpenWithApp[];
}

/** Result of a successful `POST /open-with/launch`. */
export interface HarnessOpenWithLaunch {
  opened: true;
  appId: string;
  appName: string;
}

/** Request body for `POST /sessions/:id/rewind` (P1-2). */
export interface HarnessRewindRequest {
  /** Durable id of the `user/message` event to retract. */
  retractedUserMessageId: string;
}

/** Request body for `POST /sessions/:id/fork`. */
export interface HarnessForkRequest {
  /** Durable id of the `assistant/message` or `user/message` event to fork at. */
  messageId: string;
  /** Optional child title; defaults to the source title. */
  title?: string;
}

/** Result of `POST /sessions/:id/fork`. */
export interface HarnessForkResult {
  /** Child session the fork created. */
  sessionId: string;
  /** Source session that keeps its history and stays active. */
  sourceSessionId: string;
  /** Inclusive durable boundary seq copied into the child. */
  boundarySeq: number;
}

/** Normalized result of `POST /sessions/:id/rewind` (P1-2). */
export interface HarnessRewindResult {
  /** Source session the rewind forked from. */
  sourceSessionId: string;
  /** Child session that continues in the source's place. */
  childSessionId: string;
  /** Whether the source archive committed. */
  sourceArchived: boolean;
  /** Child row when the server returned it. */
  child?: HarnessSession;
}

/**
 * Normalize a rewind response across the backend contract variants.
 * @summary The rewind plugin returns the Decaf fork result (`childSessionId`),
 * while the upstream contract names the child `newSessionId`. Accept both so a
 * small contract drift does not strand the UI.
 * @param {Record<string, any>} raw - the JSON response body.
 * @param {string} sourceSessionId - the source session id.
 * @return {HarnessRewindResult} the normalized result.
 * @function normalizeRewindResult
 */
function normalizeRewindResult(
  raw: Record<string, any> | null | undefined,
  sourceSessionId: string,
): HarnessRewindResult {
  const body = raw ?? {};
  const childSessionId = String(
    body["childSessionId"] ??
      body["newSessionId"] ??
      body["session"]?.sessionId ??
      "",
  );
  const child =
    body["session"] && typeof body["session"] === "object"
      ? (body["session"] as HarnessSession)
      : undefined;
  return {
    sourceSessionId: String(body["sourceSessionId"] ?? sourceSessionId),
    childSessionId,
    sourceArchived: Boolean(body["sourceArchived"] ?? true),
    ...(child ? { child } : {}),
  };
}

/** Aggregate cost totals returned by `GET /ai/cost/totals`. */
export interface CostTotals {
  totalCost: number;
  currency: string;
  inputTokens: number;
  outputTokens: number;
  calls: number;
}

/** Scope a budget applies to: the whole company or one project. */
export type HarnessBudgetScope = "company" | "project";
/** Computed state of a budget against its warning and hard-stop thresholds. */
export type HarnessBudgetState = "unset" | "ok" | "warning" | "hard-stop";

/** Per-provider cap usage folded into a `GET /ai/budget` view. */
export interface HarnessBudgetProviderUsage {
  provider: string;
  cap: number | null;
  spent: number;
  currency: string;
  usageRatio: number | null;
  state: HarnessBudgetState;
}

/** Effective budget view returned by `GET`/`PUT /ai/budget`. */
export interface HarnessBudgetView {
  scope: HarnessBudgetScope;
  projectId: string | null;
  limit: number;
  currency: string;
  warningThreshold: number;
  hardStopThreshold: number;
  providerCaps: Record<string, number>;
  spent: number;
  spentCurrency: string;
  warningAt: number;
  hardStopAt: number;
  usageRatio: number;
  state: HarnessBudgetState;
  providerUsage: HarnessBudgetProviderUsage[];
  updatedAt: string | null;
}

/** Mutable budget fields accepted by `PUT /ai/budget`. */
export interface HarnessBudgetUpdate {
  scope?: HarnessBudgetScope;
  projectId?: string;
  limit?: number;
  currency?: string;
  warningThreshold?: number;
  hardStopThreshold?: number;
  providerCaps?: Record<string, number>;
}

/** Logical routing role used to select a model for a request. */
export type HarnessRoutingRole = "primary" | "cheap" | "fallback";

/** Ordered list of the routing roles accepted by the routing API. */
export const HARNESS_ROUTING_ROLES: readonly HarnessRoutingRole[] = [
  "primary",
  "cheap",
  "fallback",
];

/** Provider/model pair configured for one routing role. */
export interface HarnessRoutingRoleSelection {
  provider?: string;
  model?: string;
}

/** Routing policy mapping each role to an optional provider/model selection. */
export interface HarnessRoutingPolicy {
  primary?: HarnessRoutingRoleSelection;
  cheap?: HarnessRoutingRoleSelection;
  fallback?: HarnessRoutingRoleSelection;
}

/** Resolved provider/model chosen for a role, with an optional reason. */
export interface HarnessRoutingSelection {
  provider: string;
  model: string;
  role: HarnessRoutingRole;
  reason?: string;
}

/** Effective routing plan returned by `GET`/`PUT /ai/routing`. */
export interface HarnessRoutingPlan {
  configured: boolean;
  plan: Partial<Record<HarnessRoutingRole, HarnessRoutingSelection>>;
  reason?: string;
}

/** A durable attachment projected for the client (no storage internals). */
export interface HarnessAttachment {
  id: string;
  filename: string;
  contentType: string;
  size: number;
  sha256: string;
  createdAt: number;
  url: string;
}

/** The file-like shape accepted by the attachment upload transport. */
export interface HarnessFileLike {
  name: string;
  type?: string;
  arrayBuffer(): Promise<ArrayBuffer>;
}

/** A programmatic attachment upload payload. */
export interface HarnessAttachmentUpload {
  filename: string;
  contentType?: string;
  data: ArrayBuffer | Uint8Array | string;
}

/** One durable session event as returned by `GET /sessions/:id/events`. */
export interface HarnessSessionEvent {
  id: string;
  sessionId: string;
  seq: number;
  type: string;
  payload: Record<string, any>;
  ts: number;
}

/** One restart-safe page of a session's durable history. */
export interface HarnessSessionHistoryPage {
  sessionId: string;
  records: HarnessSessionEvent[];
  hasMore: boolean;
  cursor: number;
}

/**
 * One command catalogue row: the door-2 descriptor returned by
 * `GET /sessions/:id/commands` and `GET /commands`, plus the optional palette
 * fields only the global catalogue carries.
 */
export interface HarnessCommandDescriptor extends CommandDescriptor {
  label?: string;
  title?: string;
}

/** Result of dispatching a plugin slash command. */
export interface HarnessCommandDispatchResult {
  commandId: string;
  pluginId?: string;
  result: unknown;
  durationMs: number;
  sessionId?: string;
}

/** One installed plugin as returned by `GET /plugins`. */
export interface HarnessPluginStatus {
  /** Package name, for example `@decaf-ts/harness-terminal`. */
  name: string;
  /** Stable manifest id, for example `terminal`; absent on older servers. */
  id?: string;
  version: string;
  directory: string;
  bundles: readonly string[];
  enabled: boolean;
  /** Part of the application: it cannot be turned off. */
  locked?: boolean;
  error?: string;
  approvalChannel?: "interactive" | "unavailable";
}

/** One contribution owned by a plugin, as shown in its contribution map. */
export interface HarnessPluginContributionView {
  kind: string;
  id: string;
  label?: string;
  description?: string;
  location?: string;
  type?: string;
  path?: string;
  slot?: string;
  order?: number;
}

/** One live contribution in the engine-generated README catalogue. */
export interface HarnessPluginCatalogueEntry {
  surface: string;
  id: string;
  label: string;
  description: string;
  location: string;
  type: string;
  order?: number;
}

/** Per-plugin README, metadata, and contribution map from `GET /plugins/:id/detail`. */
export interface HarnessPluginDetail {
  name: string;
  id: string;
  version: string;
  enabled: boolean;
  trustModel: string;
  bundles: string[];
  capabilities: string[];
  description?: string;
  readme?: string;
  packageReadme?: string;
  generatedReadme?: string;
  readmeTruncated: boolean;
  changelog?: string;
  changelogTruncated: boolean;
  contributions: HarnessPluginContributionView[];
  catalogue: HarnessPluginCatalogueEntry[];
  catalogueTruncated: boolean;
  versions: { version: string; current: boolean }[];
  error?: string;
}

/** One settings section the server publishes, of a plugin that is on or off. */
export interface HarnessSettingsSection {
  /** Manifest id of the plugin, matched with `HarnessPlugin.id`. */
  pluginId: string;
  /** Id of the `@panel` of its settings model. */
  id: string;
  title: string;
  description?: string;
  order?: number;
  enabled: boolean;
}

/** The revisioned client-plane contribution catalog. */
export interface HarnessContributionCatalog {
  catalogRevision: number;
  panels: PanelContribution[];
  pages: PageContribution[];
  flow: FlowStepContribution[];
  theme: ThemeContribution[];
  locales: LocaleNamespaceContribution[];
  /** Absent from a server older than this client. */
  settings?: HarnessSettingsSection[];
  llmProviders?: LlmProviderDescriptor[];
  byKind?: Record<string, readonly unknown[]>;
}

/** One catalogued skill as returned by `GET /skills`. */
export interface HarnessSkillSummary {
  name: string;
  description: string;
  source: string;
  path?: string;
}

/** The singleton settings document returned by `GET /settings`. */
export interface HarnessSettingsDocument {
  id: string;
  values: Record<string, any>;
  updatedAt: string | Date;
}

/** One indexed workspace entry returned by `GET /files/search`. */
export interface HarnessFileEntry {
  path: string;
  relative: string;
  kind: "file" | "dir";
}

/** Workspace path index returned by `GET /files/search`. */
export interface HarnessWorkspaceIndex {
  files: HarnessFileEntry[];
  truncated: boolean;
}

/** with-ai unlock state as returned by `GET /creator/status`. */
export interface HarnessCreatorStatus {
  unlocked: boolean;
  provider?: string | null;
  skills?: number;
  revision?: number;
  source?: "env" | "ui" | null;
}

/** One curated marketplace entry merged with live installed state. */
export interface HarnessMarketplaceEntry {
  id: string;
  packageName: string;
  name: string;
  description: string;
  category: string;
  npm: string;
  source: string;
  homepage?: string;
  bundled: boolean;
  tags?: readonly string[];
  installed: boolean;
  enabled: boolean;
  detailPath: string;
  install: {
    approvalGated: true;
    tool: "harness_plugins";
    action: "install";
    npm: string;
  };
}

/** The curated marketplace catalog view from `GET /marketplace/catalog`. */
export interface HarnessMarketplaceCatalog {
  catalogRevision: number;
  entries: HarnessMarketplaceEntry[];
}

/** Read state of one inbox item. */
export type HarnessInboxStatus = "unread" | "read";

/** Severity of one inbox item. */
export type HarnessInboxSeverity = "info" | "success" | "warning" | "error";

/** Public projection of one inbox item. */
export interface HarnessInboxItem {
  id: string;
  kind: string;
  title: string;
  body?: string;
  severity: HarnessInboxSeverity;
  status: HarnessInboxStatus;
  category: string;
  sessionId?: string;
  refId?: string;
  occurredAt: number;
  readAt?: number;
}

/** Unread badge totals from `GET /inbox/badge`. */
export interface HarnessInboxBadge {
  unread: number;
  total?: number;
  byCategory?: Record<string, number>;
}

/** One audit entry from `GET /audit`. */
export interface HarnessAuditEntry {
  id: string;
  at: number;
  category: string;
  action: string;
  summary: string;
  actor?: string;
  sessionId?: string;
  refId?: string;
  severity?: HarnessInboxSeverity;
  details?: Record<string, unknown>;
}

/** Audit totals from `GET /audit/count`. */
export interface HarnessAuditCount {
  total: number;
  byCategory?: Record<string, number>;
}

/** Lifecycle state of a creator console request. */
export type HarnessCreatorRequestStatus =
  | "draft"
  | "planned"
  | "preview"
  | "approved"
  | "applied"
  | "rolled_back"
  | "failed"
  | "cancelled";

/** A single step in a creator plan. */
export interface HarnessCreatorPlanStep {
  id: string;
  title: string;
  detail?: string;
}

/** Source of creator files: a built-in scaffold, a local path, or inline files. */
export type HarnessCreatorSourceKind = "scaffold" | "local" | "files";

/** One source file supplied to the creator pipeline. */
export interface HarnessCreatorSourceFile {
  path: string;
  content: string;
}

/** Size and digest metadata for one creator source file. */
export interface HarnessCreatorSourceFileMeta {
  path: string;
  size: number;
  sha256: string;
}

/** Outcome of one build/test step run by the creator pipeline. */
export interface HarnessCreatorBuildStepResult {
  script: string;
  argv: string[];
  exitCode: number | null;
  durationMs: number;
  stdoutTail: string;
  stderrTail: string;
  timedOut: boolean;
}

/** Aggregated result of the creator build/test steps. */
export interface HarnessCreatorBuildResult {
  commands: HarnessCreatorBuildStepResult[];
  note?: string;
  durationMs?: number;
}

/** Policy evaluation result for creator-generated source files. */
export interface HarnessCreatorPolicyDecision {
  allowed: boolean;
  violations: string[];
  checkedFiles: number;
}

/** Immutable redacted plan produced for a creator request. */
export interface HarnessCreatorPlan {
  version: 1;
  action: "install" | "update" | "remove";
  pluginName: string;
  registry?: string;
  source?: string;
  sourceKind: HarnessCreatorSourceKind;
  filesDigest?: string;
  summary: string;
  steps: HarnessCreatorPlanStep[];
  risks: string[];
  secretReferences: string[];
  createdAt: number;
  planHash: string;
}

/** One hashed file in a creator preview. */
export interface HarnessCreatorPreviewFile {
  path: string;
  size: number;
  sha256: string;
}

/** Result of scanning a creator request/package for secrets. */
export interface HarnessCreatorSecretScan {
  found: boolean;
  kinds: string[];
  secretReferences: string[];
}

/** Sandbox preview of the files an apply would produce. */
export interface HarnessCreatorPreview {
  pluginName: string;
  version: string;
  sourceKind: "scaffold" | "local" | "files" | "installed";
  baseState: "not-installed" | "installed";
  manifest?: {
    name: string;
    version: string;
    id?: string;
    apiVersion?: number;
    entry?: string;
    bundles: string[];
    capabilities: string[];
  };
  files: HarnessCreatorPreviewFile[];
  fileCount: number;
  truncated: boolean;
  secretScan: HarnessCreatorSecretScan;
  summary: string;
  digest: string;
  build?: HarnessCreatorBuildResult;
  policy?: HarnessCreatorPolicyDecision;
  generatedAt: number;
}

/** One file-level change in a creator diff. */
export interface HarnessCreatorDiffEntry {
  path: string;
  kind: "added" | "removed" | "changed";
  beforeSha256?: string;
  afterSha256?: string;
  beforeSize?: number;
  afterSize?: number;
}

/** File-level diff between installed and previewed state. */
export interface HarnessCreatorDiff {
  base: "not-installed" | "installed";
  action: "install" | "update" | "remove";
  entries: HarnessCreatorDiffEntry[];
  added: number;
  removed: number;
  changed: number;
  truncated: boolean;
  summary: string;
  generatedAt: number;
}

/** Recorded operator approval for a creator request. */
export interface HarnessCreatorApproval {
  approved: boolean;
  actor: string;
  note?: string;
  previewDigest: string;
  at: number;
}

/** Recorded apply result for a creator request. */
export interface HarnessCreatorApply {
  status: "applied";
  action: "install" | "update" | "remove";
  pluginName: string;
  plugin?: {
    name: string;
    version: string;
    enabled: boolean;
    bundles: string[];
    trustModel?: string;
  };
  appliedVersion?: string;
  previousVersion?: string;
  previousEnabled?: boolean;
  noop: boolean;
  rollbackAvailable?: boolean;
  idempotencyKey: string;
  at: number;
}

/** Recorded rollback result for a creator request. */
export interface HarnessCreatorRollback {
  status: "rolled_back";
  action: "install" | "update" | "remove";
  pluginName: string;
  idempotencyKey: string;
  at: number;
}

/** Redacted client-facing projection of a creator request. */
export interface HarnessCreatorRequest {
  id: string;
  prompt: string;
  action: "install" | "update" | "remove";
  target?: string;
  registry?: string;
  status: HarnessCreatorRequestStatus;
  plan?: HarnessCreatorPlan;
  preview?: HarnessCreatorPreview;
  diff?: HarnessCreatorDiff;
  approval?: HarnessCreatorApproval;
  apply?: HarnessCreatorApply;
  rollback?: HarnessCreatorRollback;
  error?: string;
  rollbackAvailable?: boolean;
  sourceFiles?: HarnessCreatorSourceFileMeta[];
  createdAt: number;
  updatedAt: number;
}

/** One redacted creator audit event. */
export interface HarnessCreatorAuditEvent {
  id: string;
  requestId: string;
  stage: string;
  action: string;
  outcome: "ok" | "denied" | "failed" | "noop";
  message?: string;
  metadata?: Record<string, unknown>;
  createdAt: number;
}

/** Body accepted when creating a creator request. */
export interface HarnessCreateCreatorRequestInput {
  prompt: string;
  action?: "install" | "update" | "remove";
  target?: string;
  registry?: string;
  source?: string;
  files?: HarnessCreatorSourceFile[];
}

/** Pending human approval request for a guarded tool call. */
export interface HarnessApprovalRequest {
  id: string;
  tool: string;
  args: unknown;
  sessionId?: string;
  createdAt: number;
}

/** Explicit human decision resolving an approval request. */
export interface HarnessApprovalDecision {
  id: string;
  approved: boolean;
  actor: string;
  reason?: string;
  at: number;
}

/** Tool descriptor shown alongside an approval request. */
export interface HarnessApprovalTool {
  name: string;
  description?: string;
  parameters?: Record<string, any>;
}

/** Current state of an approval request for UI and REST consumers. */
export interface HarnessApprovalSnapshot {
  id: string;
  status: "pending" | "approved" | "rejected";
  request: HarnessApprovalRequest;
  tool: HarnessApprovalTool;
  decision?: HarnessApprovalDecision;
}

/** Request body accepted by `POST /approvals/:id`. */
export interface HarnessApprovalResponseInput {
  approved: boolean;
  reason?: string;
  at?: number;
}

/** Stream event published when an approval request is opened. */
export interface HarnessApprovalRequestedEvent {
  id: string;
  request: HarnessApprovalRequest;
  tool?: HarnessApprovalTool;
}

/** Stream event published when an approval request is resolved. */
export interface HarnessApprovalResolvedEvent extends HarnessApprovalRequestedEvent {
  decision: HarnessApprovalDecision;
}

/** Callback handlers accepted by {@link HarnessApiClient.startApprovalStream}. */
export interface HarnessApprovalStreamHandlers {
  onRequested?(event: HarnessApprovalRequestedEvent): void;
  onResolved?(event: HarnessApprovalResolvedEvent): void;
  onFrame?(frame: HarnessSseFrame): void;
  onError(error: unknown): void;
  onClose?(): void;
}

/**
 * Raised when the creator unlock endpoint rejects a key with `WRONG_KEY`.
 *
 * Carries no key material and a fixed message so a rejected password cannot
 * leak through logs or error surfaces.
 */
export class HarnessCreatorWrongKeyError extends HarnessError {
  constructor() {
    super(
      "The with-ai decryption key was rejected",
      "HarnessCreatorWrongKeyError",
      400,
    );
  }
}

/** A parsed live harness SSE frame. */
export interface HarnessSseFrame {
  id?: string;
  channel: string;
  data: Record<string, any>;
}

/** Options for opening the live frame stream. */
export interface HarnessEventStreamHandlers {
  onFrame(frame: HarnessSseFrame): void;
  onError(error: unknown): void;
  onClose?(): void;
}

/** A started event stream and the promise that settles once it is connected. */
export interface HarnessEventStream {
  controller: AbortController;
  ready: Promise<void>;
}

/**
 * Callbacks for the session-auto-resume live recovery-view stream.
 * @summary The plugin publishes whole `SessionAutoResumeView` frames, so a
 * missed frame is recoverable from the next one; the caller should render each
 * frame as the current view and keep the last one on error.
 * @interface HarnessRecoveryStreamHandlers
 */
export interface HarnessRecoveryStreamHandlers {
  /** Receives each whole recovery view the plugin publishes. */
  onView(view: SessionAutoResumeView): void;
  /** Receives a mapped transport error; the stream may still close afterwards. */
  onError(error: unknown): void;
  /** Called when the stream closes normally or after an error. */
  onClose?(): void;
}

/**
 * Build the plugin-relative recovery route from the mirrored descriptor.
 * @summary `viewPath` is empty, so the view route is the bare prefix. Keeping
 * this here means the client follows the descriptor instead of a literal path.
 * @param {string} subPath - the descriptor's relative view/decide/stream path.
 * @return {string} the absolute API path below the API base.
 * @function recoveryRoutePath
 */
function recoveryRoutePath(subPath: string): string {
  const base = `/${HARNESS_RECOVERY_DESCRIPTOR.route}`;
  return subPath ? `${base}/${subPath}` : base;
}

const DEFAULT_API_BASE = "http://127.0.0.1:3080";

/** Strip trailing slashes so callers can append absolute API paths. */
function stripTrailingSlashes(value: string): string {
  return value.replace(/\/+$/, "");
}

/**
 * Build the base URL from the generated environment's `api` section.
 * @summary The optional `baseUrl` wins when set; otherwise the base is
 * assembled from `protocol` and `host`. An incomplete section yields an empty
 * string so the caller can fall back to the default.
 * @param {HarnessUiEnv["api"] | undefined} api - the generated api coordinates.
 * @return {string} the base URL, or an empty string when it cannot be built.
 * @function environmentApiBase
 */
function environmentApiBase(api: HarnessUiEnv["api"] | undefined): string {
  if (!api) return "";
  const baseUrl = typeof api.baseUrl === "string" ? api.baseUrl.trim() : "";
  if (baseUrl) return stripTrailingSlashes(baseUrl);
  const host = typeof api.host === "string" ? api.host.trim() : "";
  const protocol =
    typeof api.protocol === "string" ? api.protocol.trim() : "";
  if (!host || !protocol) return "";
  return stripTrailingSlashes(`${protocol}://${host}`);
}

/**
 * Resolve the harness server base URL.
 * @summary Precedence: the `HARNESS_API_BASE_URL` global (embedding page or
 * Electron override) wins over the generated `Environment.api` values, which
 * win over the loopback development default. Trailing slashes are stripped.
 * @param {Record<string, unknown>} [scope] - the global scope holding `HARNESS_API_BASE_URL`.
 * @param {HarnessUiEnv["api"]} [api] - the generated api coordinates.
 * @return {string} the base URL without a trailing slash.
 * @function resolveHarnessApiBase
 */
export function resolveHarnessApiBase(
  scope: Record<string, unknown> = globalThis as unknown as Record<
    string,
    unknown
  >,
  api: HarnessUiEnv["api"] | undefined = Environment.api,
): string {
  const configured = scope["HARNESS_API_BASE_URL"];
  if (typeof configured === "string") {
    const trimmed = stripTrailingSlashes(configured.trim());
    if (trimmed) return trimmed;
  }
  return environmentApiBase(api) || DEFAULT_API_BASE;
}

/** Local-storage key of the token saved by the login form. */
const HARNESS_API_TOKEN_STORAGE_KEY = "harness.api-token";

/**
 * Resolve the bearer token for authenticated harness event streams.
 *
 * Reads the `HARNESS_API_TOKEN` global (set by the embedding page or build),
 * mirroring the server's `HARNESS__AUTH__TOKEN`. When the global is unset, it
 * falls back to the token saved by the login form in local storage. The
 * returned value is sent as `Authorization: Bearer <token>` on SSE fetches;
 * when it is unset the client omits the header and relies on the server's
 * loopback trust.
 * @return {string | undefined} the configured token, when present.
 */
export function resolveHarnessApiToken(): string | undefined {
  const scope = globalThis as unknown as Record<string, unknown>;
  const configured = scope["HARNESS_API_TOKEN"];
  if (typeof configured === "string" && configured.length > 0) {
    return configured;
  }
  try {
    const stored = globalThis.localStorage?.getItem(
      HARNESS_API_TOKEN_STORAGE_KEY,
    );
    return typeof stored === "string" && stored.length > 0 ? stored : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Store or clear the bearer token used by the client.
 * @param {string | undefined} token - The token to use, or `undefined` to clear it.
 * @return {void}
 */
export function setHarnessApiToken(token: string | undefined): void {
  const scope = globalThis as unknown as Record<string, unknown>;
  const value = token?.trim();
  if (value) {
    scope["HARNESS_API_TOKEN"] = value;
  } else {
    delete scope["HARNESS_API_TOKEN"];
  }
  try {
    if (value) globalThis.localStorage?.setItem(HARNESS_API_TOKEN_STORAGE_KEY, value);
    else globalThis.localStorage?.removeItem(HARNESS_API_TOKEN_STORAGE_KEY);
  } catch {
    // Storage may be unavailable (private mode or a sandboxed frame): the global still works.
  }
}

/** Header carrying a human approval token or single-use nonce. */
export const HARNESS_APPROVAL_TOKEN_HEADER = "x-harness-approval-token";
/** Header carrying the desktop session secret for human approval actions. */
export const HARNESS_DESKTOP_SECRET_HEADER = "x-harness-desktop-secret";

/** Header carrying the optional confirmation PIN. */
export const HARNESS_APPROVAL_PIN_HEADER = "x-harness-approval-pin";

/** Kind of approval credential the client can enter or resolve. */
export type HarnessApprovalCredentialKind =
  | "approval-token"
  | "desktop-secret"
  | "nonce";

/** Credential sources used to authenticate human approval actions. */
export interface HarnessApprovalCredential {
  /** Configured approval token sent as `x-harness-approval-token`. */
  approvalToken?: string;
  /** Configured desktop secret sent as `x-harness-desktop-secret`. */
  desktopSecret?: string;
  /** Bearer API token sent as `Authorization: Bearer`. */
  apiToken?: string;
  /** One-time approval nonce sent as `x-harness-approval-token`. */
  nonce?: string;
  /** Confirmation PIN typed for this one call; never stored. */
  pin?: string;
}

/** Server-issued short-lived single-use approval session token. */
export interface HarnessApprovalSession {
  /** Single-use token to send on exactly one mutating approval request. */
  token: string;
  /** Epoch milliseconds when the token expires. */
  expiresAt: number;
  /** Token lifetime in milliseconds. */
  ttlMs: number;
  /** Human actor derived by the server from the verified credential. */
  actor: string;
  /** Header name to carry the token on the mutating request. */
  header: string;
  /** Marker that the token is single-use. */
  singleUse: true;
}

/** Optional per-call credential override for mutating approval requests. */
export interface HarnessApprovalAccessInput {
  /** Explicit credential to use instead of the resolved globals. */
  credential?: HarnessApprovalCredential;
}

/**
 * @description Approval access options for one terminal interaction request
 * @summary Carries the interaction kind and an optional human approval
 * credential override so approval answers and cancellations are authenticated
 * while question interactions stay credential-free.
 * @interface TerminalInteractionAccessInput
 * @extends HarnessApprovalAccessInput
 * @category Client
 */
export interface TerminalInteractionAccessInput
  extends HarnessApprovalAccessInput {
  /** Interaction kind; inferred from the answer or fetched snapshot when omitted. */
  kind?: TerminalInteractionKind;
}

function isTerminalApprovalDecision(
  value: unknown,
): value is TerminalApprovalDecision {
  return (
    !!value &&
    typeof value === "object" &&
    typeof (value as { approved?: unknown }).approved === "boolean"
  );
}

function readGlobalString(
  scope: Record<string, unknown>,
  ...keys: string[]
): string | undefined {
  for (const key of keys) {
    const value = scope[key];
    if (typeof value === "string" && value.trim().length > 0) {
      return value.trim();
    }
  }
  return undefined;
}

/**
 * @description Resolves the configured human approval credential
 * @summary Reads the approval token, desktop secret, and API bearer token
 * globals exposed by the embedding page or desktop host.
 * @return {HarnessApprovalCredential} the resolved credential sources, with only configured fields populated.
 * @function resolveHarnessApprovalCredential
 */
export function resolveHarnessApprovalCredential(): HarnessApprovalCredential {
  const scope = globalThis as unknown as Record<string, unknown>;
  return {
    approvalToken: readGlobalString(
      scope,
      "HARNESS_APPROVAL_TOKEN",
      "HARNESS__APPROVAL__TOKEN",
    ),
    desktopSecret: readGlobalString(
      scope,
      "HARNESS_DESKTOP_SECRET",
      "HARNESS_HOST_DESKTOP_SECRET",
      "HARNESS__HOST__DESKTOP_SECRET",
    ),
    apiToken: resolveHarnessApiToken(),
  };
}

/**
 * @description Tests whether any human approval credential source is available
 * @param {HarnessApprovalCredential} [credential] Optional credential override to test; falls back to the resolved globals.
 * @return {boolean} true when an approval token, desktop secret, API token, or nonce is present.
 * @function hasHarnessApprovalCredential
 */
export function hasHarnessApprovalCredential(
  credential?: HarnessApprovalCredential,
): boolean {
  const value = credential ?? resolveHarnessApprovalCredential();
  return Boolean(
    value.approvalToken ||
      value.desktopSecret ||
      value.apiToken ||
      value.nonce,
  );
}

function hasStaticApprovalCredential(
  credential: HarnessApprovalCredential,
): boolean {
  return Boolean(
    credential.approvalToken || credential.desktopSecret || credential.apiToken,
  );
}

function effectiveApprovalCredential(
  credential?: HarnessApprovalCredential,
): HarnessApprovalCredential {
  return credential && hasHarnessApprovalCredential(credential)
    ? credential
    : resolveHarnessApprovalCredential();
}

function approvalCredentialHeaders(
  credential: HarnessApprovalCredential,
): Record<string, string> {
  const headers: Record<string, string> = {};
  if (credential.desktopSecret) {
    headers[HARNESS_DESKTOP_SECRET_HEADER] = credential.desktopSecret;
  }
  if (credential.approvalToken) {
    headers[HARNESS_APPROVAL_TOKEN_HEADER] = credential.approvalToken;
  }
  if (credential.apiToken) {
    headers["Authorization"] = `Bearer ${credential.apiToken}`;
  }
  return headers;
}

/**
 * REST + SSE client for the harness server.
 *
 * Everything the chat UI needs that is not streamed (sessions, session history,
 * message enqueue, settings, skills, plugins) goes through this service. Live
 * turn frames are consumed with `fetch` so the transport can abort a stream
 * without tearing down the Angular HTTP stack.
 */
@Injectable({ providedIn: "root" })
export class HarnessApiClient {
  private readonly http = inject(HttpClient);
  private readonly log = Logging.for("HarnessApiClient");
  private readonly notices = inject(DcfHarnessNoticesService, { optional: true });
  private pluginStatusesPromise: Promise<HarnessPluginStatus[]> | null = null;
  readonly baseUrl = resolveHarnessApiBase();
  /** Defaults of the core plugin, for the core screens (`HarnessPreferencesApi`). */
  readonly generalDefaults: HarnessGeneralValues = generalSettingsValues();
  /** Defaults of the workspaces plugin, for the core screens. */
  readonly workspaceDefaults: HarnessWorkspaceValues = workspaceSettingsValues();

  /** List sessions newest first. */
  async listSessions(): Promise<HarnessSession[]> {
    return this.request<HarnessSession[]>("GET", "/sessions");
  }

  /** The models the user used last, by workspace and by provider. */
  async lastUsedModels(): Promise<ILastUsedModels> {
    return this.request<ILastUsedModels>("GET", "/sessions/last-used-models");
  }

  /** Read aggregate cost totals for the usage meter. */
  async costTotals(sessionId?: string): Promise<CostTotals> {
    const suffix = sessionId
      ? `?sessionId=${encodeURIComponent(sessionId)}`
      : "";
    return this.request<CostTotals>("GET", `/ai/cost/totals${suffix}`);
  }

  /** Read the effective budget/cap view for a company or project scope. */
  async aiBudget(
    options: { scope?: HarnessBudgetScope; projectId?: string } = {},
  ): Promise<HarnessBudgetView> {
    const params = new URLSearchParams();
    if (options.scope) params.set("scope", options.scope);
    if (options.projectId) params.set("projectId", options.projectId);
    const query = params.toString();
    return this.request<HarnessBudgetView>(
      "GET",
      `/ai/budget${query ? `?${query}` : ""}`,
    );
  }

  /** Persist a budget/cap update and return the recomputed view. */
  async updateAiBudget(update: HarnessBudgetUpdate): Promise<HarnessBudgetView> {
    return this.request<HarnessBudgetView>("PUT", "/ai/budget", update);
  }

  /** Fetch the effective AI routing plan. */
  async routingPlan(): Promise<HarnessRoutingPlan> {
    return this.request<HarnessRoutingPlan>("GET", "/ai/routing");
  }

  /** Persist an AI routing policy and return the recomputed plan. */
  async setRoutingPolicy(
    policy: HarnessRoutingPolicy,
  ): Promise<HarnessRoutingPlan> {
    return this.request<HarnessRoutingPlan>("PUT", "/ai/routing", { policy });
  }

  /**
   * @description Create (or return an existing) durable session.
   * @summary Accepts initial provider/model selection and optional
   * project/workspace scope so a first-open chat starts with the configured
   * defaults.
   * @param {Object} input - session identity, title, model, and scope fields.
   * @returns {Promise<HarnessSession>} the persisted session row.
   * @method
   */
  async createSession(input: {
    sessionId?: string;
    title?: string;
    model?: string;
    provider?: string;
    projectId?: string;
    workspaceId?: string;
  }): Promise<HarnessSession> {
    return this.request<HarnessSession>("POST", "/sessions", input);
  }

  /**
   * @description Upload one branding asset as JSON base64
   * @param {BrandingTarget} target - `logo` or `favicon`.
   * @param {{ contentType: string; data: string }} upload - media type and base64 payload.
   * @returns {Promise<{ version: number }>} the new stored version.
   * @method
   */
  async uploadBrandingAsset(
    target: BrandingTarget,
    upload: { contentType: string; data: string },
  ): Promise<{ version: number }> {
    return this.request<{ version: number }>(
      "PUT",
      `/branding/${encodeURIComponent(target)}`,
      upload,
    );
  }

  /**
   * @description Remove one branding asset
   * @param {BrandingTarget} target - `logo` or `favicon`.
   * @returns {Promise<void>} resolves once removed.
   * @method
   */
  async deleteBrandingAsset(target: BrandingTarget): Promise<void> {
    await this.request<void>(
      "DELETE",
      `/branding/${encodeURIComponent(target)}`,
    );
  }

  /**
   * @description Public URL of a stored branding asset at one version
   * @param {BrandingTarget} target - `logo` or `favicon`.
   * @param {number} version - asset version.
   * @returns {string} the asset URL.
   * @method
   */
  brandingAssetUrl(target: BrandingTarget, version: number): string {
    const path = `/branding/${encodeURIComponent(target)}?v=${encodeURIComponent(String(version))}`;
    return this.baseUrl ? `${this.baseUrl}${path}` : path;
  }

  /**
   * @description List registered workspaces.
   * @summary Calls `GET /workspaces` quietly and returns an empty array on a
   * non-array response.
   * @returns {Promise<Array<Object>>} workspace descriptors.
   * @method
   */
  async listWorkspaces(): Promise<
    { workspaceId: string; title: string; path: string }[]
  > {
    const value = await this.request<unknown>(
      "GET",
      "/workspaces",
      undefined,
      { quiet: true },
    );
    return Array.isArray(value) ? (value as any[]) : [];
  }

  /**
   * @description Read the current git branch of one workspace.
   * @summary Calls `GET /workspaces/:workspaceId/branch` quietly and resolves
   * `{ branch: null }` when the request fails or the API reports no branch.
   * @param {string} workspaceId - the workspace id.
   * @returns {Promise<{ branch: string | null }>} the branch read.
   * @method
   */
  async branch(workspaceId: string): Promise<{ branch: string | null }> {
    const value = await this.request<unknown>(
      "GET",
      `/workspaces/${encodeURIComponent(workspaceId)}/branch`,
      undefined,
      { quiet: true },
    );
    const branch =
      value && typeof value === "object"
        ? (value as { branch?: unknown }).branch
        : null;
    return { branch: typeof branch === "string" && branch.length > 0 ? branch : null };
  }

  /**
   * @description List projects available for session scoping.
   * @summary Calls `GET /projects` quietly and returns an empty array on a
   * non-array response.
   * @returns {Promise<Array<Object>>} project summaries.
   * @method
   */
  async listProjects(): Promise<
    { id: string; name: string; key: string }[]
  > {
    const value = await this.request<unknown>(
      "GET",
      "/projects",
      undefined,
      { quiet: true },
    );
    return Array.isArray(value) ? (value as any[]) : [];
  }

  /**
   * @description Bind or clear a session's project/workspace scope.
   * @summary Posts `{ projectId?, workspaceId? }` to
   * `/sessions/:sessionId/context`; `null` clears the corresponding binding.
   * @param {string} sessionId - the session to update.
   * @param {Object} context - project and workspace ids or `null`.
   * @returns {Promise<unknown>} the server response body.
   * @method
   */
  async setSessionContext(
    sessionId: string,
    context: {
      projectId?: string | null;
      workspaceId?: string | null;
    },
  ): Promise<unknown> {
    return this.request<unknown>(
      "POST",
      `/sessions/${encodeURIComponent(sessionId)}/context`,
      context,
      { quiet: true },
    );
  }

  /** Read one session. */
  async getSession(sessionId: string): Promise<HarnessSession> {
    return this.request<HarnessSession>("GET", `/sessions/${encodeURIComponent(sessionId)}`);
  }

  /**
   * @description Read whether a session involves workflows or agent teams
   * @summary Calls the BE-domain `/sessions/:id/graph` signal and shape-validates
   * the payload. Returns `null` when the response is not an object, when
   * `involved` is not a boolean, or when callers catch a missing route; in
   * those cases callers fall back to the client-side engagement projection so
   * the graph panel still gates correctly. Present flags are coerced with strict
   * `=== true` checks, missing `sessionId` falls back to the requested id, and
   * array fields (`reasons`, `taskIds`, `workflowIds`, `teamIds`) keep only
   * string entries.
   * @param {string} sessionId - the session to inspect.
   * @return {Promise<HarnessGraphSignal | null>} the normalized server
   * involvement signal, or `null` when the payload is invalid.
   * @method
   */
  async sessionGraphSignal(
    sessionId: string,
  ): Promise<HarnessGraphSignal | null> {
    const raw = await this.request<unknown>(
      "GET",
      `/sessions/${encodeURIComponent(sessionId)}/graph`,
    );
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
    const body = raw as Record<string, unknown>;
    if (typeof body["involved"] !== "boolean") return null;
    const stringList = (value: unknown): string[] =>
      Array.isArray(value)
        ? value.filter((entry): entry is string => typeof entry === "string")
        : [];
    return {
      sessionId:
        typeof body["sessionId"] === "string" && body["sessionId"]
          ? body["sessionId"]
          : sessionId,
      involved: body["involved"],
      workflows: body["workflows"] === true,
      agentTeams: body["agentTeams"] === true,
      tasks: body["tasks"] === true,
      reasons: stringList(body["reasons"]),
      taskIds: stringList(body["taskIds"]),
      workflowIds: stringList(body["workflowIds"]),
      teamIds: stringList(body["teamIds"]),
    };
  }

  /**
   * Ensure a session row exists for the chat's session id.
   * @summary Reads the session first and creates it on a 404, forwarding the
   * optional `workspaceId` scope so a new workspace chat session belongs to its
   * workspace; the scope is omitted when absent.
   * @param {string} sessionId - durable session id (or pre-assigned chat id).
   * @param {string} [title] - session title for a newly created row.
   * @param {string} [workspaceId] - active workspace id to scope the new row.
   * @return {Promise<HarnessSession>} the existing or created session row.
   * @method
   */
  async ensureSession(
    sessionId: string,
    title?: string,
    workspaceId?: string,
  ): Promise<HarnessSession> {
    try {
      return await this.getSession(sessionId);
    } catch (error) {
      if (error instanceof HttpErrorResponse && error.status !== 404) {
        throw this.mapError(error, `Failed to read harness session "${sessionId}"`);
      }
    }
    try {
      return await this.createSession({
        sessionId,
        ...(title ? { title } : {}),
        ...(workspaceId ? { workspaceId } : {}),
      });
    } catch (error) {
      if (error instanceof HttpErrorResponse && (error.status === 400 || error.status === 409)) {
        return this.getSession(sessionId);
      }
      throw this.mapError(error, `Failed to create harness session "${sessionId}"`);
    }
  }

  /**
   * Enqueue a user message on a session, optionally carrying the curated model selection.
   * @return {Promise<string>} the id of the user message; its turn carries it as `inputId`.
   */
  async sendMessage(
    sessionId: string,
    content: string,
    selection?: ChatMessageModelSelection,
    attachments?: readonly ChatMessageAttachment[],
  ): Promise<string> {
    const receipt = await this.request<{ messageId: string }>(
      "POST",
      `/sessions/${encodeURIComponent(sessionId)}/messages`,
      chatMessageBody(content, selection, attachments),
    );
    return receipt.messageId;
  }

  /**
   * Ask the server to cancel a turn of the session.
   * @summary Calls `POST /sessions/:id/turns/current/cancel` with an optional
   * `{ reason, messageId }` body and normalizes the response to `{ sessionId, cancelled }`.
   * The endpoint returns `cancelled: false` for an idle session and `404` for an
   * unknown session.
   * @param {string} sessionId - the session whose running turn to cancel.
   * @param {string} [reason] - optional abort reason forwarded to the server.
   * @param {string} [messageId] - id of the message whose turn to cancel, running or
   * queued; without it the running turn is cancelled.
   * @return {Promise<{ sessionId: string; cancelled: boolean }>} the normalized cancel result.
   * @method
   */
  async cancelTurn(
    sessionId: string,
    reason?: string,
    messageId?: string,
  ): Promise<{ sessionId: string; cancelled: boolean }> {
    const raw = await this.request<Record<string, unknown>>(
      "POST",
      `/sessions/${encodeURIComponent(sessionId)}/turns/current/cancel`,
      { ...(reason ? { reason } : {}), ...(messageId ? { messageId } : {}) },
    );
    return {
      sessionId:
        typeof raw?.["sessionId"] === "string" && raw["sessionId"].length > 0
          ? raw["sessionId"]
          : sessionId,
      cancelled: raw?.["cancelled"] === true,
    };
  }

  /**
   * Rewind a session before one of its sent messages (P1-2).
   * @summary Calls the rewind plugin's `POST /sessions/:id/rewind` contract. It
   * forks the source at the completed turn boundary before the retracted
   * message, archives the source, and returns the child session that continues
   * in its place. When the rewind plugin is disabled the route is unmounted and
   * this call surfaces the server's 404 as a mapped error.
   * @param {string} sessionId - the source session id.
   * @param {HarnessRewindRequest} request - the retracted user message id.
   * @return {Promise<HarnessRewindResult>} the normalized child result.
   * @method
   */
  async rewindSession(
    sessionId: string,
    request: HarnessRewindRequest,
  ): Promise<HarnessRewindResult> {
    const raw = await this.request<Record<string, any>>(
      "POST",
      `/sessions/${encodeURIComponent(sessionId)}/rewind`,
      request,
    );
    return normalizeRewindResult(raw, sessionId);
  }

  /**
   * Fork a session at one of its durable messages.
   * @summary Calls `POST /sessions/:id/fork` with `{ messageId, title? }` and
   * normalizes the `{ sessionId, sourceSessionId, boundarySeq }` response. The
   * source session keeps its history and stays active and listed.
   * @param {string} sessionId - the source session id.
   * @param {HarnessForkRequest} request - the message id to fork at and an optional title.
   * @return {Promise<HarnessForkResult>} the child session id, source id and boundary seq.
   * @method
   */
  async forkSession(
    sessionId: string,
    request: HarnessForkRequest,
  ): Promise<HarnessForkResult> {
    const raw = await this.request<Record<string, any>>(
      "POST",
      `/sessions/${encodeURIComponent(sessionId)}/fork`,
      request,
    );
    return {
      sessionId:
        typeof raw?.["sessionId"] === "string" ? raw["sessionId"] : "",
      sourceSessionId:
        typeof raw?.["sourceSessionId"] === "string"
          ? raw["sourceSessionId"]
          : sessionId,
      boundarySeq:
        typeof raw?.["boundarySeq"] === "number" &&
        Number.isFinite(raw["boundarySeq"])
          ? raw["boundarySeq"]
          : 0,
    };
  }

  /**
   * Read the session auto-resume recovery view (P1-3 / D3).
   * @summary Calls the `session-auto-resume` plugin's `GET /session-auto-resume`
   * route using the mirrored `HARNESS_RECOVERY_DESCRIPTOR` (the empty
   * `viewPath` makes the route the bare prefix). When the plugin is disabled the
   * route is unmounted, so callers probe `isPluginEnabled`
   * (`HARNESS_RECOVERY_PLUGIN_ID`) first and never reach this method; a direct
   * call then fails with the client's mapped error.
   * @return {Promise<SessionAutoResumeView>} this run's candidates and earlier reports.
   * @method
   */
  async autoResumeView(): Promise<SessionAutoResumeView> {
    return this.request<SessionAutoResumeView>(
      "GET",
      recoveryRoutePath(HARNESS_RECOVERY_DESCRIPTOR.viewPath),
    );
  }

  /**
   * Apply one session auto-resume decision.
   * @summary `POST /session-auto-resume/decide` (built from
   * `HARNESS_RECOVERY_DESCRIPTOR.decidePath`) with `{ resume?, dismiss?,
   * acknowledge? }`. The plugin returns the next view; ids that are not in the
   * matching state — or earlier-run ids that are unknown — are ignored
   * server-side, so the returned view is authoritative.
   * @param {SessionAutoResumeDecision} decision - resume/dismiss/acknowledge ids.
   * @return {Promise<SessionAutoResumeView>} the view after the decision.
   * @method
   */
  async autoResumeDecide(
    decision: SessionAutoResumeDecision,
  ): Promise<SessionAutoResumeView> {
    return this.request<SessionAutoResumeView>(
      "POST",
      recoveryRoutePath(HARNESS_RECOVERY_DESCRIPTOR.decidePath),
      decision,
    );
  }

  /**
   * Open the plugin's live recovery-view stream (`GET /session-auto-resume/stream`).
   * @summary Builds the URL from `HARNESS_RECOVERY_DESCRIPTOR.streamPath` and
   * the client base, then consumes the plugin's SSE controller, which emits
   * whole `SessionAutoResumeView` frames — a missed frame is recoverable from
   * the next one. Callers fetch {@link autoResumeView} once first, then follow
   * this stream for progress. The returned `controller` aborts the stream; the
   * `ready` promise settles once connected (or rejects on the first transport
   * error).
   * @param {HarnessRecoveryStreamHandlers} handlers - view, error, and close callbacks.
   * @return {HarnessEventStream} the started stream and its ready promise.
   * @method
   */
    // PERSISTENT-CONNECTION: one, for the recovery card of the session, until the card closes.
  startRecoveryStream(
    handlers: HarnessRecoveryStreamHandlers,
  ): HarnessEventStream {
    const controller = new AbortController();
    const url = `${this.baseUrl}${recoveryRoutePath(
      HARNESS_RECOVERY_DESCRIPTOR.streamPath,
    )}`;
    let settle: { resolve: () => void; reject: (error: unknown) => void } | null = null;
    const ready = new Promise<void>((resolve, reject) => {
      settle = {
        resolve: () => {
          if (!settle) return;
          settle = null;
          resolve();
        },
        reject: (error) => {
          if (!settle) return;
          settle = null;
          reject(error);
        },
      };
    });
    void this.consumeStream(
      url,
      controller,
      {
        onFrame: (frame) =>
          handlers.onView(frame.data as unknown as SessionAutoResumeView),
        onError: handlers.onError,
        onClose: handlers.onClose,
      },
      () => settle?.resolve(),
      (error) => settle?.reject(error),
    );
    return { controller, ready };
  }

  /**
   * List plugin-contributed slash commands.
   * @summary `GET /commands` joins the live contribution catalogue with the
   * handler registry, so a disabled plugin's command is already absent.
   */
  async listCommands(
    workspaceId?: string
  ): Promise<HarnessCommandDescriptor[]> {
    const query = workspaceId
      ? `?workspaceId=${encodeURIComponent(workspaceId)}`
      : "";
    return this.request<HarnessCommandDescriptor[]>("GET", `/commands${query}`);
  }

  /** Dispatch one plugin slash command inside a conversation. */
  async dispatchCommand(
    id: string,
    body: {
      sessionId?: string;
      taskId?: string;
      args?: string;
      timeoutMs?: number;
    } = {},
  ): Promise<HarnessCommandDispatchResult> {
    return this.request<HarnessCommandDispatchResult>(
      "POST",
      `/commands/${encodeURIComponent(id)}/dispatch`,
      body,
    );
  }

  /**
   * @description Read the effective slash-command catalogue of one session
   * @summary Sorted by `name`, without handler metadata or commands of a
   * disabled plugin; an unknown session answers 404.
   * @param {string} sessionId - the conversation session id.
   * @return {Promise<CommandDescriptor[]>} the session catalogue.
   * @method
   */
  async listSessionCommands(sessionId: string): Promise<CommandDescriptor[]> {
    return this.request<CommandDescriptor[]>(
      "GET",
      `/sessions/${encodeURIComponent(sessionId)}/commands`,
    );
  }

  /**
   * @description Execute one typed slash-command line in a session
   * @summary Posts the `{ line, attachments? }` body, which settles handler
   * errors with HTTP 200 and answers `{ commandId, result }`.
   * @param {string} sessionId - the conversation session id.
   * @param {{ line: string; attachments?: readonly CommandSubmitAttachment[] }} body - line and attachment ids.
   * @return {Promise<CommandExecution>} the settled command execution.
   * @method
   */
  async dispatchSessionCommand(
    sessionId: string,
    body: { line: string; attachments?: readonly CommandSubmitAttachment[] },
  ): Promise<CommandExecution> {
    return this.request<CommandExecution>(
      "POST",
      `/sessions/${encodeURIComponent(sessionId)}/commands`,
      body,
    );
  }

  /**
   * @description Record one dialog feedback remark for a session
   * @summary Posts `{ category?, description? }` to the feedback route; every
   * field is optional.
   * @param {string} sessionId - the conversation session id.
   * @param {{ category?: FeedbackCategory; description?: string }} feedback - feedback payload.
   * @return {Promise<{ seq: number }>} the appended event sequence.
   * @method
   */
  async recordSessionFeedback(
    sessionId: string,
    feedback: { category?: FeedbackCategory; description?: string },
  ): Promise<{ seq: number }> {
    return this.request<{ seq: number }>(
      "POST",
      `/sessions/${encodeURIComponent(sessionId)}/feedback`,
      feedback,
    );
  }

  /**
   * @description Fetch the session archive with the client's bearer token
   * @summary A plain link carries no token, so the archive is fetched through
   * `fetch` with `Authorization: Bearer` and read as a Blob; the file name
   * comes from the `Content-Disposition` response header.
   * @param {string} sessionId - the session to export.
   * @return {Promise<{ filename: string; blob: Blob; contentType: string }>} the archive and its server file name.
   * @method
   */
  async downloadSessionExport(
    sessionId: string,
  ): Promise<{ filename: string; blob: Blob; contentType: string }> {
    const url = `${this.baseUrl}/sessions/${encodeURIComponent(sessionId)}/export`;
    const headers: Record<string, string> = { Accept: "application/zip" };
    const token = resolveHarnessApiToken();
    if (token) headers["Authorization"] = `Bearer ${token}`;
    let response: Response;
    try {
      response = await fetch(url, { headers, cache: "no-store" });
    } catch (error) {
      throw this.mapError(error, "Failed to download the session export");
    }
    if (!response.ok) {
      throw new HarnessError(
        `Session export failed: HTTP ${response.status}`,
        "HarnessExportError",
        response.status || 500,
      );
    }
    const disposition = response.headers?.get("content-disposition") ?? "";
    const match = /filename="?([^";]+)"?/i.exec(disposition);
    const filename =
      match && match[1].trim().length > 0
        ? match[1].trim()
        : `harness-session-${sessionId}.zip`;
    const contentType =
      response.headers?.get("content-type") ?? "application/zip";
    return { filename, blob: await response.blob(), contentType };
  }

  /** Read a session's durable event history. */
  async history(sessionId: string): Promise<HarnessSessionEvent[]> {
    return this.request<HarnessSessionEvent[]>(
      "GET",
      `/sessions/${encodeURIComponent(sessionId)}/events`,
    );
  }

  /** Read the current goal of a session with its activation, or `null`. */
  async goal(sessionId: string): Promise<GoalView | null> {
    const goal = await this.goalRequest<GoalView | null>(
      "GET",
      `/sessions/${encodeURIComponent(sessionId)}/goal`,
      undefined,
      true,
    );
    return goal && typeof goal === "object" ? goal : null;
  }

  /** Replace the current goal's objective, compare-and-set on `ref`. */
  async editGoal(
    sessionId: string,
    ref: GoalRef,
    objective: string,
  ): Promise<GoalView> {
    return this.goalRequest<GoalView>(
      "POST",
      `/sessions/${encodeURIComponent(sessionId)}/goal/edit`,
      { ...ref, objective },
    );
  }

  /** Pause the current goal, compare-and-set on `ref`. */
  async pauseGoal(sessionId: string, ref: GoalRef): Promise<GoalView> {
    return this.goalRequest<GoalView>(
      "POST",
      `/sessions/${encodeURIComponent(sessionId)}/goal/pause`,
      { ...ref },
    );
  }

  /** Resume the current goal, compare-and-set on `ref`. */
  async resumeGoal(sessionId: string, ref: GoalRef): Promise<GoalView> {
    return this.goalRequest<GoalView>(
      "POST",
      `/sessions/${encodeURIComponent(sessionId)}/goal/resume`,
      { ...ref },
    );
  }

  /** Clear the current goal with a tombstone, compare-and-set on `ref`. */
  async clearGoal(sessionId: string, ref: GoalRef): Promise<GoalRef> {
    return this.goalRequest<GoalRef>(
      "POST",
      `/sessions/${encodeURIComponent(sessionId)}/goal/clear`,
      { ...ref },
    );
  }

  /** Replace a session's stored settings object through `POST /sessions/:id/settings`. */
  async setSessionSettings(
    sessionId: string,
    settings: Record<string, unknown>,
  ): Promise<void> {
    await this.request<unknown>(
      "POST",
      `/sessions/${encodeURIComponent(sessionId)}/settings`,
      { settings },
    );
  }

  /** Read one restart-safe page of durable session history. */
  async historyPage(
    sessionId: string,
    after?: number,
    limit?: number,
  ): Promise<HarnessSessionHistoryPage> {
    const params = new URLSearchParams();
    if (after !== undefined) params.set("after", String(after));
    if (limit !== undefined) params.set("limit", String(limit));
    const query = params.toString();
    return this.request<HarnessSessionHistoryPage>(
      "GET",
      `/sessions/${encodeURIComponent(sessionId)}/history${query ? `?${query}` : ""}`,
    );
  }

  /** Read the singleton settings document. */
  async settings(): Promise<HarnessSettingsDocument> {
    return this.request<HarnessSettingsDocument>("GET", "/settings");
  }

  /** Merge updated settings values. */
  async updateSettings(values: Record<string, any>): Promise<HarnessSettingsDocument> {
    return this.request<HarnessSettingsDocument>("PUT", "/settings", { values });
  }

  /** Read the general settings; rejects with `404` while the core plugin is off. */
  async generalSettings(): Promise<GeneralSettingsValues> {
    return this.request<GeneralSettingsValues>("GET", "/general-settings", undefined, { quiet: true });
  }

  /** Save some general settings; the others keep their value. */
  async saveGeneralSettings(values: Partial<GeneralSettingsValues>): Promise<GeneralSettingsValues> {
    return this.request<GeneralSettingsValues>("PUT", "/general-settings", values);
  }

  /** Read the workspace settings of the workspaces plugin. */
  async workspaceSettings(): Promise<WorkspaceSettingsValues> {
    return this.request<WorkspaceSettingsValues>("GET", "/workspace-settings", undefined, { quiet: true });
  }

  /** Save some workspace settings; the others keep their value. */
  async saveWorkspaceSettings(values: Partial<WorkspaceSettingsValues>): Promise<WorkspaceSettingsValues> {
    return this.request<WorkspaceSettingsValues>("PUT", "/workspace-settings", values);
  }

  /** List installed plugins. */
  async plugins(
    options: { quiet?: boolean } = {},
  ): Promise<HarnessPluginStatus[]> {
    return this.request<HarnessPluginStatus[]>("GET", "/plugins", undefined, options);
  }

  /**
   * Read the installed plugin statuses, sharing one in-flight request.
   *
   * Optional-plugin surfaces probe this before calling their own routes so a
   * disabled plugin never produces an orphan request (D-P6-A/B). The cache only
   * spans the in-flight request (concurrent page probes share it) and clears as
   * soon as it settles, so a later navigation sees enable/disable changes.
   */
  async pluginStatuses(): Promise<HarnessPluginStatus[]> {
    if (this.notices) {
      return (await this.notices.pluginStatuses()) as HarnessPluginStatus[];
    }
    if (!this.pluginStatusesPromise) {
      const pending = this.plugins({ quiet: true });
      this.pluginStatusesPromise = pending;
      const clear = (): void => {
        if (this.pluginStatusesPromise === pending) {
          this.pluginStatusesPromise = null;
        }
      };
      pending.then(clear, clear);
    }
    return this.pluginStatusesPromise;
  }

  /**
   * Whether the plugin identified by `id` is installed, enabled, and healthy.
   *
   * Matches the stable manifest id (`terminal`, `files`) as well as the package
   * name suffix (`@decaf-ts/harness-terminal`) so both server shapes work. A
   * failed status read resolves to `false`: callers gate *optional* surfaces,
   * and skipping an optional feature is the safe outcome.
   */
  async isPluginEnabled(id: string): Promise<boolean> {
    try {
      const statuses = await this.pluginStatuses();
      return statuses.some((status) => this.pluginStatusMatches(status, id));
    } catch (error) {
      this.log.debug(
        `Plugin availability for "${id}" is unknown: ${asError(error).message}`,
      );
      return false;
    }
  }

  private pluginStatusMatches(status: HarnessPluginStatus, id: string): boolean {
    if (!status.enabled || status.error) return false;
    return [status.id, status.name].some(
      (token): token is string =>
        typeof token === "string" &&
        (token === id || token.endsWith(`/${id}`) || token.endsWith(`-${id}`)),
    );
  }

  /** Read one plugin's README, contribution map, and metadata. */
  async pluginDetail(name: string): Promise<HarnessPluginDetail> {
    return this.request<HarnessPluginDetail>(
      "GET",
      `/plugins/${encodeURIComponent(name)}/detail`,
    );
  }

  /** Enable or disable one plugin. */
  async setPluginEnabled(id: string, enabled: boolean): Promise<HarnessPluginStatus> {
    if (this.notices) {
      return (await this.notices.setPluginEnabled(id, enabled)) as HarnessPluginStatus;
    }
    return this.request<HarnessPluginStatus>(
      "POST",
      `/plugins/${encodeURIComponent(id)}/${enabled ? "enable" : "disable"}`,
    );
  }

  /**
   * Read the revisioned client contribution catalog.
   *
   * Uses `fetch` instead of Angular HTTP so the `304 Not Modified` revalidation
   * path is observable: a matching revision returns `null` and leaves the
   * caller's current catalog untouched.
   */
  async uiContributions(
    revision?: number,
  ): Promise<HarnessContributionCatalog | null> {
    const query =
      revision === undefined
        ? ""
        : `?rev=${encodeURIComponent(String(revision))}`;
    const url = `${this.baseUrl}/plugins/ui-contributions${query}`;
    const fetchImpl = (globalThis as unknown as { fetch?: typeof fetch }).fetch;
    if (!fetchImpl) {
      return this.request<HarnessContributionCatalog>(
        "GET",
        `/plugins/ui-contributions${query}`,
      );
    }
    const token = resolveHarnessApiToken();
    let response: Response;
    try {
      response = await fetchImpl(url, {
        headers: {
          Accept: "application/json",
          ...(token && { Authorization: `Bearer ${token}` }),
        },
        cache: "no-store",
      });
    } catch (error) {
      throw this.mapError(error, "Failed to read the plugin contribution catalog");
    }
    if (response.status === 304) return null;
    if (!response.ok) {
      throw new HarnessError(
        `Plugin contribution catalog rejected with status ${response.status}`,
        "HarnessContributionCatalogError",
        response.status,
      );
    }
    return (await response.json()) as HarnessContributionCatalog;
  }

  /** List the merged skill catalog. */
  async skills(): Promise<HarnessSkillSummary[]> {
    return this.request<HarnessSkillSummary[]>("GET", "/skills");
  }

  /**
   * @description List the merged skill catalog (skill transport contract)
   * @summary Implements `SkillTransport.catalog` so this client can be bound to
   * `AGENT_SKILL_TRANSPORT` through `useExisting`.
   * @return {Promise<SkillCatalogEntry[]>} catalog entries with their invocation policy.
   */
  async catalog(): Promise<SkillCatalogEntry[]> {
    return this.request<SkillCatalogEntry[]>("GET", "/skills");
  }

  /**
   * @description Read one skill's bounded raw `SKILL.md` source
   * @summary Implements `SkillTransport.source`; calls `GET /skills/:name/source`.
   * @param {string} name - Kebab-case skill name.
   * @return {Promise<SkillSourceView>} bounded raw source view.
   */
  async source(name: string): Promise<SkillSourceView> {
    return this.request<SkillSourceView>(
      "GET",
      `/skills/${encodeURIComponent(name)}/source`,
    );
  }

  /**
   * Read the resolved files plugin settings.
   *
   * The route belongs to the optional files plugin, so callers that only probe
   * whether the surface is mounted can pass `quiet` to keep the expected 404
   * out of the application log.
   */
  async filesSettings(
    options: { quiet?: boolean } = {},
  ): Promise<AtFileSettings> {
    return this.request<AtFileSettings>(
      "GET",
      "/files/settings",
      undefined,
      options,
    );
  }

  /** Update one files settings field through `PUT /files/settings`. */
  async saveFilesSetting(
    field: AtFileSettingsUpdate["field"],
    value: unknown,
  ): Promise<AtFileSettings> {
    return this.request<AtFileSettings>("PUT", "/files/settings", {
      field,
      value,
    });
  }

  /**
   * @description List the applications discovered on the machine
   * @summary Calls `GET /open-with/apps`; callers catch a disabled or failed
   * plugin (`404`) and treat it as an empty catalog. Pass `quiet` to keep an
   * expected `404` out of the application log (the settings form does).
   * @param {{ quiet?: boolean }} [options] - request options.
   * @returns {Promise<HarnessOpenWithApps>} discovered apps in menu order.
   * @method
   */
  async openWithApps(
    options: { quiet?: boolean } = {},
  ): Promise<HarnessOpenWithApps> {
    return this.request<HarnessOpenWithApps>(
      "GET",
      "/open-with/apps",
      undefined,
      options,
    );
  }

  /**
   * @description Launch a discovered application in a registered workspace
   * @param {string} workspaceId - registered workspace id.
   * @param {string} appId - discovered application id.
   * @returns {Promise<HarnessOpenWithLaunch>} the launch receipt.
   * @method
   */
  async openWithLaunch(
    workspaceId: string,
    appId: string,
  ): Promise<HarnessOpenWithLaunch> {
    return this.request<HarnessOpenWithLaunch>("POST", "/open-with/launch", {
      workspaceId,
      appId,
    });
  }

  /** Read the workspace path index for the `@` picker. */
  async filesSearch(
    sessionId?: string,
    options: { quiet?: boolean } = {},
  ): Promise<HarnessWorkspaceIndex> {
    const query = sessionId
      ? `?sessionId=${encodeURIComponent(sessionId)}`
      : "";
    return this.request<HarnessWorkspaceIndex>(
      "GET",
      `/files/search${query}`,
      undefined,
      options,
    );
  }

  /** Upload one attachment and return its owner-scoped projection. */
  async uploadAttachment(
    input: HarnessFileLike | HarnessAttachmentUpload
  ): Promise<HarnessAttachment> {
    let filename: string;
    let contentType: string | undefined;
    let data: ArrayBuffer | Uint8Array | string;
    if (isHarnessFileLike(input)) {
      filename = input.name;
      contentType =
        typeof input.type === "string" && input.type.length > 0
          ? input.type
          : undefined;
      data = await input.arrayBuffer();
    } else {
      filename = input.filename;
      contentType = input.contentType;
      data = input.data;
    }
    const encoded = typeof data === "string" ? data : bytesToBase64(data);
    return this.request<HarnessAttachment>("POST", "/attachments", {
      filename,
      ...(contentType ? { contentType } : {}),
      data: encoded,
    });
  }

  /** List the attachments owned by the current request owner. */
  async listAttachments(): Promise<HarnessAttachment[]> {
    return this.request<HarnessAttachment[]>("GET", "/attachments");
  }

  /** Read one attachment projection. */
  async getAttachment(id: string): Promise<HarnessAttachment> {
    return this.request<HarnessAttachment>(
      "GET",
      `/attachments/${encodeURIComponent(id)}`
    );
  }

  /** Delete one attachment owned by the current request owner. */
  async deleteAttachment(id: string): Promise<void> {
    await this.request<void>(
      "DELETE",
      `/attachments/${encodeURIComponent(id)}`
    );
  }

  /** Absolute content URL for one attachment. */
  attachmentContentUrl(id: string): string {
    return `${this.baseUrl}/attachments/${encodeURIComponent(id)}/content`;
  }

  /**
   * Read the with-ai unlock state. Never contains key material.
   *
   * The route belongs to the optional creator plugin, so callers that probe
   * status while the plugin may be disabled can pass `quiet` to keep the
   * expected 404 out of the application log.
   */
  async creatorStatus(
    options: { quiet?: boolean } = {},
  ): Promise<HarnessCreatorStatus> {
    return this.request<HarnessCreatorStatus>(
      "GET",
      "/creator/status",
      undefined,
      options,
    );
  }

  /**
   * Submit a with-ai decryption key to the runtime unlock endpoint.
   *
   * The key is sent only in the request body and is never logged. A `400`
   * with `code: "WRONG_KEY"` is surfaced as {@link HarnessCreatorWrongKeyError}.
   */
  async unlockCreator(key: string): Promise<HarnessCreatorStatus> {
    const url = `${this.baseUrl}/creator/unlock`;
    try {
      return await firstValueFrom(
        this.http.post<HarnessCreatorStatus>(url, { key }),
      );
    } catch (error) {
      if (error instanceof HttpErrorResponse && error.status === 400) {
        const body = error.error as Record<string, unknown> | null;
        if (body && body["code"] === "WRONG_KEY") {
          this.log.warn("Harness creator unlock rejected the supplied key");
          throw new HarnessCreatorWrongKeyError();
        }
      }
      this.log.error("Harness REST POST /creator/unlock failed", asError(error));
      throw this.mapError(error, "Harness REST POST /creator/unlock failed");
    }
  }

  /** Lock the with-ai catalogue and wipe the in-memory key. */
  async lockCreator(): Promise<HarnessCreatorStatus> {
    return this.request<HarnessCreatorStatus>("POST", "/creator/lock");
  }

  /**
   * Read the curated extensions marketplace catalog merged with live state.
   * Rejects with an `HarnessHttpError` (typically `404`) when the
   * `extensions.marketplace` plugin is not enabled.
   */
  async marketplaceCatalog(category?: string): Promise<HarnessMarketplaceCatalog> {
    const query = category ? `?category=${encodeURIComponent(category)}` : "";
    return this.request<HarnessMarketplaceCatalog>("GET", `/marketplace/catalog${query}`);
  }

  /** Read one curated marketplace entry by id or package name. */
  async marketplaceEntry(id: string): Promise<HarnessMarketplaceEntry> {
    return this.request<HarnessMarketplaceEntry>(
      "GET",
      `/marketplace/catalog/${encodeURIComponent(id)}`,
    );
  }

  /** List inbox items, optionally filtered by status, category, and limit. */
  async inboxItems(filter?: {
    status?: HarnessInboxStatus;
    category?: string;
    kind?: string;
    sessionId?: string;
    limit?: number;
  }): Promise<HarnessInboxItem[]> {
    const params = new URLSearchParams();
    if (filter?.status) params.set("status", filter.status);
    if (filter?.category) params.set("category", filter.category);
    if (filter?.kind) params.set("kind", filter.kind);
    if (filter?.sessionId) params.set("sessionId", filter.sessionId);
    if (filter?.limit !== undefined) params.set("limit", String(filter.limit));
    const query = params.toString();
    return this.request<HarnessInboxItem[]>("GET", `/inbox${query ? `?${query}` : ""}`);
  }

  /** Read the unread inbox badge totals. */
  async inboxBadge(): Promise<HarnessInboxBadge> {
    return this.request<HarnessInboxBadge>("GET", "/inbox/badge");
  }

  /** Mark one inbox item read. */
  async markInboxRead(id: string): Promise<HarnessInboxItem> {
    return this.request<HarnessInboxItem>(
      "POST",
      `/inbox/${encodeURIComponent(id)}/read`,
    );
  }

  /** Mark one inbox item unread. */
  async markInboxUnread(id: string): Promise<HarnessInboxItem> {
    return this.request<HarnessInboxItem>(
      "POST",
      `/inbox/${encodeURIComponent(id)}/unread`,
    );
  }

  /** Mark every unread inbox item read. */
  async markAllInboxRead(): Promise<{ updated: number }> {
    return this.request<{ updated: number }>("POST", "/inbox/read-all");
  }

  /** List audit entries, newest first, optionally filtered. */
  async auditEntries(filter?: {
    category?: string;
    action?: string;
    sessionId?: string;
    since?: number;
    until?: number;
    limit?: number;
  }): Promise<HarnessAuditEntry[]> {
    const params = new URLSearchParams();
    if (filter?.category) params.set("category", filter.category);
    if (filter?.action) params.set("action", filter.action);
    if (filter?.sessionId) params.set("sessionId", filter.sessionId);
    if (filter?.since !== undefined) params.set("since", String(filter.since));
    if (filter?.until !== undefined) params.set("until", String(filter.until));
    if (filter?.limit !== undefined) params.set("limit", String(filter.limit));
    const query = params.toString();
    return this.request<HarnessAuditEntry[]>("GET", `/audit${query ? `?${query}` : ""}`);
  }

  /** Read audit totals, optionally scoped to one category. */
  async auditCount(category?: string): Promise<HarnessAuditCount> {
    const query = category ? `?category=${encodeURIComponent(category)}` : "";
    return this.request<HarnessAuditCount>("GET", `/audit/count${query}`);
  }

  /** List creator console requests, newest first. */
  async creatorRequests(): Promise<HarnessCreatorRequest[]> {
    return this.request<HarnessCreatorRequest[]>("GET", "/creator/requests");
  }

  /** Create a draft creator console request. */
  async createCreatorRequest(
    input: HarnessCreateCreatorRequestInput,
  ): Promise<HarnessCreatorRequest> {
    return this.request<HarnessCreatorRequest>("POST", "/creator/requests", input);
  }

  /** Read one creator console request. */
  async creatorRequest(id: string): Promise<HarnessCreatorRequest> {
    return this.request<HarnessCreatorRequest>(
      "GET",
      `/creator/requests/${encodeURIComponent(id)}`,
    );
  }

  /** Delete a creator request that has not been applied. */
  async removeCreatorRequest(id: string): Promise<{ id: string; removed: boolean }> {
    return this.request<{ id: string; removed: boolean }>(
      "DELETE",
      `/creator/requests/${encodeURIComponent(id)}`,
    );
  }

  /** Plan a creator request and record its redacted plan. */
  async planCreatorRequest(
    id: string,
    body?: {
      action?: string;
      target?: string;
      registry?: string;
      source?: string;
      files?: HarnessCreatorSourceFile[];
    },
  ): Promise<HarnessCreatorRequest> {
    return this.request<HarnessCreatorRequest>(
      "POST",
      `/creator/requests/${encodeURIComponent(id)}/plan`,
      body ?? {},
    );
  }

  /** Build the sandbox preview and diff for a planned creator request. */
  async buildCreatorRequest(id: string): Promise<HarnessCreatorRequest> {
    return this.request<HarnessCreatorRequest>(
      "POST",
      `/creator/requests/${encodeURIComponent(id)}/build`,
    );
  }

  /**
   * @description Records an approval decision for a previewed creator request
   * @param {string} id The creator request id.
   * @param {object} body Approval decision payload with `approved` and optional `note`/`previewDigest`.
   * @param {HarnessApprovalAccessInput} [access] Optional human approval credential override.
   * @return {Promise<HarnessCreatorRequest>} the updated creator request view.
   * @method
   */
  async approveCreatorRequest(
    id: string,
    body: {
      approved: boolean;
      note?: string;
      previewDigest?: string;
    },
    access?: HarnessApprovalAccessInput,
  ): Promise<HarnessCreatorRequest> {
    const payload: {
      approved: boolean;
      note?: string;
      previewDigest?: string;
    } = {
      approved: body.approved,
      ...(body.note !== undefined ? { note: body.note } : {}),
      ...(body.previewDigest !== undefined
        ? { previewDigest: body.previewDigest }
        : {}),
    };
    const headers = await this.approvalAuthHeaders(access?.credential);
    return this.request<HarnessCreatorRequest>(
      "POST",
      `/creator/requests/${encodeURIComponent(id)}/approve`,
      payload,
      { headers },
    );
  }

  /**
   * @description Applies an approved creator request through the plugin loader
   * @param {string} id The creator request id.
   * @param {HarnessApprovalAccessInput} [access] Optional human approval credential override.
   * @return {Promise<HarnessCreatorRequest>} the applied creator request view.
   * @method
   */
  async applyCreatorRequest(
    id: string,
    access?: HarnessApprovalAccessInput,
  ): Promise<HarnessCreatorRequest> {
    const headers = await this.approvalAuthHeaders(access?.credential);
    return this.request<HarnessCreatorRequest>(
      "POST",
      `/creator/requests/${encodeURIComponent(id)}/apply`,
      {},
      { headers },
    );
  }

  /**
   * @description Rolls back an applied creator request
   * @param {string} id The creator request id.
   * @param {HarnessApprovalAccessInput} [access] Optional human approval credential override.
   * @return {Promise<HarnessCreatorRequest>} the rolled-back creator request view.
   * @method
   */
  async rollbackCreatorRequest(
    id: string,
    access?: HarnessApprovalAccessInput,
  ): Promise<HarnessCreatorRequest> {
    const headers = await this.approvalAuthHeaders(access?.credential);
    return this.request<HarnessCreatorRequest>(
      "POST",
      `/creator/requests/${encodeURIComponent(id)}/rollback`,
      {},
      { headers },
    );
  }

  /** Cancel a creator request that has not been applied. */
  async cancelCreatorRequest(id: string): Promise<HarnessCreatorRequest> {
    return this.request<HarnessCreatorRequest>(
      "POST",
      `/creator/requests/${encodeURIComponent(id)}/cancel`,
    );
  }

  /** Read the redacted audit trail for a creator request, oldest first. */
  async creatorRequestAudit(id: string): Promise<HarnessCreatorAuditEvent[]> {
    return this.request<HarnessCreatorAuditEvent[]>(
      "GET",
      `/creator/requests/${encodeURIComponent(id)}/audit`,
    );
  }

  /**
   * @description Mints a short-lived single-use approval session token
   * @param {HarnessApprovalCredential} [credential] Optional static human credential; a nonce-only credential is rejected.
   * @return {Promise<HarnessApprovalSession>} the issued token, expiry, derived actor, and header name.
   * @throws {HarnessError} with status 401 when no static credential is available or the session mint is refused.
   * @method
   */
  async approvalSession(
    credential?: HarnessApprovalCredential,
  ): Promise<HarnessApprovalSession> {
    const resolved = effectiveApprovalCredential(credential);
    if (resolved.nonce && !hasStaticApprovalCredential(resolved)) {
      throw new HarnessError(
        "A one-time approval nonce cannot mint another approval session",
        "HarnessApprovalCredentialError",
        401,
      );
    }
    const headers = approvalCredentialHeaders(resolved);
    return this.request<HarnessApprovalSession>(
      "POST",
      "/approvals/session",
      undefined,
      { headers },
    );
  }

  /** Read the approval mode of a session, started or not. */
  async sessionPermission(sessionId: string): Promise<WorkspaceSessionPermission> {
    return this.request<WorkspaceSessionPermission>(
      "GET",
      `/sessions/${encodeURIComponent(sessionId)}/permission`,
      undefined,
      { quiet: true },
    );
  }

  /**
   * @description Choose the approval mode of a session
   * @summary Narrowing needs no credential. When the server refuses with 401 the
   * request is repeated once with the configured human credential, if there is one.
   * @param {string} sessionId - the session, started or not.
   * @param {string} mode - `agent`, `edits`, `auto` or `full`.
   * @return {Promise<WorkspaceSessionPermission>} the mode now applied.
   * @throws {HarnessError} with status 401 when widening without a valid credential.
   * @method
   */
  async selectSessionPermission(
    sessionId: string,
    mode: "agent" | "edits" | "auto" | "full",
    access?: HarnessApprovalAccessInput,
  ): Promise<WorkspaceSessionPermission> {
    const path = `/sessions/${encodeURIComponent(sessionId)}/permission`;
    if (access?.credential?.pin) {
      const headers = await this.approvalAuthHeaders(access.credential);
      return this.request<WorkspaceSessionPermission>("POST", path, { mode }, { headers, quiet: true });
    }
    try {
      return await this.request<WorkspaceSessionPermission>("POST", path, { mode }, { quiet: true });
    } catch (error) {
      if ((error as { code?: number }).code !== 401) throw error;
      const headers = await this.approvalAuthHeaders();
      if (!Object.keys(headers).length) throw error;
      return this.request<WorkspaceSessionPermission>("POST", path, { mode }, { headers });
    }
  }

  /** What the page has to type after a refused decision: the PIN, the configured token or nothing. */
  async approvalAccess(): Promise<{ secret: "pin" | "token" | null; pinLength?: number }> {
    return this.request<{ secret: "pin" | "token" | null; pinLength?: number }>("GET", "/approvals/access");
  }

  /** Pending tool approvals of a session and of its children. */
  async sessionApprovals(sessionId: string): Promise<WorkspaceApprovalRequest[]> {
    return this.request<WorkspaceApprovalRequest[]>(
      "GET",
      `/sessions/${encodeURIComponent(sessionId)}/approvals`,
      undefined,
      { quiet: true },
    );
  }

  /** List pending human approvals from the web approval broker. */
  async approvals(): Promise<HarnessApprovalRequest[]> {
    return this.request<HarnessApprovalRequest[]>("GET", "/approvals");
  }

  /** Read one approval snapshot by id. */
  async approval(id: string): Promise<HarnessApprovalSnapshot> {
    return this.request<HarnessApprovalSnapshot>(
      "GET",
      `/approvals/${encodeURIComponent(id)}`,
    );
  }

  /**
   * @description Records an explicit human approve/deny decision for a pending approval
   * @param {string} id The approval request id.
   * @param {HarnessApprovalResponseInput} body Decision payload containing `approved` and optional `reason`/`at`.
   * @param {HarnessApprovalAccessInput} [access] Optional human approval credential override.
   * @return {Promise<HarnessApprovalSnapshot>} the updated approval snapshot.
   * @method
   */
  async respondApproval(
    id: string,
    body: HarnessApprovalResponseInput,
    access?: HarnessApprovalAccessInput,
  ): Promise<HarnessApprovalSnapshot> {
    const payload: HarnessApprovalResponseInput = {
      approved: body.approved,
      ...(body.reason !== undefined ? { reason: body.reason } : {}),
      ...(body.at !== undefined ? { at: body.at } : {}),
    };
    const headers = await this.approvalAuthHeaders(access?.credential);
    return this.request<HarnessApprovalSnapshot>(
      "POST",
      `/approvals/${encodeURIComponent(id)}`,
      payload,
      { headers },
    );
  }

  /**
   * List the pending core interactions, optionally for one session.
   * @summary Covers the questions of `ask_user` and `exit_plan_mode` and any
   * approval opened on the core interaction service, independent of plugins.
   */
  async pendingInteractions(
    sessionId?: string,
    options: { quiet?: boolean } = {},
  ): Promise<TerminalInteractionSnapshot[]> {
    const query = sessionId ? `?sessionId=${encodeURIComponent(sessionId)}` : "";
    const response = await this.request<TerminalInteractionSnapshot[]>(
      "GET",
      `/interactions${query}`,
      undefined,
      options,
    );
    return Array.isArray(response) ? response : [];
  }

  /** Read one core interaction snapshot. */
  async interaction(id: string): Promise<TerminalInteractionSnapshot> {
    return this.request<TerminalInteractionSnapshot>(
      "GET",
      `/interactions/${encodeURIComponent(id)}`,
    );
  }

  /**
   * @description Answer a core question or record a core approval decision
   * @summary Approval-kind requests mint or reuse a human approval credential
   * header; question answers are posted unchanged without a credential.
   * @param {string} id The interaction id.
   * @param {TerminalQuestionResult | TerminalApprovalDecision} answer The question answer or approval decision.
   * @param {string} [reason] Optional reason recorded with the decision.
   * @param {TerminalInteractionAccessInput} [access] Kind and optional credential override.
   * @return {Promise<TerminalInteractionSnapshot>} the settled interaction snapshot.
   */
  async answerInteraction(
    id: string,
    answer: TerminalQuestionResult | TerminalApprovalDecision,
    reason?: string,
    access?: TerminalInteractionAccessInput & { quiet?: boolean },
  ): Promise<TerminalInteractionSnapshot> {
    const approval =
      access?.kind === "approval" || isTerminalApprovalDecision(answer);
    const headers = approval
      ? await this.approvalAuthHeaders(access?.credential)
      : undefined;
    const payloadAnswer = approval
      ? { approved: (answer as TerminalApprovalDecision).approved }
      : answer;
    return this.request<TerminalInteractionSnapshot>(
      "POST",
      `/interactions/${encodeURIComponent(id)}/answer`,
      { answer: payloadAnswer, ...(reason ? { reason } : {}) },
      { ...(headers ? { headers } : {}), quiet: access?.quiet },
    );
  }

  /**
   * @description Cancel a pending core interaction
   * @summary Resolves the interaction kind from the snapshot when omitted,
   * minting a human approval credential for approval-kind cancellations.
   * @param {string} id The interaction id.
   * @param {string} [reason] Optional cancellation reason.
   * @param {TerminalInteractionAccessInput} [access] Kind and optional credential override.
   * @return {Promise<TerminalInteractionSnapshot>} the cancelled interaction snapshot.
   */
  async cancelInteraction(
    id: string,
    reason?: string,
    access?: TerminalInteractionAccessInput & { quiet?: boolean },
  ): Promise<TerminalInteractionSnapshot> {
    const kind = access?.kind ?? (await this.interaction(id)).kind;
    const headers =
      kind === "approval"
        ? await this.approvalAuthHeaders(access?.credential)
        : undefined;
    return this.request<TerminalInteractionSnapshot>(
      "POST",
      `/interactions/${encodeURIComponent(id)}/cancel`,
      reason ? { reason } : {},
      { ...(headers ? { headers } : {}), quiet: access?.quiet },
    );
  }

  /**
   * List the pending terminal interactions, optionally for one session.
   * @summary Pass `quiet` when the optional terminal plugin may be disabled so
   * an expected 404 is not logged.
   */
  async terminalInteractions(
    sessionId?: string,
    options: { quiet?: boolean } = {},
  ): Promise<TerminalInteractionSnapshot[]> {
    const query = sessionId ? `?sessionId=${encodeURIComponent(sessionId)}` : "";
    const response = await this.request<TerminalInteractionSnapshot[]>(
      "GET",
      `/terminal/interactions${query}`,
      undefined,
      options,
    );
    return Array.isArray(response) ? response : [];
  }

  /** Read one terminal interaction snapshot. */
  async terminalInteraction(id: string): Promise<TerminalInteractionSnapshot> {
    return this.request<TerminalInteractionSnapshot>(
      "GET",
      `/terminal/interactions/${encodeURIComponent(id)}`,
    );
  }

  /**
   * @description Answer a terminal question or record an approval decision
   * @summary Approval-kind requests mint or reuse a human approval credential
   * header and reduce the answer to the boolean decision; question answers are
   * posted unchanged without a credential.
   * @param {string} id The interaction id.
   * @param {TerminalQuestionResult | TerminalApprovalDecision} answer The question answer or approval decision.
   * @param {string} [reason] Optional reason recorded with the decision.
   * @param {TerminalInteractionAccessInput} [access] Kind and optional credential override.
   * @return {Promise<TerminalInteractionSnapshot>} the settled interaction snapshot.
   * @throws {HarnessError} with status 401 when an approval lacks a usable human credential.
   * Pass `quiet` in `access` to keep an expected failure out of the application log.
   */
  async answerTerminalInteraction(
    id: string,
    answer: TerminalQuestionResult | TerminalApprovalDecision,
    reason?: string,
    access?: TerminalInteractionAccessInput & { quiet?: boolean },
  ): Promise<TerminalInteractionSnapshot> {
    const approval =
      access?.kind === "approval" || isTerminalApprovalDecision(answer);
    const headers = approval
      ? await this.approvalAuthHeaders(access?.credential)
      : undefined;
    const payloadAnswer = approval
      ? { approved: (answer as TerminalApprovalDecision).approved }
      : answer;
    return this.request<TerminalInteractionSnapshot>(
      "POST",
      `/terminal/interactions/${encodeURIComponent(id)}/answer`,
      { answer: payloadAnswer, ...(reason ? { reason } : {}) },
      { ...(headers ? { headers } : {}), quiet: access?.quiet },
    );
  }

  /**
   * @description Cancel a pending terminal interaction
   * @summary Resolves the interaction kind from the snapshot when omitted,
   * mints or reuses a human approval credential header for approval-kind
   * cancellations, and keeps question cancellation credential-free.
   * @param {string} id The interaction id.
   * @param {string} [reason] Optional cancellation reason.
   * @param {TerminalInteractionAccessInput} [access] Kind and optional credential override.
   * @return {Promise<TerminalInteractionSnapshot>} the cancelled interaction snapshot.
   * @throws {HarnessError} with status 401 when an approval cancellation lacks a usable human credential.
   * Pass `quiet` in `access` to keep an expected failure out of the application log.
   */
  async cancelTerminalInteraction(
    id: string,
    reason?: string,
    access?: TerminalInteractionAccessInput & { quiet?: boolean },
  ): Promise<TerminalInteractionSnapshot> {
    const kind = access?.kind ?? (await this.terminalInteraction(id)).kind;
    const headers =
      kind === "approval"
        ? await this.approvalAuthHeaders(access?.credential)
        : undefined;
    return this.request<TerminalInteractionSnapshot>(
      "POST",
      `/terminal/interactions/${encodeURIComponent(id)}/cancel`,
      reason ? { reason } : {},
      { ...(headers ? { headers } : {}), quiet: access?.quiet },
    );
  }

  /**
   * Open the live SSE frame stream for one session.
   *
   * When {@link resolveHarnessApiToken} returns a token, the fetch sends it as
   * `Authorization: Bearer`; an authenticated server also requires the
   * `sessionId` query parameter, which is omitted only for an unfiltered stream.
   */
    // PERSISTENT-CONNECTION: one, for the open session, only while its turn runs.
  startEventStream(
    sessionId: string | undefined,
    handlers: HarnessEventStreamHandlers,
  ): HarnessEventStream {
    const controller = new AbortController();
    const params = new URLSearchParams();
    if (sessionId) params.set("sessionId", sessionId);
    const query = params.toString();
    const url = `${this.baseUrl}/events/stream${query ? `?${query}` : ""}`;
    let settle: { resolve: () => void; reject: (error: unknown) => void } | null = null;
    const ready = new Promise<void>((resolve, reject) => {
      settle = {
        resolve: () => {
          if (!settle) return;
          settle = null;
          resolve();
        },
        reject: (error) => {
          if (!settle) return;
          settle = null;
          reject(error);
        },
      };
    });
    void this.consumeStream(url, controller, handlers, () => settle?.resolve(), (error) => settle?.reject(error));
    return { controller, ready };
  }

  /**
   * Open the live SSE stream for tool approval requested/resolved events.
   * @param {HarnessApprovalStreamHandlers} handlers - event callbacks and abort hooks.
   * @return {HarnessEventStream} stream controller and readiness promise.
   * @method
   */
    // PERSISTENT-CONNECTION: one, for the open session, only while its approvals are watched.
  startApprovalStream(
    handlers: HarnessApprovalStreamHandlers,
  ): HarnessEventStream {
    const controller = new AbortController();
    const url = `${this.baseUrl}/sse/approvals/stream`;
    let settle: { resolve: () => void; reject: (error: unknown) => void } | null = null;
    const ready = new Promise<void>((resolve, reject) => {
      settle = {
        resolve: () => {
          if (!settle) return;
          settle = null;
          resolve();
        },
        reject: (error) => {
          if (!settle) return;
          settle = null;
          reject(error);
        },
      };
    });
    void this.consumeStream(
      url,
      controller,
      {
        onFrame: (frame) => {
          handlers.onFrame?.(frame);
          if (frame.channel === "approval/resolved") {
            const event = normalizeApprovalResolved(frame.data);
            if (event) handlers.onResolved?.(event);
            return;
          }
          if (frame.channel === "approval/requested") {
            const event = normalizeApprovalRequested(frame.data);
            if (event) handlers.onRequested?.(event);
          }
        },
        onError: handlers.onError,
        onClose: handlers.onClose,
      },
      () => settle?.resolve(),
      (error) => settle?.reject(error),
    );
    return { controller, ready };
  }

  /**
   * Open the reconnect-capable session SSE stream at an optional cursor.
   *
   * The server replays durable events after `after` and then follows live
   * traffic, so a reconnecting client resumes without duplication or loss.
   */
    // PERSISTENT-CONNECTION: one, for the open session, only while its turn runs.
  async openSessionStream(
    sessionId: string,
    cursor: number | undefined,
    signal: AbortSignal,
  ): Promise<Response> {
    const params = new URLSearchParams();
    if (cursor !== undefined) params.set("after", String(cursor));
    const query = params.toString();
    const url = `${this.baseUrl}/sessions/${encodeURIComponent(sessionId)}/stream${query ? `?${query}` : ""}`;
    const headers: Record<string, string> = {
      Accept: "text/event-stream",
    };
    const token = resolveHarnessApiToken();
    if (token) headers["Authorization"] = `Bearer ${token}`;
    if (cursor !== undefined) headers["Last-Event-ID"] = `${sessionId}:${cursor}`;
    try {
      // PERSISTENT-CONNECTION: one, for the open session, only while its turn runs.
      return await fetch(url, {
        headers,
        signal,
        cache: "no-store",
      });
    } catch (error) {
      throw this.mapError(error, "Failed to open the harness session stream");
    }
  }

  private async consumeStream(
    url: string,
    controller: AbortController,
    handlers: HarnessEventStreamHandlers,
    onConnected: () => void,
    onConnectFailed: (error: unknown) => void,
  ): Promise<void> {
    let response: Response;
    try {
      const headers: Record<string, string> = {
        Accept: "text/event-stream",
      };
      const token = resolveHarnessApiToken();
      if (token) headers["Authorization"] = `Bearer ${token}`;
      // PERSISTENT-CONNECTION: one, for the stream's caller, until the returned controller aborts it.
      response = await fetch(url, {
        headers,
        signal: controller.signal,
        cache: "no-store",
      });
    } catch (error) {
      const mapped = controller.signal.aborted
        ? new HarnessError("Harness event stream was aborted", "EventStreamAbortedError", 499)
        : this.mapError(error, "Failed to connect to the harness event stream");
      onConnectFailed(mapped);
      if (!controller.signal.aborted) handlers.onError(mapped);
      return;
    }
    if (!response.ok || !response.body) {
      const error = new HarnessError(
        `Harness event stream rejected with status ${response.status}`,
        "EventStreamError",
        response.status,
      );
      onConnectFailed(error);
      handlers.onError(error);
      return;
    }
    onConnected();
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    try {
      while (!controller.signal.aborted) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        let boundary = buffer.indexOf("\n\n");
        while (boundary >= 0) {
          const chunk = buffer.slice(0, boundary);
          buffer = buffer.slice(boundary + 2);
          const frame = parseSseChunk(chunk);
          if (frame) handlers.onFrame(frame);
          boundary = buffer.indexOf("\n\n");
        }
      }
    } catch (error) {
      if (!controller.signal.aborted) {
        handlers.onError(this.mapError(error, "Harness event stream failed"));
      }
    } finally {
      try {
        reader.releaseLock();
      } catch {
        // The stream may already be closed; releasing is best effort.
      }
      handlers.onClose?.();
    }
  }

  private async approvalAuthHeaders(
    credential?: HarnessApprovalCredential,
  ): Promise<Record<string, string>> {
    const resolved = effectiveApprovalCredential(credential);
    if (resolved.nonce) {
      return { [HARNESS_APPROVAL_TOKEN_HEADER]: resolved.nonce };
    }
    if (credential?.pin) {
      return {
        ...approvalCredentialHeaders(resolved),
        [HARNESS_APPROVAL_PIN_HEADER]: credential.pin,
      };
    }
    // Nothing to prove with: the server of this computer takes the decision as it is.
    if (!hasStaticApprovalCredential(resolved)) return {};
    const session = await this.approvalSession(credential);
    const token =
      typeof session?.token === "string" ? session.token.trim() : "";
    if (!token) {
      throw new HarnessError(
        "The harness approval session did not return a session token",
        "HarnessApprovalSessionError",
        401,
      );
    }
    const header =
      typeof session.header === "string" && session.header.trim().length > 0
        ? session.header.trim()
        : HARNESS_APPROVAL_TOKEN_HEADER;
    return { [header]: token };
  }

  private async request<T>(
    method: "GET" | "POST" | "PUT" | "DELETE",
    path: string,
    body?: unknown,
    options: {
      quiet?: boolean;
      headers?: Record<string, string>;
    } = {},
  ): Promise<T> {
    const url = `${this.baseUrl}${path}`;
    const headers =
      options.headers && Object.keys(options.headers).length > 0
        ? options.headers
        : undefined;
    const httpOptions = headers ? { headers } : undefined;
    try {
      if (method === "GET") {
        return await firstValueFrom(
          httpOptions
            ? this.http.get<T>(url, httpOptions)
            : this.http.get<T>(url),
        );
      }
      if (method === "PUT") {
        return await firstValueFrom(
          httpOptions
            ? this.http.put<T>(url, body ?? {}, httpOptions)
            : this.http.put<T>(url, body ?? {}),
        );
      }
      if (method === "DELETE") {
        return (await firstValueFrom(
          httpOptions
            ? this.http.delete<void>(url, httpOptions)
            : this.http.delete<void>(url),
        )) as unknown as T;
      }
      return await firstValueFrom(
        httpOptions
          ? this.http.post<T>(url, body ?? {}, httpOptions)
          : this.http.post<T>(url, body ?? {}),
      );
    } catch (error) {
      if (!options.quiet) {
        this.log.error(`Harness REST ${method} ${path} failed`, asError(error));
      }
      throw this.mapError(error, `Harness REST ${method} ${path} failed`);
    }
  }

  private mapError(error: unknown, message: string): HarnessError {
    if (error instanceof HarnessError) return error;
    if (error instanceof HttpErrorResponse) {
      const detail = extractHttpDetail(error);
      return new HarnessError(
        `${message}: ${detail} (HTTP ${error.status})`,
        "HarnessHttpError",
        error.status || 500,
      );
    }
    const detail = error instanceof Error ? error.message : String(error);
    return new HarnessError(`${message}: ${detail}`, "HarnessClientError", 500);
  }

  /** Goal calls keep only the server message (with its reason), which the strip shows inline. */
  private async goalRequest<T>(
    method: "GET" | "POST",
    path: string,
    body?: unknown,
    quiet = false,
  ): Promise<T> {
    try {
      return await this.request<T>(method, path, body, quiet ? { quiet: true } : undefined);
    } catch (error) {
      if (error instanceof HarnessError) {
        const match = /Harness REST [A-Z]+ .* failed: ([\s\S]*) \(HTTP \d+\)$/.exec(
          error.message,
        );
        if (match) throw new HarnessError(match[1], error.name, error.code);
      }
      throw error;
    }
  }
}

function normalizeApprovalRequest(value: unknown): HarnessApprovalRequest | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  const id = typeof record["id"] === "string" ? record["id"] : "";
  const tool = typeof record["tool"] === "string" ? record["tool"] : "";
  if (!id || !tool) return null;
  const createdAt =
    typeof record["createdAt"] === "number" && Number.isFinite(record["createdAt"])
      ? record["createdAt"]
      : Date.now();
  const sessionId =
    typeof record["sessionId"] === "string" && record["sessionId"]
      ? record["sessionId"]
      : undefined;
  return {
    id,
    tool,
    args: record["args"] ?? {},
    ...(sessionId ? { sessionId } : {}),
    createdAt,
  };
}

function normalizeApprovalTool(
  value: unknown,
  fallbackName: string,
): HarnessApprovalTool {
  if (value && typeof value === "object" && !Array.isArray(value)) {
    const record = value as Record<string, unknown>;
    const name =
      typeof record["name"] === "string" && record["name"]
        ? record["name"]
        : fallbackName;
    const description =
      typeof record["description"] === "string" ? record["description"] : undefined;
    const parameters =
      record["parameters"] && typeof record["parameters"] === "object"
        ? (record["parameters"] as Record<string, any>)
        : undefined;
    return {
      name,
      ...(description ? { description } : {}),
      ...(parameters ? { parameters } : {}),
    };
  }
  return { name: fallbackName };
}

function normalizeApprovalDecision(value: unknown): HarnessApprovalDecision | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  if (typeof record["approved"] !== "boolean") return null;
  const id = typeof record["id"] === "string" ? record["id"] : "";
  const actor =
    typeof record["actor"] === "string" && record["actor"]
      ? record["actor"]
      : "unknown";
  const reason =
    typeof record["reason"] === "string" && record["reason"]
      ? record["reason"]
      : undefined;
  const at =
    typeof record["at"] === "number" && Number.isFinite(record["at"])
      ? record["at"]
      : Date.now();
  return {
    id,
    approved: record["approved"],
    actor,
    ...(reason ? { reason } : {}),
    at,
  };
}

function normalizeApprovalRequested(
  data: Record<string, any> | undefined,
): HarnessApprovalRequestedEvent | null {
  if (!data) return null;
  const request = normalizeApprovalRequest(data["request"] ?? data);
  if (!request) return null;
  const id = typeof data["id"] === "string" && data["id"] ? data["id"] : request.id;
  return {
    id,
    request: { ...request, id },
    tool: normalizeApprovalTool(data["tool"], request.tool),
  };
}

function normalizeApprovalResolved(
  data: Record<string, any> | undefined,
): HarnessApprovalResolvedEvent | null {
  const requested = normalizeApprovalRequested(data);
  if (!requested) return null;
  const decision = normalizeApprovalDecision(data?.["decision"]);
  if (!decision) return null;
  return {
    ...requested,
    decision: { ...decision, id: decision.id || requested.id },
  };
}

/** Parse one raw SSE event block into a harness frame. */
export function parseSseChunk(raw: string): HarnessSseFrame | null {
  const lines = raw.split("\n");
  let channel = "message";
  let id: string | undefined;
  const dataLines: string[] = [];
  for (const line of lines) {
    if (!line || line.startsWith(":")) continue;
    const separator = line.indexOf(":");
    const field = separator >= 0 ? line.slice(0, separator) : line;
    const value = separator >= 0 ? line.slice(separator + 1).replace(/^ /, "") : "";
    if (field === "event") channel = value;
    else if (field === "data") dataLines.push(value);
    else if (field === "id" && value.length) id = value;
  }
  if (!dataLines.length) return null;
  const payload = dataLines.join("\n");
  try {
    const parsed = JSON.parse(payload);
    const data =
      parsed && typeof parsed === "object" && !Array.isArray(parsed)
        ? (parsed as Record<string, any>)
        : { value: parsed };
    return id ? { id, channel, data } : { channel, data };
  } catch {
    return id
      ? { id, channel, data: { value: payload } }
      : { channel, data: { value: payload } };
  }
}

function extractHttpDetail(error: HttpErrorResponse): string {
  const body = error.error;
  if (typeof body === "string" && body.length > 0) return body;
  if (body && typeof body === "object") {
    const record = body as Record<string, unknown>;
    const code =
      typeof record["code"] === "string" && record["code"].length > 0
        ? record["code"]
        : undefined;
    const withCode = (text: string): string =>
      code && !text.includes(code) ? `${text} (${code})` : text;
    const message = record["message"] ?? record["error"];
    if (typeof message === "string") return withCode(message);
    if (Array.isArray(message)) return withCode(message.join(", "));
    if (code) return code;
  }
  return error.message;
}

function isHarnessFileLike(
  input: HarnessFileLike | HarnessAttachmentUpload
): input is HarnessFileLike {
  const candidate = input as HarnessFileLike;
  return (
    !!candidate &&
    typeof candidate === "object" &&
    typeof candidate.name === "string" &&
    typeof candidate.arrayBuffer === "function"
  );
}

function bytesToBase64(data: ArrayBuffer | Uint8Array): string {
  const bytes = data instanceof Uint8Array ? data : new Uint8Array(data);
  const bufferCtor = (globalThis as { Buffer?: any }).Buffer;
  if (bufferCtor && typeof bufferCtor.from === "function") {
    return bufferCtor.from(bytes).toString("base64");
  }
  let binary = "";
  const chunkSize = 0x8000;
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    const chunk = bytes.subarray(offset, offset + chunkSize);
    binary += String.fromCharCode.apply(null, Array.from(chunk));
  }
  return btoa(binary);
}
