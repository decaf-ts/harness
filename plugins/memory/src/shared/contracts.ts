import type { Context } from "@decaf-ts/core";

/**
 * @description API version tag stamped on every memory source and strategy manifest
 * @summary A single literal identifies the composable-memory wire contract; a
 * manifest whose `apiVersion` is not this value is not part of the protocol.
 * @const COMPOSABLE_MEMORY_API_VERSION
 * @category Plugins
 * @memberOf module:harness-memory
 */
export const COMPOSABLE_MEMORY_API_VERSION = "dsh-mnemon/v1" as const;

/**
 * @description Supported event-bus dispatch strategies for `agent/pre-step`
 * @summary Mirrors the harness `EventBus` modes: `emit` is fire-and-forget,
 * `parallel` awaits handlers concurrently, `serial` awaits them in registration
 * order, `waterfall` feeds each handler's result into the next, and `bail` stops
 * at the first handler that returns a value. Memory prompt assembly uses
 * `waterfall` so it can rewrite the assembly it receives.
 * @typedef {"emit" | "parallel" | "serial" | "waterfall" | "bail"} MemoryDispatchMode
 * @memberOf module:harness-memory
 */
export type MemoryDispatchMode =
  | "emit"
  | "parallel"
  | "serial"
  | "waterfall"
  | "bail";

/**
 * @description Memory layer names
 * @summary `working` is per-session and in-process; `project` and
 * `cross-session` persist through decaf `ModelService` over the configured
 * adapter (fs by default).
 * @typedef {"working" | "project" | "cross-session"} MemoryLayer
 * @memberOf module:harness-memory
 */
export type MemoryLayer = "working" | "project" | "cross-session";

/**
 * @description Memory layers that are persisted rather than held in process
 * @typedef {"project" | "cross-session"} MemoryPersistedLayer
 * @memberOf module:harness-memory
 */
export type MemoryPersistedLayer = Exclude<MemoryLayer, "working">;

/**
 * @description Which in-prompt memory file an entry belongs to
 * @summary `user` maps to `USER.md` (profile) and `memory` maps to `MEMORY.md`
 * (working reference / agent-written notes).
 * @typedef {"user" | "memory"} MemoryTarget
 * @memberOf module:harness-memory
 */
export type MemoryTarget = "user" | "memory";

/**
 * @description Ranking weight assigned to a memory entry
 * @summary `critical` sorts ahead of `normal`, which sorts ahead of `low`;
 * ties break by most recently updated.
 * @typedef {"critical" | "normal" | "low"} MemoryImportance
 * @memberOf module:harness-memory
 */
export type MemoryImportance = "critical" | "normal" | "low";

/**
 * @description Kind of record a memory entry holds
 * @summary `fact` entries project into memory files; `skill` entries are
 * surfaced through the memory-backed skill provider.
 * @typedef {"fact" | "skill"} MemoryEntryKind
 * @memberOf module:harness-memory
 */
export type MemoryEntryKind = "fact" | "skill";

/**
 * @description Role a memory source plays in a composed View
 * @summary Extensible string union. The built-in roles are `working-context`,
 * `narrative` and `durable-evidence`; other roles are reported as unsupported
 * diagnostics by the default strategy instead of being silently admitted.
 * @typedef {("working-context" | "narrative" | "durable-evidence" | (string & {}))} MemorySourceRole
 * @memberOf module:harness-memory
 */
export type MemorySourceRole =
  | "working-context"
  | "narrative"
  | "durable-evidence"
  | (string & {});
/**
 * @description Consistency guarantee a source makes about its reads
 * @summary `exact-snapshot` reads a revision pinned at composition time;
 * `namespace-pinned-live-read` reads live state within a pinned namespace.
 * @typedef {"exact-snapshot" | "namespace-pinned-live-read"} MemoryConsistency
 * @memberOf module:harness-memory
 */
export type MemoryConsistency =
  | "exact-snapshot"
  | "namespace-pinned-live-read";

/**
 * @description Capability a source route or action advertises
 * @summary Extensible string union. Built-ins are `status`, `project`,
 * `search`, `write` and `maintain`.
 * @typedef {("status" | "project" | "search" | "write" | "maintain" | (string & {}))} MemoryCapability
 * @memberOf module:harness-memory
 */
export type MemoryCapability =
  | "status"
  | "project"
  | "search"
  | "write"
  | "maintain"
  | (string & {});

/**
 * @description Completion state reported by a mutation receipt
 * @summary Only `committed` moves a write past the receipt gate; `accepted`,
 * `candidate`, `partial`, `failed` and `unknown` never count as a committed
 * write.
 * @typedef {"accepted" | "candidate" | "committed" | "partial" | "failed" | "unknown"} MemoryMutationCompletion
 * @memberOf module:harness-memory
 */
export type MemoryMutationCompletion =
  | "accepted"
  | "candidate"
  | "committed"
  | "partial"
  | "failed"
  | "unknown";

/**
 * @description Execution status reported by a mutation receipt
 * @typedef {"succeeded" | "failed" | "pending"} MemoryReceiptStatus
 * @memberOf module:harness-memory
 */
export type MemoryReceiptStatus = "succeeded" | "failed" | "pending";

/**
 * @description Session/agent/workspace scope a composed View and its operations run under
 * @summary The well-known fields are advisory; sources may add their own keys,
 * so the interface is open for extension.
 * @interface MemoryOperationScope
 * @category Plugins
 * @memberOf module:harness-memory
 */
export interface MemoryOperationScope {
  /** Durable session the memory operation belongs to. */
  sessionId?: string;
  /** Agent identity active for the operation. */
  agentId?: string;
  /** Workspace identity active for the operation. */
  workspaceId?: string;
  /** Additional source-specific scope keys. */
  [key: string]: unknown;
}

/**
 * @description Hard budgets applied while composing and projecting a View
 * @interface MemoryViewBudget
 * @category Plugins
 * @memberOf module:harness-memory
 */
export interface MemoryViewBudget {
  /** Maximum characters of eagerly projected memory text. */
  maxProjectionCharacters: number;
  /** Maximum number of routes a View may offer. */
  maxRoutes: number;
  /** Maximum number of action offers a View may expose. */
  maxActions: number;
  /** Maximum number of evidence items returned by one route call. */
  maxEvidenceResults: number;
  /** Maximum characters of evidence returned by one route call. */
  maxEvidenceCharacters: number;
}

/**
 * @description Input to View composition and source availability probing
 * @interface MemoryViewRequest
 * @category Plugins
 * @memberOf module:harness-memory
 */
export interface MemoryViewRequest {
  /** Scope the View is composed for. */
  scope: MemoryOperationScope;
  /** Scenario label steering strategy selection (for example `agent-turn`). */
  scenario: string;
  /** Budgets the strategy must respect. */
  budget: MemoryViewBudget;
}

/**
 * @description Route a source declares and later offers through a View
 * @summary A route is read-only. Its `id` is the source-local id; the View
 * rewrites it to a fully-qualified exact id.
 * @interface MemorySourceRoute
 * @category Plugins
 * @memberOf module:harness-memory
 */
export interface MemorySourceRoute {
  /** Source-local route id. */
  id: string;
  /** Model-facing description of what the route reads. */
  description: string;
  /** Capability the route implements. */
  capability: MemoryCapability;
  /** JSON Schema describing the accepted `input`. */
  inputSchema: Record<string, unknown>;
  /** Maximum calls this route permits per View. */
  maxCalls: number;
  /** Optional cap on returned items per call. */
  maxResults?: number;
  /** Optional cap on returned characters per call. */
  maxCharacters?: number;
}

/**
 * @description Action a source declares and later offers through a View
 * @summary An action is a mutation offer. Presence of an offer is not
 * authorization; a write exists only after a committed receipt.
 * @interface MemorySourceAction
 * @category Plugins
 * @memberOf module:harness-memory
 */
export interface MemorySourceAction {
  /** Source-local action id. */
  id: string;
  /** Model-facing description of what the action changes. */
  description: string;
  /** Capability the action implements, normally `write`. */
  capability: MemoryCapability;
  /** JSON Schema describing the accepted `input`. */
  inputSchema: Record<string, unknown>;
  /** External authority required before the action may execute, if any. */
  authority?: string;
}

/**
 * @description Static manifest a source publishes at registration
 * @interface MemorySourceManifest
 * @category Plugins
 * @memberOf module:harness-memory
 */
export interface MemorySourceManifest {
  /** Protocol version; always {@link COMPOSABLE_MEMORY_API_VERSION}. */
  apiVersion: typeof COMPOSABLE_MEMORY_API_VERSION;
  /** Discriminator identifying a source manifest. */
  kind: "source";
  /** Source type id, unique within its provider. */
  typeId: string;
  /** npm package that ships the source. */
  packageName: string;
  /** Role the source plays in composition. */
  role: MemorySourceRole;
  /** Capabilities the source supports. */
  capabilities: MemoryCapability[];
  /** Consistency guarantee the source offers. */
  consistency: MemoryConsistency;
  /** Routes the source can offer. */
  routes: MemorySourceRoute[];
  /** Actions the source can offer. */
  actions: MemorySourceAction[];
}

/**
 * @description Runtime facts a source reports when a View is composed
 * @summary Facts are probed before projection so an unavailable source can be
 * diagnosed instead of failing the whole View.
 * @interface MemorySourceFacts
 * @category Plugins
 * @memberOf module:harness-memory
 */
export interface MemorySourceFacts {
  /** Registry-assigned instance key for this source. */
  sourceInstanceKey: string;
  /** Source type id from the manifest. */
  sourceTypeId: string;
  /** Role the source plays in composition. */
  role: MemorySourceRole;
  /** Current availability of the source. */
  availability: "ready" | "degraded" | "unavailable";
  /** Revision token describing the source's current state. */
  revision: string;
  /** Capabilities currently offered. */
  capabilities: MemoryCapability[];
  /** Route ids currently offered. */
  routeIds: string[];
  /** Action ids currently offered. */
  actionIds: string[];
  /** Optional source-specific hints (for example entry counts). */
  hints?: Record<string, unknown>;
}

/**
 * @description Source facts enriched with the manifests the strategy may select
 * @interface MemoryAvailableSource
 * @category Plugins
 * @memberOf module:harness-memory
 */
export interface MemoryAvailableSource extends MemorySourceFacts {
  /** Routes the source currently offers. */
  routes: MemorySourceRoute[];
  /** Actions the source currently offers. */
  actions: MemorySourceAction[];
}

/**
 * @description Request a source receives when a View projects its content
 * @interface MemoryProjectionRequest
 * @category Plugins
 * @memberOf module:harness-memory
 */
export interface MemoryProjectionRequest {
  /** Scope the View is composed for. */
  scope: MemoryOperationScope;
  /** Registry-assigned instance key of the source. */
  sourceInstanceKey: string;
  /** Revision the source reported; projection fails if it has moved. */
  expectedRevision: string;
  /** When `false`, only a read grant is produced, with no projected text. */
  includeProjection: boolean;
  /** Projection mode: `eager` text or a `routed` cover. */
  mode: "eager" | "routed";
  /** Maximum characters of projected text to produce. */
  maxCharacters: number;
}

/**
 * @description One bounded block of projected memory text
 * @interface MemoryViewFragment
 * @category Plugins
 * @memberOf module:harness-memory
 */
export interface MemoryViewFragment {
  /** Stable fragment id. */
  id: string;
  /** Registry-assigned source instance key. */
  sourceInstanceKey: string;
  /** Projection mode the fragment was produced in. */
  mode: "eager" | "routed";
  /** Projected (and possibly truncated) memory text. */
  text: string;
  /** Source revision the fragment was projected from. */
  revision: string;
  /** Optional provenance metadata. */
  provenance?: Record<string, unknown>;
}

/**
 * @description Host-side read grant produced at composition time
 * @summary The grant pins the exact snapshot a View may read. It never reaches
 * the prompt or the model, so a route cannot widen its own read scope.
 * @interface MemoryReadGrant
 * @category Plugins
 * @memberOf module:harness-memory
 */
export interface MemoryReadGrant {
  /** Grant id, referenced by every route of the source. */
  id: string;
  /** Registry-assigned source instance key. */
  sourceInstanceKey: string;
  /** Schema name describing the granted value. */
  schema: string;
  /** Opaque pinned snapshot the routes may read. */
  value: unknown;
  /** Source revision the grant is pinned to. */
  revision: string;
  /** Consistency guarantee attached to the grant. */
  consistency: MemoryConsistency;
}

/**
 * @description Result of projecting one source into a View
 * @interface MemoryViewContribution
 * @category Plugins
 * @memberOf module:harness-memory
 */
export interface MemoryViewContribution {
  /** Projected fragments, possibly empty. */
  fragments: MemoryViewFragment[];
  /** Read grant bound to the projected revision. */
  readGrant?: MemoryReadGrant;
}

/**
 * @description One item of route evidence
 * @interface MemoryEvidenceItem
 * @category Plugins
 * @memberOf module:harness-memory
 */
export interface MemoryEvidenceItem {
  /** Stable item id. */
  id: string;
  /** Item text (quoted memory data). */
  text: string;
  /** Provenance metadata (layer, target, importance, kind, name). */
  provenance: Record<string, unknown>;
  /** Optional relevance score. */
  score?: number;
  /** Revision the item was read at. */
  revision?: string;
}

/**
 * @description Result of executing a View route
 * @interface MemoryEvidence
 * @category Plugins
 * @memberOf module:harness-memory
 */
export interface MemoryEvidence {
  /** Evidence id. */
  id: string;
  /** View that authorized the read. */
  viewId: string;
  /** Fully-qualified route id that produced the evidence. */
  routeId: string;
  /** Registry-assigned source instance key. */
  sourceInstanceKey: string;
  /** ISO timestamp the read was observed at. */
  observedAt: string;
  /** Returned items. */
  items: MemoryEvidenceItem[];
  /** Whether any items or characters were dropped by a budget. */
  truncated: boolean;
  /** Reason the source could not serve the read, when applicable. */
  unavailable?: string;
  /** Optional source-specific metadata (totals, paging). */
  metadata?: Record<string, unknown>;
}

/**
 * @description Receipt returned by an executed View action
 * @summary The write is only reported as done when `status` is `succeeded`,
 * `completion` is `committed`, and `committedAt` parses as a timestamp.
 * @interface MemoryMutationReceipt
 * @category Plugins
 * @memberOf module:harness-memory
 */
export interface MemoryMutationReceipt {
  /** Receipt id. */
  id: string;
  /** View that authorized the mutation. */
  viewId: string;
  /** Action offer id that was executed. */
  offerId: string;
  /** Registry-assigned source instance key. */
  sourceInstanceKey: string;
  /** Execution status. */
  status: MemoryReceiptStatus;
  /** Completion state; only `committed` passes the receipt gate. */
  completion: MemoryMutationCompletion;
  /** ISO timestamp the write committed at. */
  committedAt?: string;
  /** New source revision after the write. */
  revision?: string;
  /** Optional source-specific details. */
  details?: Record<string, unknown>;
}

/**
 * @description Minimal View identity passed to source read/mutate handlers
 * @interface MemorySourceViewContext
 * @category Plugins
 * @memberOf module:harness-memory
 */
export interface MemorySourceViewContext {
  /** View id. */
  id: string;
  /** Scope the View was composed for. */
  scope: MemoryOperationScope;
}

/**
 * @description Request a source receives when a route executes
 * @interface MemorySourceQueryRequest
 * @category Plugins
 * @memberOf module:harness-memory
 */
export interface MemorySourceQueryRequest {
  /** Executing View identity. */
  view: MemorySourceViewContext;
  /** Fully-qualified route selected from the View. */
  route: MemoryViewRoute;
  /** Read grant pinning the snapshot. */
  grant: MemoryReadGrant;
  /** Decoded route input. */
  input: Record<string, unknown>;
  /** Optional cancellation signal. */
  signal?: AbortSignal;
}

/**
 * @description Request a source receives when an action executes
 * @interface MemorySourceMutateRequest
 * @category Plugins
 * @memberOf module:harness-memory
 */
export interface MemorySourceMutateRequest {
  /** Executing View identity. */
  view: MemorySourceViewContext;
  /** Action offer selected from the View. */
  offer: MemoryActionOffer;
  /** Read grant for the source, when projection produced one. */
  grant?: MemoryReadGrant;
  /** Decoded action input. */
  input: Record<string, unknown>;
  /** Optional cancellation signal. */
  signal?: AbortSignal;
}

/**
 * @description Runtime driver a source definition creates per registration
 * @summary `facts` and `project` are required; `query` and `mutate` are
 * optional so a read-only or write-only source is still valid.
 * @interface MemorySourceDriver
 * @category Plugins
 * @memberOf module:harness-memory
 */
export interface MemorySourceDriver {
  /**
   * @description Report the source's current availability and revision
   * @param {MemoryViewRequest} request - the View request being composed.
   * @param {AbortSignal} [signal] - optional cancellation signal.
   * @returns {MemorySourceFacts | Promise<MemorySourceFacts>} the current facts.
   */
  facts(
    request: MemoryViewRequest,
    signal?: AbortSignal
  ): MemorySourceFacts | Promise<MemorySourceFacts>;
  /**
   * @description Project the source into a View at the expected revision
   * @param {MemoryProjectionRequest} request - projection request and budget.
   * @param {AbortSignal} [signal] - optional cancellation signal.
   * @returns {MemoryViewContribution | Promise<MemoryViewContribution>} fragments and a read grant.
   */
  project(
    request: MemoryProjectionRequest,
    signal?: AbortSignal
  ): MemoryViewContribution | Promise<MemoryViewContribution>;
  /**
   * @description Execute a read route against a pinned grant
   * @param {MemorySourceQueryRequest} request - route, grant, and decoded input.
   * @returns {MemoryEvidence | Promise<MemoryEvidence>} the evidence result.
   */
  query?(
    request: MemorySourceQueryRequest
  ): MemoryEvidence | Promise<MemoryEvidence>;
  /**
   * @description Execute a mutation offer
   * @param {MemorySourceMutateRequest} request - offer and decoded input.
   * @returns {MemoryMutationReceipt | Promise<MemoryMutationReceipt>} the mutation receipt.
   */
  mutate?(
    request: MemorySourceMutateRequest
  ): MemoryMutationReceipt | Promise<MemoryMutationReceipt>;
  /**
   * @description Release any resources held by the driver
   * @returns {void | Promise<void>} completion when disposal is asynchronous.
   */
  dispose?(): void | Promise<void>;
}

/**
 * @description Definition registered for one source
 * @interface MemorySourceDefinition
 * @category Plugins
 * @memberOf module:harness-memory
 */
export interface MemorySourceDefinition {
  /** Static manifest describing the source. */
  manifest: MemorySourceManifest;
  /**
   * @description Create the runtime driver for one registration
   * @param {MemorySourceRuntimeContext} context - instance key and configuration.
   * @returns {MemorySourceDriver} the driver serving this registration.
   */
  create(context: MemorySourceRuntimeContext): MemorySourceDriver;
}

/**
 * @description Context handed to a source factory at registration time
 * @interface MemorySourceRuntimeContext
 * @category Plugins
 * @memberOf module:harness-memory
 */
export interface MemorySourceRuntimeContext {
  /** Registry-assigned instance key for the new source. */
  sourceInstanceKey: string;
  /** Provider id the source belongs to. */
  providerId: string;
  /** Provider configuration, if any. */
  configuration?: Readonly<Record<string, unknown>>;
  /**
   * @description Resolve a decaf secret reference to its value
   * @param {string} reference - the secret reference to resolve.
   * @returns {Promise<string>} the resolved secret value.
   */
  resolveSecret?(reference: string): Promise<string>;
}

/**
 * @description One configurable field a provider exposes
 * @summary A secret field is referenced by `secretRefs`; its value is never
 * stored, logged, or projected, and `describe()` strips it from output.
 * @interface MemoryProviderField
 * @category Plugins
 * @memberOf module:harness-memory
 */
export interface MemoryProviderField {
  /** Field key used in configuration and secret references. */
  key: string;
  /** Human-readable label. */
  label: string;
  /** Input control the UI should render. */
  input: "text" | "number" | "boolean" | "url" | "secret" | "select";
  /** Whether the field must be supplied. */
  required: boolean;
  /** Whether the field holds a secret reference. */
  secret?: boolean;
  /** Allowed values for a `select` field. */
  options?: Array<{ value: string; label: string }>;
}

/**
 * @description Public description of a provider and its configuration surface
 * @interface MemoryProviderDescriptor
 * @category Plugins
 * @memberOf module:harness-memory
 */
export interface MemoryProviderDescriptor {
  /** Provider id (kebab-case). */
  id: string;
  /** Human-readable provider label. */
  label: string;
  /** Whether the provider is local or remote. */
  kind: "local" | "remote";
  /** How the provider binds to a workspace. */
  workspaceBinding: "automatic" | "manual";
  /** One-line summary. */
  summary: string;
  /** Capabilities the provider advertises. */
  capabilities: string[];
  /** Configurable fields, including secrets. */
  fields: MemoryProviderField[];
}

/**
 * @description Complete provider definition registered with the registry
 * @interface MemoryProviderDefinition
 * @category Plugins
 * @memberOf module:harness-memory
 */
export interface MemoryProviderDefinition {
  /** Provider descriptor and configuration surface. */
  descriptor: MemoryProviderDescriptor;
  /** Sources the provider contributes. */
  sources: MemorySourceDefinition[];
}

/**
 * @description Options accepted when registering a provider
 * @interface MemoryProviderRegistrationOptions
 * @category Plugins
 * @memberOf module:harness-memory
 */
export interface MemoryProviderRegistrationOptions {
  /** Provider configuration values. */
  configuration?: Readonly<Record<string, unknown>>;
  /** Secret *references* keyed by field key; values are never inlined here. */
  secretRefs?: Readonly<Record<string, string>>;
  /**
   * @description Resolve a decaf secret reference to its value
   * @param {string} reference - the secret reference to resolve.
   * @returns {Promise<string>} the resolved secret value.
   */
  resolveSecret?(reference: string): Promise<string>;
}

/**
 * @description Sanitized provider description returned by the registry
 * @summary Secret fields are removed and only `hasSecrets` reveals their
 * presence, so describing a provider cannot leak secret metadata.
 * @interface MemoryProviderDescription
 * @category Plugins
 * @memberOf module:harness-memory
 */
export interface MemoryProviderDescription {
  /** Provider id. */
  id: string;
  /** Human-readable provider label. */
  label: string;
  /** Whether the provider is local or remote. */
  kind: "local" | "remote";
  /** One-line summary. */
  summary: string;
  /** Capabilities the provider advertises. */
  capabilities: string[];
  /** Non-secret configurable fields. */
  fields: MemoryProviderField[];
  /** Whether the provider declares any secret field. */
  hasSecrets: boolean;
  /** Registry-assigned instance keys for the provider's sources. */
  sourceInstanceKeys: string[];
}

/**
 * @description Strategy instruction selecting and bounding one source
 * @interface MemoryViewSourceSpec
 * @category Plugins
 * @memberOf module:harness-memory
 */
export interface MemoryViewSourceSpec {
  /** Registry-assigned source instance key. */
  sourceInstanceKey: string;
  /** When `true`, a projection failure fails composition instead of degrading. */
  required?: boolean;
  /** Projection mode and character budget. */
  projection?: {
    mode: "eager" | "routed";
    maxCharacters: number;
  };
  /** Route ids to offer, if any. */
  routeIds?: string[];
  /** Action ids to offer, if any. */
  actionIds?: string[];
}

/**
 * @description Trusted and routing guidance a strategy attaches to a View
 * @summary `system` is the only trusted memory-authored prompt text; every
 * other memory value reaches the prompt quoted.
 * @interface MemoryViewGuidance
 * @category Plugins
 * @memberOf module:harness-memory
 */
export interface MemoryViewGuidance {
  /** Strategy system guidance injected into the prompt. */
  system?: string;
  /** Routing guidance injected into the prompt. */
  routing?: string;
  /** Reminder text keyed by read, write, or both. */
  reminders?: { read?: string; write?: string; both?: string };
}

/**
 * @description Non-fatal problem found while composing a View
 * @interface MemoryCompositionDiagnostic
 * @category Plugins
 * @memberOf module:harness-memory
 */
export interface MemoryCompositionDiagnostic {
  /** Stable diagnostic code. */
  code: string;
  /** Human-readable message. */
  message: string;
  /** Source instance the diagnostic concerns, when applicable. */
  contributionInstanceKey?: string;
}

/**
 * @description Deterministic plan a strategy produces for a View
 * @interface MemoryViewSpec
 * @category Plugins
 * @memberOf module:harness-memory
 */
export interface MemoryViewSpec {
  /** Strategy that produced the spec. */
  strategyTypeId: string;
  /** Sources the strategy selected. */
  sources: MemoryViewSourceSpec[];
  /** Explanation of the composition. */
  explanation: string;
  /** Optional strategy guidance. */
  guidance?: MemoryViewGuidance;
  /** Diagnostics the strategy wants surfaced. */
  diagnostics?: MemoryCompositionDiagnostic[];
}

/**
 * @description Static manifest a strategy publishes at registration
 * @interface MemoryStrategyManifest
 * @category Plugins
 * @memberOf module:harness-memory
 */
export interface MemoryStrategyManifest {
  /** Protocol version; always {@link COMPOSABLE_MEMORY_API_VERSION}. */
  apiVersion: typeof COMPOSABLE_MEMORY_API_VERSION;
  /** Discriminator identifying a strategy manifest. */
  kind: "strategy";
  /** Strategy type id (kebab-case), unique within the registry. */
  typeId: string;
  /** npm package that ships the strategy. */
  packageName: string;
  /** Strategies must compose deterministically. */
  deterministic: true;
  /** Source roles the strategy understands. */
  supportedSourceRoles: MemorySourceRole[];
  /** Maximum sources the strategy may select. */
  maxSources: number;
  /** Maximum routes the strategy may offer. */
  maxRoutes: number;
  /** Maximum actions the strategy may offer. */
  maxActions: number;
}

/**
 * @description Definition registered for one composition strategy
 * @interface MemoryStrategyDefinition
 * @category Plugins
 * @memberOf module:harness-memory
 */
export interface MemoryStrategyDefinition {
  /** Static manifest describing the strategy. */
  manifest: MemoryStrategyManifest;
  /**
   * @description Compose a deterministic View spec from available sources
   * @param {MemoryViewRequest} request - scope, scenario, and budget.
   * @param {MemoryAvailableSource[]} sources - sources available this turn.
   * @returns {MemoryViewSpec} the composition plan.
   */
  compose(
    request: MemoryViewRequest,
    sources: readonly MemoryAvailableSource[]
  ): MemoryViewSpec;
}

/**
 * @description Route offered by a composed View
 * @summary `id` is fully qualified and exact; only that id may be executed.
 * `readGrantId` binds the route to a host-side grant.
 * @interface MemoryViewRoute
 * @category Plugins
 * @memberOf module:harness-memory
 */
export interface MemoryViewRoute {
  /** Fully-qualified exact route id. */
  id: string;
  /** Registry-assigned source instance key. */
  sourceInstanceKey: string;
  /** Source-local route id. */
  sourceRouteId: string;
  /** Model-facing description. */
  description: string;
  /** Capability the route implements. */
  capability: MemoryCapability;
  /** JSON Schema describing the accepted input. */
  inputSchema: Record<string, unknown>;
  /** Read grant this route must execute against. */
  readGrantId: string;
  /** Maximum calls permitted for this route in this View. */
  maxCalls: number;
  /** Optional cap on returned items. */
  maxResults?: number;
  /** Optional cap on returned characters. */
  maxCharacters?: number;
}

/**
 * @description Action offer exposed by a composed View
 * @summary An offer is not authorization; it enables an exact-id action whose
 * write is reported only through a committed receipt.
 * @interface MemoryActionOffer
 * @category Plugins
 * @memberOf module:harness-memory
 */
export interface MemoryActionOffer {
  /** Fully-qualified exact offer id. */
  id: string;
  /** Registry-assigned source instance key. */
  sourceInstanceKey: string;
  /** Source-local action id. */
  sourceActionId: string;
  /** Model-facing description. */
  description: string;
  /** Capability the action implements. */
  capability: MemoryCapability;
  /** JSON Schema describing the accepted input. */
  inputSchema: Record<string, unknown>;
  /** External authority required before execution, if any. */
  authority?: string;
}

/**
 * @description Aggregate consistency of a composed View
 * @interface MemoryViewConsistency
 * @category Plugins
 * @memberOf module:harness-memory
 */
export interface MemoryViewConsistency {
  /** `mixed` when sources disagree, otherwise the shared consistency mode. */
  mode: "mixed" | MemoryConsistency;
  /** Revision per source instance key. */
  sourceRevisions: Record<string, string>;
}

/**
 * @description Immutable View produced by composition
 * @summary A View is the only authority for exact route ids, action offers and
 * read grants for a turn. Read grants stay host-side and are never rendered.
 * @interface ComposableMemoryView
 * @category Plugins
 * @memberOf module:harness-memory
 */
export interface ComposableMemoryView {
  /** View id. */
  id: string;
  /** Digest of the composition inputs, for change detection. */
  digest: string;
  /** Runtime generation tag. */
  runtimeGeneration: string;
  /** Strategy that produced the View. */
  strategyTypeId: string;
  /** ISO timestamp of composition. */
  createdAt: string;
  /** Scope the View was composed for. */
  scope: MemoryOperationScope;
  /** Projected memory fragments. */
  projection: MemoryViewFragment[];
  /** Routes the View offers. */
  routes: MemoryViewRoute[];
  /** Host-side read grants. */
  readGrants: MemoryReadGrant[];
  /** Action offers the View exposes. */
  actionOffers: MemoryActionOffer[];
  /** Aggregate consistency. */
  consistency: MemoryViewConsistency;
  /** Explanation of the composition. */
  explanation: string;
  /** Optional strategy guidance. */
  guidance?: MemoryViewGuidance;
  /** Non-fatal composition diagnostics. */
  diagnostics?: MemoryCompositionDiagnostic[];
  /** Budgets the View was composed under. */
  budget: MemoryViewBudget;
}

/**
 * @description Detached, serializable snapshot of one memory entry
 * @summary Mirrors {@link MemoryEntry} without decorators so services and
 * providers can pass records across boundaries safely.
 * @interface MemoryRecord
 * @category Plugins
 * @memberOf module:harness-memory
 */
export interface MemoryRecord {
  /** Entry id. */
  id: string;
  /** Layer the entry lives in. */
  layer: MemoryLayer;
  /** Target memory file. */
  target: MemoryTarget;
  /** Entry kind. */
  kind: MemoryEntryKind;
  /** Empty for facts; kebab-case name for skills. */
  name: string;
  /** Entry text. */
  content: string;
  /** Ranking weight. */
  importance: MemoryImportance;
  /** Branch scopes the entry applies to. */
  branches: string[];
  /** Optimistic revision counter. */
  revision: number;
  /** Epoch-millisecond creation time. */
  createdAt: number;
  /** Epoch-millisecond last-update time. */
  updatedAt: number;
}

/**
 * @description Complete projection of all three layers for one session
 * @interface MemorySnapshot
 * @category Plugins
 * @memberOf module:harness-memory
 */
export interface MemorySnapshot {
  /** Session the snapshot was built for. */
  sessionId: string;
  /** Digest revision of the snapshot contents. */
  revision: string;
  /** ISO timestamp the snapshot was generated at. */
  generatedAt: string;
  /** Working-layer views, split by target. */
  working: {
    /** Entries targeting `USER.md`. */
    user: MemoryRecord[];
    /** Entries targeting `MEMORY.md`. */
    memory: MemoryRecord[];
    /** Joined `USER.md` text. */
    userText: string;
    /** Joined `MEMORY.md` text. */
    memoryText: string;
  };
  /** Project-layer view. */
  project: { entries: MemoryRecord[]; text: string };
  /** Cross-session-layer view. */
  crossSession: { entries: MemoryRecord[]; text: string };
}

/**
 * @description Normalized input for a memory write
 * @interface MemoryWriteInput
 * @category Plugins
 * @memberOf module:harness-memory
 */
export interface MemoryWriteInput {
  /** Write operation to perform. */
  action: "add" | "replace" | "remove";
  /** Target layer; defaults to `working` where the service allows it. */
  layer?: MemoryLayer;
  /** Target memory file; defaults to `memory`. */
  target?: MemoryTarget;
  /** New content for `add`/`replace`. */
  content?: string;
  /** Existing content to match for `replace`/`remove`. */
  oldText?: string;
  /** New importance for `add`/`replace`. */
  importance?: MemoryImportance;
  /** Branch scopes for `add`/`replace`. */
  branches?: string[];
}

/**
 * @description Normalized input for a memory recall
 * @interface MemoryRecallInput
 * @category Plugins
 * @memberOf module:harness-memory
 */
export interface MemoryRecallInput {
  /** Literal, case-insensitive query; empty browses. */
  query?: string;
  /** Layers to search; defaults to all three. */
  layers?: MemoryLayer[];
  /** Restrict to one target file. */
  target?: MemoryTarget;
  /** Maximum records to return; defaults to all matches. */
  limit?: number;
}

/**
 * @description Minimal event-bus contract consumed by the memory bundle
 * @summary `register` returns a disposer pushed through `ctx.effect`; the
 * memory bundle uses `waterfall` for `agent/pre-step`.
 * @interface MemoryEventBus
 * @category Plugins
 * @memberOf module:harness-memory
 */
export interface MemoryEventBus {
  /**
   * @template C Payload type flowing through the event.
   * @description Register a handler for an event
   * @param {string} event - event name.
   * @param {MemoryDispatchMode} mode - dispatch strategy.
   * @param {function(C, function(C): (C | Promise<C>)): unknown} handler - handler invoked with the payload and `next`.
   * @param {...any} args - contextual arguments forwarded by the host.
   * @returns {function(): void} a disposer that removes the handler.
   */
  register<C>(
    event: string,
    mode: MemoryDispatchMode,
    handler: (
      payload: C,
      next: (value?: C) => C | Promise<C>
    ) => unknown,
    ...args: any[]
  ): () => void;
  /**
   * @template C Payload type flowing through the event.
   * @description Dispatch an event to its handlers
   * @param {string} event - event name.
   * @param {C} payload - payload to dispatch.
   * @param {...any} args - contextual arguments forwarded by the host.
   * @returns {Promise<C>} the resolved payload.
   */
  dispatch<C>(event: string, payload: C, ...args: any[]): Promise<C>;
}

/**
 * @description Ordered prompt section consumed by the memory bundle
 * @interface MemoryPromptSection
 * @category Plugins
 * @memberOf module:harness-memory
 */
export interface MemoryPromptSection {
  /** Unique section name. */
  name: string;
  /** Description of what this section contributes to the prompt. */
  description?: string;
  /** Finite sort key; lower renders earlier. */
  order: number;
  /** Static text or a provider evaluated at assembly time. */
  text: string | ((context: MemoryPromptAssemblyContext) => string);
  /** When `false`, `{{variable}}` placeholders stay untouched. */
  interpolate?: boolean;
  /** When `true`, the section is treated as complete on its own. */
  complete?: boolean;
}

/**
 * @description Context available to a dynamic prompt-section provider
 * @interface MemoryPromptAssemblyContext
 * @category Plugins
 * @memberOf module:harness-memory
 */
export interface MemoryPromptAssemblyContext {
  /** Session the prompt is assembled for. */
  sessionId?: string;
  /** Agent the prompt is assembled for. */
  agentId?: string;
  /** Additional host-provided context keys. */
  [key: string]: unknown;
}

/**
 * @description Minimal prompt-service contract consumed by the memory bundle
 * @interface MemoryPromptService
 * @category Plugins
 * @memberOf module:harness-memory
 */
export interface MemoryPromptService {
  /**
   * @description Register an ordered prompt section
   * @param {MemoryPromptSection} definition - section definition.
   * @param {...any} args - contextual arguments forwarded by the host.
   * @returns {function(): void} a disposer that removes the section.
   */
  section(definition: MemoryPromptSection, ...args: any[]): () => void;
}

/**
 * @description Model-facing tool definition published for registration
 * @interface MemoryToolDefinition
 * @category Plugins
 * @memberOf module:harness-memory
 */
export interface MemoryToolDefinition {
  /** Unique tool name. */
  name: string;
  /** Model-facing description. */
  description: string;
  /** JSON Schema for accepted arguments. */
  parameters: Record<string, unknown>;
  /** Whether the harness tool guard must approve a call first. */
  requiresApproval?: boolean;
}

/**
 * @description Execution context handed to a memory tool
 * @interface MemoryToolExecutionContext
 * @category Plugins
 * @memberOf module:harness-memory
 */
export interface MemoryToolExecutionContext {
  /** Durable session the call belongs to. */
  sessionId: string;
  /** Workspace root. */
  workspaceRoot: string;
  /** Current working directory. */
  workingDirectory: string;
  /** Optional cancellation signal. */
  signal?: AbortSignal;
}

/**
 * @description Structural contract the memory tools implement
 * @summary Mirrors the harness `Tool` contract without depending on the harness
 * module graph; the registry validates the same members at runtime.
 * @interface MemoryTool
 * @category Plugins
 * @memberOf module:harness-memory
 */
export interface MemoryTool {
  /** Unique tool name. */
  readonly name: string;
  /** Model-facing description. */
  readonly description: string;
  /** JSON Schema for accepted arguments. */
  readonly parameters: Record<string, unknown>;
  /** Whether the harness tool guard must approve a call first. */
  readonly requiresApproval: boolean;
  /**
   * @description Describe this tool for registration
   * @returns {MemoryToolDefinition} the tool definition.
   */
  definition(): MemoryToolDefinition;
  /**
   * @description Execute the tool
   * @param {Record<string, any>} args - decoded tool arguments.
   * @param {MemoryToolExecutionContext} context - execution context.
   * @param {...any} args2 - additional contextual arguments forwarded by the host.
   * @returns {Promise<Object>} the model-facing result carrying `content`, an optional `isError`/`error`, and optional `meta`.
   */
  execute(
    args: Record<string, any>,
    context: MemoryToolExecutionContext,
    ...args2: any[]
  ): Promise<{
    content: string;
    isError?: boolean;
    error?: { name: string; code?: string; message: string };
    meta?: Record<string, any>;
  }>;
}

/**
 * @description Minimal tool-registry contract consumed by the memory bundle
 * @interface MemoryToolRegistry
 * @category Plugins
 * @memberOf module:harness-memory
 */
export interface MemoryToolRegistry {
  /**
   * @description Register a memory tool
   * @param {MemoryTool} tool - the tool to register.
   * @param {...any} args - contextual arguments forwarded by the host.
   * @returns {function(): void} a disposer that unregisters the tool.
   */
  register(tool: MemoryTool, ...args: any[]): () => void;
}

/**
 * @description Structural contract the memory skill provider implements
 * @interface MemorySkillProviderContract
 * @category Plugins
 * @memberOf module:harness-memory
 */
export interface MemorySkillProviderContract {
  /** Provider name. */
  readonly name: string;
  /** Catalog layers the provider serves. */
  readonly layers?: readonly string[];
  /**
   * @description List discoverable skills
   * @returns {Promise<Array<{ name: string, description: string, source: string, path?: string, rank?: number }>>} the skill catalog.
   */
  discover(): Promise<
    Array<{
      name: string;
      description: string;
      source: string;
      path?: string;
      rank?: number;
    }>
  >;
  /**
   * @description Load one skill by name
   * @param {string} name - skill name.
   * @returns {Promise<{ name: string, description: string, content: string, source: string, path?: string } | undefined>} the skill, or `undefined` when absent.
   */
  load(name: string): Promise<
    | {
        name: string;
        description: string;
        content: string;
        source: string;
        path?: string;
      }
    | undefined
  >;
  /**
   * @description Persist a skill body
   * @param {string} name - skill name.
   * @param {string} content - skill body.
   * @param {string} layer - catalog layer.
   * @returns {Promise<void>} completion.
   */
  save?(name: string, content: string, layer: string): Promise<void>;
}

/**
 * @description Minimal skill-registry contract consumed by the memory bundle
 * @interface MemorySkillRegistry
 * @category Plugins
 * @memberOf module:harness-memory
 */
export interface MemorySkillRegistry {
  /**
   * @description Register a skill provider
   * @param {MemorySkillProviderContract} provider - provider to register.
   * @param {...any} args - contextual arguments forwarded by the host.
   * @returns {function(): void} a disposer that unregisters the provider.
   */
  registerProvider(provider: MemorySkillProviderContract, ...args: any[]): () => void;
}

/**
 * @description Constructor shape accepted by `registerModel`
 * @interface MemoryModelConstructor
 * @category Plugins
 * @memberOf module:harness-memory
 */
export interface MemoryModelConstructor {
  /** Model constructor. */
  new (...args: any[]): any;
}

/**
 * @description Harness `BundleContext` seam the memory bundle consumes
 * @summary Every registration returns a disposer; the bundle pushes each one
 * through `effect` so unloading the plugin reverses all of them.
 * @interface MemoryBundleContext
 * @category Plugins
 * @memberOf module:harness-memory
 */
export interface MemoryBundleContext {
  /** Core decaf context the bundle runs in. */
  readonly context: Context<any>;
  /** Event bus used for `agent/pre-step`. */
  readonly bus: MemoryEventBus;
  /** Prompt service used for guidance sections. */
  readonly prompts: MemoryPromptService;
  /** Tool registry used for the two memory tools. */
  readonly tools: MemoryToolRegistry;
  /** Skill registry used for the memory skill provider. */
  readonly skills: MemorySkillRegistry;
  /** Identity of the plugin package being loaded. */
  readonly plugin: { name: string; version: string; directory: string };
  /**
   * @description Register a persisted model with the harness
   * @param {MemoryModelConstructor} model - model constructor.
   * @returns {function(): void} a disposer.
   */
  registerModel(model: MemoryModelConstructor, options?: { always?: boolean }): () => void;
  /**
   * @description Attach a disposer to the bundle lifecycle
   * @param {function(): void} disposer - cleanup callback.
   * @returns {void}
   */
  effect(disposer: () => void): void;
  /**
   * @description Mount a plugin Nest controller before the module is built
   * @param {any} controller - controller class.
   * @returns {function(): void} a disposer.
   */
  registerController?(controller: any, options?: { always?: boolean }): () => void;
}

/**
 * @description Harness plugin bundle contract implemented by `memoryBundle`
 * @interface MemoryHarnessBundle
 * @category Plugins
 * @memberOf module:harness-memory
 */
export interface MemoryHarnessBundle {
  /** Bundle name. */
  readonly name: string;
  /** Registers what stays while the plugin is off: the settings model and routes. */
  registerAlways?(ctx: MemoryBundleContext): void;
  /**
   * @description Wire the plugin into a bundle context
   * @param {MemoryBundleContext} ctx - harness seams available to the plugin.
   * @returns {void | Promise<void>} completion.
   */
  register(ctx: MemoryBundleContext): void | Promise<void>;
}

/**
 * @description Prompt assembly payload processed by `agent/pre-step`
 * @interface MemoryPromptAssembly
 * @category Plugins
 * @memberOf module:harness-memory
 */
export interface MemoryPromptAssembly {
  /** Ordered prompt sections. */
  sections: Array<{ name: string; text: string; interpolate?: boolean }>;
  /** Additional context blocks. */
  contexts: Array<{ name: string; text: string; interpolate?: boolean }>;
  /** Interpolation variables. */
  variables: Record<string, string | undefined>;
  /** Tool schemas exposed to the model. */
  tools: Array<Record<string, unknown>>;
  /** Fully rendered system prompt. */
  system: string;
}

/**
 * @description Payload the memory bundle receives on `agent/pre-step`
 * @interface MemoryStepPrePayload
 * @category Plugins
 * @memberOf module:harness-memory
 */
export interface MemoryStepPrePayload {
  /** Assembly being built for the step. */
  assembly: MemoryPromptAssembly;
  /** Provider request being prepared. */
  request: Record<string, any>;
  /** Session the step belongs to. */
  sessionId: string;
  /** Agent running the step. */
  agentId: string;
  /** Turn the step belongs to. */
  turnId: string;
  /** Step ordinal within the turn. */
  step: number;
  /** Model descriptor. */
  model: Record<string, any>;
  /** False when the agent of the conversation asked for no memory. */
  useMemory?: boolean;
}
