import { HttpClient, HttpErrorResponse } from "@angular/common/http";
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
import { HarnessError } from "@decaf-ts/harness/shared";
import type {
  BrandingTarget,
  LlmProviderDescriptor,
} from "@decaf-ts/harness/shared";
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

export type HarnessBudgetScope = "company" | "project";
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

export type HarnessRoutingRole = "primary" | "cheap" | "fallback";

export const HARNESS_ROUTING_ROLES: readonly HarnessRoutingRole[] = [
  "primary",
  "cheap",
  "fallback",
];

export interface HarnessRoutingRoleSelection {
  provider?: string;
  model?: string;
}

export interface HarnessRoutingPolicy {
  primary?: HarnessRoutingRoleSelection;
  cheap?: HarnessRoutingRoleSelection;
  fallback?: HarnessRoutingRoleSelection;
}

export interface HarnessRoutingSelection {
  provider: string;
  model: string;
  role: HarnessRoutingRole;
  reason?: string;
}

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

/** One plugin-contributed slash command as returned by `GET /commands`. */
export interface HarnessCommandDescriptor {
  id: string;
  pluginId?: string;
  label: string;
  title: string;
  description?: string;
  category?: string;
  icon?: string;
  shortcut?: string;
  handler?: string;
  enabled: boolean;
  available: boolean;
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
  error?: string;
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
  versions: Array<{ version: string; current: boolean }>;
  error?: string;
}

/** The revisioned client-plane contribution catalog. */
export interface HarnessContributionCatalog {
  catalogRevision: number;
  panels: PanelContribution[];
  pages: PageContribution[];
  flow: FlowStepContribution[];
  theme: ThemeContribution[];
  locales: LocaleNamespaceContribution[];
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

/** Files plugin settings as returned by `GET /files/settings`. */
export interface HarnessFilesSettings {
  enabled: boolean;
  ignoreFiles: Array<any>;
  ignoreFilesConfigured?: boolean;
  workspaceIgnoreFiles: Array<any>;
  ignorePastedMentions?: boolean;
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

/** Poteto checkpoint cadence returned by `GET /workflow/settings`. */
export interface HarnessWorkflowCheckpoint {
  contextPercent: number;
  triggerTurns: number;
  repeatTurns: number;
}

/** Workflow preferences as returned by `GET /workflow/settings`. */
export interface HarnessWorkflowPreferences {
  potetoDefault: boolean;
  restrictSubagentModels: boolean;
  checkpoint: HarnessWorkflowCheckpoint;
  budget?: string;
  updatedAt: number;
}

/** Partial workflow preferences update accepted by `PUT /workflow/settings`. */
export interface HarnessWorkflowPreferencesPatch {
  potetoDefault?: boolean;
  budget?: string | null;
  restrictSubagentModels?: boolean;
  checkpoint?: Partial<HarnessWorkflowCheckpoint>;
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

/** Immutable redacted plan produced for a creator request. */
export interface HarnessCreatorPlan {
  version: 1;
  action: "install" | "update" | "remove";
  pluginName: string;
  registry?: string;
  source?: string;
  sourceKind: "scaffold" | "local";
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
  sourceKind: "scaffold" | "local" | "installed";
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

/**
 * Resolve the bearer token for authenticated harness event streams.
 *
 * Reads the `HARNESS_API_TOKEN` global (set by the embedding page or build),
 * mirroring the server's `HARNESS__AUTH__TOKEN`. The returned value is sent as
 * `Authorization: Bearer <token>` on SSE fetches; when it is unset the client
 * omits the header and relies on the server's loopback trust.
 * @return {string | undefined} the configured token, when present.
 */
export function resolveHarnessApiToken(): string | undefined {
  const scope = globalThis as unknown as Record<string, unknown>;
  const configured = scope["HARNESS_API_TOKEN"];
  return typeof configured === "string" && configured.length > 0
    ? configured
    : undefined;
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
  private pluginStatusesPromise: Promise<HarnessPluginStatus[]> | null = null;
  readonly baseUrl = resolveHarnessApiBase();

  /** List sessions newest first. */
  async listSessions(): Promise<HarnessSession[]> {
    return this.request<HarnessSession[]>("GET", "/sessions");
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

  async routingPlan(): Promise<HarnessRoutingPlan> {
    return this.request<HarnessRoutingPlan>("GET", "/ai/routing");
  }

  async setRoutingPolicy(
    policy: HarnessRoutingPolicy,
  ): Promise<HarnessRoutingPlan> {
    return this.request<HarnessRoutingPlan>("PUT", "/ai/routing", { policy });
  }

  async aiProviders(): Promise<LlmProviderDescriptor[]> {
    return this.request<LlmProviderDescriptor[]>("GET", "/ai/providers");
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
   * @description Read the global default provider and model.
   * @summary Calls `GET /providers/default` quietly; returns `null` when no
   * complete default selection is stored.
   * @returns {Promise<Object|null>} an object with `provider` and `model`, or
   * `null`.
   * @method
   */
  async providerDefault(): Promise<{ provider: string; model: string } | null> {
    const value = await this.request<{
      provider?: string;
      model?: string;
    } | null>("GET", "/providers/default", undefined, { quiet: true });
    if (!value || !value.provider || !value.model) return null;
    return { provider: value.provider, model: value.model };
  }

  /**
   * @description Store the global default provider and model
   * @summary Calls `PUT /providers/default` with the provider id and optional
   * model id; the providers plugin validates the selection.
   * @param {string} provider - provider id.
   * @param {string} [model] - model id.
   * @returns {Promise<Object>} the persisted default.
   * @method
   */
  async setProviderDefault(
    provider: string,
    model?: string,
  ): Promise<{ provider: string; model?: string }> {
    return this.request<{ provider: string; model?: string }>(
      "PUT",
      "/providers/default",
      model ? { provider, model } : { provider },
    );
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
   * @description List user-configured custom providers.
   * @summary Calls `GET /providers` quietly and returns an empty array when the
   * response is not an array.
   * @returns {Promise<Array<Object>>} persisted provider records.
   * @method
   */
  async listCustomProviders(): Promise<
    Array<{
      id: string;
      label?: string;
      models: string[];
      defaultModel?: string;
      enabled?: boolean;
    }>
  > {
    const value = await this.request<unknown>(
      "GET",
      "/providers",
      undefined,
      { quiet: true },
    );
    return Array.isArray(value) ? (value as any[]) : [];
  }

  /**
   * @description List registered workspaces.
   * @summary Calls `GET /workspaces` quietly and returns an empty array on a
   * non-array response.
   * @returns {Promise<Array<Object>>} workspace descriptors.
   * @method
   */
  async listWorkspaces(): Promise<
    Array<{ workspaceId: string; title: string; path: string }>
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
    Array<{ id: string; name: string; key: string }>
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

  /** Enqueue a user message on a session, optionally carrying the curated model selection. */
  async sendMessage(
    sessionId: string,
    content: string,
    selection?: ChatMessageModelSelection,
    attachments?: readonly ChatMessageAttachment[],
  ): Promise<void> {
    await this.request<unknown>(
      "POST",
      `/sessions/${encodeURIComponent(sessionId)}/messages`,
      chatMessageBody(content, selection, attachments),
    );
  }

  /**
   * Ask the server to cancel the session's currently running turn.
   * @summary Calls `POST /sessions/:id/turns/current/cancel` with an optional
   * `{ reason }` body and normalizes the response to `{ sessionId, cancelled }`.
   * The endpoint returns `cancelled: false` for an idle session and `404` for an
   * unknown session.
   * @param {string} sessionId - the session whose running turn to cancel.
   * @param {string} [reason] - optional abort reason forwarded to the server.
   * @return {Promise<{ sessionId: string; cancelled: boolean }>} the normalized cancel result.
   * @method
   */
  async cancelTurn(
    sessionId: string,
    reason?: string,
  ): Promise<{ sessionId: string; cancelled: boolean }> {
    const raw = await this.request<Record<string, unknown>>(
      "POST",
      `/sessions/${encodeURIComponent(sessionId)}/turns/current/cancel`,
      { ...(reason ? { reason } : {}) },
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
  async listCommands(): Promise<HarnessCommandDescriptor[]> {
    return this.request<HarnessCommandDescriptor[]>("GET", "/commands");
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

  /** Read a session's durable event history. */
  async history(sessionId: string): Promise<HarnessSessionEvent[]> {
    return this.request<HarnessSessionEvent[]>(
      "GET",
      `/sessions/${encodeURIComponent(sessionId)}/events`,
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
    let response: Response;
    try {
      response = await fetchImpl(url, {
        headers: { Accept: "application/json" },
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
   * Read the resolved files plugin settings.
   *
   * The route belongs to the optional files plugin, so callers that only probe
   * whether the surface is mounted can pass `quiet` to keep the expected 404
   * out of the application log.
   */
  async filesSettings(
    options: { quiet?: boolean } = {},
  ): Promise<HarnessFilesSettings> {
    return this.request<HarnessFilesSettings>(
      "GET",
      "/files/settings",
      undefined,
      options,
    );
  }

  /** Update one files settings field through `PUT /files/settings`. */
  async saveFilesSetting(
    field: "enabled" | "ignoreFiles" | "ignorePastedMentions" | "workspaceIgnoreFiles",
    value: unknown,
  ): Promise<HarnessFilesSettings> {
    return this.request<HarnessFilesSettings>("PUT", "/files/settings", {
      field,
      value,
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

  /** Read the persisted workflow preferences. */
  async workflowPreferences(): Promise<HarnessWorkflowPreferences> {
    return this.request<HarnessWorkflowPreferences>("GET", "/workflow/settings");
  }

  /**
   * @description Persist a partial workflow preferences update.
   * @summary Calls `PUT /workflow/settings` with the given patch (`potetoDefault`, `budget`,
   * `restrictSubagentModels` and nested `checkpoint` numbers) and returns the merged snapshot.
   * @param {HarnessWorkflowPreferencesPatch} patch - Fields to update.
   * @returns {Promise<HarnessWorkflowPreferences>} the updated preferences.
   * @method
   */
  async updateWorkflowPreferences(
    patch: HarnessWorkflowPreferencesPatch,
  ): Promise<HarnessWorkflowPreferences> {
    return this.request<HarnessWorkflowPreferences>(
      "PUT",
      "/workflow/settings",
      patch,
    );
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
    body?: { action?: string; target?: string; registry?: string; source?: string },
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

  /** Record an approval decision for a previewed creator request. */
  async approveCreatorRequest(
    id: string,
    body: { approved: boolean; actor?: string; note?: string },
  ): Promise<HarnessCreatorRequest> {
    return this.request<HarnessCreatorRequest>(
      "POST",
      `/creator/requests/${encodeURIComponent(id)}/approve`,
      body,
    );
  }

  /** Apply an approved creator request through the plugin loader. */
  async applyCreatorRequest(id: string): Promise<HarnessCreatorRequest> {
    return this.request<HarnessCreatorRequest>(
      "POST",
      `/creator/requests/${encodeURIComponent(id)}/apply`,
    );
  }

  /** Roll back an applied creator request. */
  async rollbackCreatorRequest(id: string): Promise<HarnessCreatorRequest> {
    return this.request<HarnessCreatorRequest>(
      "POST",
      `/creator/requests/${encodeURIComponent(id)}/rollback`,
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
   * Answer a terminal question or record an approval decision.
   * @summary Pass `quiet` to keep an expected failure out of the application log.
   */
  async answerTerminalInteraction(
    id: string,
    answer: TerminalQuestionResult | TerminalApprovalDecision,
    reason?: string,
    options: { quiet?: boolean } = {},
  ): Promise<TerminalInteractionSnapshot> {
    return this.request<TerminalInteractionSnapshot>(
      "POST",
      `/terminal/interactions/${encodeURIComponent(id)}/answer`,
      { answer, ...(reason ? { reason } : {}) },
      options,
    );
  }

  /**
   * Cancel a pending terminal interaction.
   * @summary Pass `quiet` to keep an expected failure out of the application log.
   */
  async cancelTerminalInteraction(
    id: string,
    reason?: string,
    options: { quiet?: boolean } = {},
  ): Promise<TerminalInteractionSnapshot> {
    return this.request<TerminalInteractionSnapshot>(
      "POST",
      `/terminal/interactions/${encodeURIComponent(id)}/cancel`,
      reason ? { reason } : {},
      options,
    );
  }

  /**
   * Open the live SSE frame stream for one session.
   *
   * When {@link resolveHarnessApiToken} returns a token, the fetch sends it as
   * `Authorization: Bearer`; an authenticated server also requires the
   * `sessionId` query parameter, which is omitted only for an unfiltered stream.
   */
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
   * Open the reconnect-capable session SSE stream at an optional cursor.
   *
   * The server replays durable events after `after` and then follows live
   * traffic, so a reconnecting client resumes without duplication or loss.
   */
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

  private async request<T>(
    method: "GET" | "POST" | "PUT" | "DELETE",
    path: string,
    body?: unknown,
    options: { quiet?: boolean } = {},
  ): Promise<T> {
    const url = `${this.baseUrl}${path}`;
    try {
      if (method === "GET") {
        return await firstValueFrom(this.http.get<T>(url));
      }
      if (method === "PUT") {
        return await firstValueFrom(this.http.put<T>(url, body ?? {}));
      }
      if (method === "DELETE") {
        return (await firstValueFrom(
          this.http.delete<void>(url)
        )) as unknown as T;
      }
      return await firstValueFrom(this.http.post<T>(url, body ?? {}));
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
    const message = record["message"] ?? record["error"];
    if (typeof message === "string") return message;
    if (Array.isArray(message)) return message.join(", ");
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
