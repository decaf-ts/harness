/**
 * @description Core dcp-1 control service: surface registry, policy enforcement, approvals, revisions, subscriptions and auditing.
 * @summary Composes explicit and inferred surface layers per surface id
 * (explicit entries win collisions), enforces policy/approvals/revisions on
 * describe/query/execute/batch/subscriptions, forwards caller request headers
 * to in-process controller handlers, and records audit and event streams.
 */
import "reflect-metadata";
import { Service, service } from "@decaf-ts/core";
import {
  DCP_VERSION,
  MemoryIdempotencyStore,
  createControlRegistry,
  createControlServerDescriptor,
  assertValidArgs,
  assertValidEnvelope,
  assertSurfaceAvailable,
  executeIdempotent,
  projectResultWithMeta,
  requiresHumanApproval,
  controlError,
  toControlError,
  type ControlAvailabilityContext,
  type ControlChannel,
  type ControlDescribeResult,
  type ControlExecutionContext,
  type ControlJsonSchema,
  type ControlManifest,
  type ControlPolicy,
  type ControlPolicyDecision,
  type ControlPolicyOpTarget,
  type ControlPolicyRequest,
  type ControlQueryDescriptor,
  type ControlEventDescriptor,
  type ControlOpDescriptor,
  type ControlRegistry,
  type ControlSurfaceDescriptor,
  type ControlSurfaceHandlers,
  type ControlEventCursorEvent,
  type ControlJobsEnvelope,
  type ControlExecuteEnvelope,
  type ControlQueryEnvelope,
  type ControlHandler,
} from "@decaf-ts/integrations/control";
import {
  CONTROL_DEFAULT_SERVER_NAME,
  CONTROL_DEFAULT_SERVER_VERSION,
  CONTROL_POLICY_CHANNEL,
  type ControlVoiceResolution,
  type StoryboardAdapter,
  type StoryboardState,
} from "../../shared/index.js";
import { ControlAuditService } from "./ControlAuditService.js";
import {
  ControlPolicyStore,
} from "./ControlPolicyService.js";
import { ControlSettingsCatalog } from "./ControlSettings.js";
import { InMemoryStoryboardAdapter } from "../providers/storyboardAdapter.js";
import type {
  ControlAuditEntry,
  ControlServiceHost,
  ControlUiHandler,
} from "../contracts.js";

import { ControlApprovalGuard } from "./ControlApproval.js";
import { ControlEventFlow } from "./ControlEventFlow.js";
import {
  batchControl,
  describeControl,
  voiceResolveControl,
} from "./ControlFlows.js";
import {
  controlNeedsApproval,
  isControlOpAllowed,
} from "./ControlPolicyChecks.js";
import { ControlRevisions } from "./ControlRevisions.js";
import { ControlSurfaceLayers } from "./ControlSurfaceLayers.js";
import {
  isRecord,
  normalizeChannel,
  normalizeDeployment,
  parseBooleanFlag,
  protectedUiSettingKey,
  type RevisionInfo,
} from "./controlSupport.js";

export { httpStatusForControlCode } from "./controlSupport.js";

/**
 * @description Caller-supplied context for one control operation
 * @summary Carries principal and scope identity, the protocol channel, target
 * and optional correlation/approval/timeout fields, plus forwarded caller HTTP
 * headers (`requestHeaders`) for in-process controller-route parity.
 * `autoVersion` fills the dcp-1 envelope version for internal tool and command
 * callers.
 * @interface ControlExecutionContextInput
 * @category Control
 * @memberOf module:harness-control
 */
export interface ControlExecutionContextInput {
  principal?: string;
  tenant?: string;
  workspace?: string;
  session?: string;
  channel?: ControlChannel;
  target?: string;
  signal?: AbortSignal;
  approvalId?: string;
  approvalSatisfied?: boolean;
  autoVersion?: boolean;
  requestId?: string;
  /**
   * @description Forwarded caller HTTP headers for in-process host controller parity
   * @summary Carried to control handlers so controller-backed operations see the
   * same authorization and approval headers the caller presented. Never serialized,
   * audited or returned.
   */
  requestHeaders?: Readonly<Record<string, string | string[]>>;
}

/**
 * @description Control plane service for the harness (`harness-control`)
 * @summary Owns the registered control surfaces and their policy-filtered
 * `describe`/`execute`/`query`/`batch` routes, bounded event subscriptions and
 * waits, revision tracking for CAS expectations, human-approval checks against
 * the host approval broker, idempotency replay, settings catalog access,
 * storyboard adapter wiring, voice phrase resolution and audit publication.
 * Every operation evaluates the active policy on its channel and records the
 * decision or call before returning or throwing. Policy changes clear existing
 * subscriptions and notify listeners so command projections can reconcile.
 * Explicit and inferred layers share one surface id: explicit entries win name
 * collisions while inferred layers fill the remaining gaps, and removing a
 * layer restores the surviving composition.
 * @class ControlService
 * @extends Service
 * @category Control
 * @memberOf module:harness-control
 * @example
 * ```typescript
 * const control = Service.get<ControlService>("harness-control");
 * const described = await control.describe({ detail: "compact" }, { principal: "local" });
 * const executed = await control.execute(
 *   { v: "dcp-1", kind: "execute", surface: "system", op: "system.health" },
 *   { principal: "local", autoVersion: true }
 * );
 * ```
 */
@service("harness-control")
export class ControlService extends Service {
  /**
   * @description Catalog of host settings exposed by the `settings` surface
   * @type {ControlSettingsCatalog}
   */
  readonly settings = new ControlSettingsCatalog();
  private readonly registry: ControlRegistry;
  private readonly surfaces: ControlSurfaceLayers;
  private readonly events: ControlEventFlow;
  private readonly approvals = new ControlApprovalGuard();
  private readonly idempotency = new MemoryIdempotencyStore();
  private readonly uiHandlers = new Map<string, ControlUiHandler>();
  private readonly revisions: ControlRevisions;
  private readonly policyListeners = new Set<() => void>();
  private storyboardAdapter: StoryboardAdapter = new InMemoryStoryboardAdapter();
  private readonly auditSvc: ControlAuditService;
  private readonly policyStore: ControlPolicyStore;
  private policyDisposer?: () => void;
  private host?: ControlServiceHost;
  private environment: Record<string, string | undefined> = process.env;
  private availabilityOverride?:
    | ControlAvailabilityContext
    | (() => ControlAvailabilityContext);
  private active = false;

  constructor() {
    super();
    this.auditSvc = Service.get<ControlAuditService>("harness-control-audit");
    this.policyStore = new ControlPolicyStore(this.auditSvc);
    this.registry = createControlRegistry({
      server: createControlServerDescriptor({
        name: CONTROL_DEFAULT_SERVER_NAME,
        plugin: "control",
        version: CONTROL_DEFAULT_SERVER_VERSION,
        deployment: "local",
      }),
    });
    this.surfaces = new ControlSurfaceLayers(this.registry);
    this.events = new ControlEventFlow({
      registry: this.registry,
      surfaceOf: (surfaceId) => this.surfaceOf(surfaceId),
      policyRequest: (surface, name, kind, descriptor, args, context, channel) =>
        this.policyRequest(surface, name, kind, descriptor, args, context, channel),
      evaluate: (request) => this.policyStore.evaluate(request, { kind: "decision" }),
      policyRev: () => this.policyStore.policyRev,
      denyError: (decision, request) => this.denyError(decision, request),
      audit: (record) => this.auditSvc.record(record),
      emitBus: (channel, payload) => this.emitBus(channel, payload),
    });
    this.revisions = new ControlRevisions({
      settings: () => this.settings,
      storyboard: () => this.storyboardAdapter,
    });
  }

  /**
   * Configures the service with the host's audit, policy and bus wiring.
   * @summary Wires the audit service and policy store (which loads the active
   * policy document from its layered sources), stores the optional availability
   * override from the host, subscribes to policy changes, and marks the
   * service active.
   * @param {ControlServiceHost} host - host environment and configuration.
   * @return {void}
   * @function configure
   */
  configure(host: ControlServiceHost): void {
    this.host = host;
    this.environment = host.environment ?? process.env;
    this.availabilityOverride = host.availability;
    this.auditSvc.configure({
      harnessHome: host.harnessHome,
      bus: host.bus as { dispatch(event: string, payload: unknown): Promise<unknown> } | undefined,
    });
    this.policyStore.configure({
      harnessHome: host.harnessHome,
      environment: host.environment ?? process.env,
      config: host.config,
    });
    if (!this.policyDisposer) {
      this.policyDisposer = this.policyStore.onChange(() => {
        this.notifyPolicyChange();
      });
    }
    this.active = true;
  }

  /**
   * Resolves the deployment availability context used for surface checks.
   * @summary Resolves `deployment` from the host `availability` override (a
   * value or thunk), then `HARNESS__CONTROL__DEPLOYMENT`, then
   * `HARNESS__DEPLOYMENT`, defaulting to `local`. Resolves `desktopSession`
   * from a boolean override when present, otherwise from
   * `HARNESS__CONTROL__DESKTOP_SESSION`, and finally `true` when
   * `DECAF_HARNESS_DESKTOP` is `"1"` or `HARNESS__HOST__MODE` is `desktop`.
   * `execute`, `query` and `batch` pass the result to
   * `assertSurfaceAvailable`.
   * @return {ControlAvailabilityContext} the resolved deployment and desktop-session context.
   * @function availabilityContext
   */
  availabilityContext(): ControlAvailabilityContext {
    const override =
      typeof this.availabilityOverride === "function"
        ? this.availabilityOverride()
        : this.availabilityOverride;
    const env = this.environment ?? {};
    const deployment =
      normalizeDeployment(override?.deployment) ??
      normalizeDeployment(env.HARNESS__CONTROL__DEPLOYMENT) ??
      normalizeDeployment(env.HARNESS__DEPLOYMENT) ??
      "local";
    const explicitSession = parseBooleanFlag(
      env.HARNESS__CONTROL__DESKTOP_SESSION
    );
    const desktopSession =
      typeof override?.desktopSession === "boolean"
        ? override.desktopSession
        : (explicitSession ??
          (env.DECAF_HARNESS_DESKTOP === "1" ||
            normalizeDeployment(env.HARNESS__HOST__MODE) === "desktop"));
    return { deployment, desktopSession };
  }

  /**
   * Marks the service inactive and drops active event subscriptions.
   * @return {void}
   * @function deactivate
   */
  deactivate(): void {
    this.active = false;
    this.events.clear();
  }

  /**
   * Whether the service has been configured and is active.
   * @return {boolean} true once {@link configure} has run and until {@link deactivate}.
   * @function isActive
   */
  get isActive(): boolean {
    return this.active;
  }

  /**
   * The audit service that stores control decisions, calls and policy changes.
   * @return {ControlAuditService} the configured audit service.
   * @function audit
   */
  get audit(): ControlAuditService {
    return this.auditSvc;
  }

  /**
   * The currently active control policy document.
   * @return {ControlPolicy} the active policy.
   * @function policy
   */
  get policy(): ControlPolicy {
    return this.policyStore.policy;
  }

  /**
   * The revision identifier of the active control policy.
   * @return {string} the policy revision (for example `pv_1`).
   * @function policyRev
   */
  get policyRev(): string {
    return this.policyStore.policyRev;
  }

  /**
   * Returns the protocol limits enforced by the control registry.
   * @return {Object} the active dcp-1 limits.
   * @function getLimits
   */
  getLimits() {
    return this.registry.getLimits();
  }

  /**
   * Records the current revision and value of a setting after a successful write.
   * @param {string} key - the qualified setting key.
   * @param {number} rev - the new revision number.
   * @param {unknown} [value] - the stored value for CAS diagnostics.
   * @return {void}
   * @function recordSettingRevision
   */
  recordSettingRevision(key: string, rev: number, value?: unknown): void {
    this.revisions.recordSettingRevision(key, rev, value);
  }

  /**
   * Checks whether an operation, query or event is allowed for a channel.
   * @summary Evaluates the current policy without executing the target and
   * returns false for unknown surfaces or registered entries.
   * @param {string} surfaceId - the surface id.
   * @param {string} name - the op, query or event name.
   * @param {"op" | "query" | "event"} kind - the entry kind.
   * @param {Record<string, unknown>} [args] - optional arguments used by policy rules.
   * @param {ControlChannel} [channel="tool"] - the protocol channel to evaluate.
   * @return {boolean} true when the active policy allows the entry.
   * @function isOpAllowed
   */
  isOpAllowed(
    surfaceId: string,
    name: string,
    kind: "op" | "query" | "event",
    args?: Record<string, unknown>,
    channel: ControlChannel = "tool"
  ): boolean {
    return isControlOpAllowed(
      {
        registry: this.registry,
        surfaceOf: (id) => this.surfaceOf(id),
        policyRequest: (surface, entry, entryKind, descriptor, entryArgs, ctx, ch) =>
          this.policyRequest(surface, entry, entryKind, descriptor, entryArgs, ctx, ch),
        allows: (request) => this.policyStore.evaluatorRef.allows(request),
      },
      surfaceId,
      name,
      kind,
      args,
      channel
    );
  }

  /**
   * Reports whether a policy-allowed op or query requires human approval.
   * @summary Returns false when the surface or entry is unknown or the policy
   * denies it; otherwise defers to the descriptor's `requiresApproval` marker.
   * @param {string} surfaceId - the surface id.
   * @param {string} name - the op or query name.
   * @param {"op" | "query"} kind - the entry kind.
   * @return {boolean} true when a human approval must be satisfied on the host surface.
   * @function needsApproval
   */
  needsApproval(
    surfaceId: string,
    name: string,
    kind: "op" | "query"
  ): boolean {
    return controlNeedsApproval(
      {
        registry: this.registry,
        surfaceOf: (id) => this.surfaceOf(id),
        policyRequest: (surface, entry, entryKind, descriptor, entryArgs, ctx, ch) =>
          this.policyRequest(surface, entry, entryKind, descriptor, entryArgs, ctx, ch),
        allows: (request) => this.policyStore.evaluatorRef.allows(request),
      },
      surfaceId,
      name,
      kind
    );
  }

  /**
   * Returns the current control manifest revision.
   * @return {string} the manifest revision string.
   * @function getManifestRev
   */
  getManifestRev(): string {
    return this.registry.currentManifestRev();
  }

  /**
   * Builds the complete control manifest stamped with the active policy revision.
   * @return {ControlManifest} the manifest of registered surfaces, ops, queries and events.
   * @function buildManifest
   */
  buildManifest(): ControlManifest {
    return this.registry.buildManifest({ policyRev: this.policyStore.policyRev });
  }

  /**
   * Returns a compact description of the active policy and its source.
   * @return {Object} policy revision, source info and profile summaries.
   * @function describePolicy
   */
  describePolicy() {
    return this.policyStore.describePolicy();
  }

  /**
   * Replaces the active policy, audits the change and notifies listeners.
   * @summary Delegates validation and revision handling to the policy store,
   * records a `policy.replace` audit entry, clears subscriptions and notifies
   * policy listeners, and dispatches the revision transition on the
   * `control/policy` bus channel.
   * @param {ControlPolicy} document - the complete replacement policy document.
   * @param {{ persist?: boolean }} [options={}] - whether to persist the policy to the harness home.
   * @return {{ previous: string, current: string, changed: boolean }} the revision transition.
   * @function replacePolicy
   */
  replacePolicy(
    document: ControlPolicy,
    options: { persist?: boolean } = {}
  ): { previous: string; current: string; changed: boolean } {
    const change = this.policyStore.replacePolicy(document, options);
    this.auditSvc.record({
      timestamp: new Date().toISOString(),
      principal: "system",
      channel: "tool",
      policyRev: change.current,
      op: "policy.replace",
      surface: "system",
      decision: "allow",
      reasonCode: "ALLOWED",
      reason: `policy revision changed from ${change.previous} to ${change.current}`,
      kind: "policy",
    });
    this.notifyPolicyChange();
    void this.emitBus(CONTROL_POLICY_CHANNEL, {
      previous: change.previous,
      current: change.current,
    });
    return change;
  }

  /**
   * Subscribes to control policy changes.
   * @param {Function} listener - callback invoked after the active policy changes.
   * @return {Function} a disposer that removes the listener.
   * @function onPolicyChange
   */
  onPolicyChange(listener: () => void): () => void {
    this.policyListeners.add(listener);
    return () => this.policyListeners.delete(listener);
  }

  private notifyPolicyChange(): void {
    this.events.clear();
    for (const listener of [...this.policyListeners]) {
      try {
        listener();
      } catch {
        // listeners must not break policy activation
      }
    }
  }

  /**
   * Registers a control surface and its handlers
   * @summary Stores the surface as the explicit layer for its id. When an
   * inferred layer already exists for the same id, the explicit layer is
   * composed over it (explicit entries win name collisions) and the disposed
   * surface falls back to the remaining inferred layer. Re-registering an
   * explicit surface with the same id throws `CONFLICT`.
   * @param {ControlSurfaceDescriptor} descriptor - the surface descriptor.
   * @param {ControlSurfaceHandlers} [handlers={}] - handlers for the surface's ops, queries and events.
   * @return {Function} a disposer that unregisters the surface.
   * @function registerSurface
   */
  registerSurface(
    descriptor: ControlSurfaceDescriptor,
    handlers: ControlSurfaceHandlers = {}
  ): () => void {
    return this.surfaces.registerSurface(descriptor, handlers);
  }

  /**
   * Registers or replaces the inferred surface layer of one plugin
   * @summary Composition layer used by the contribution-backed and
   * controller-route providers. Multiple inferred layers with the same surface
   * id compose in registration order (later layers override same-named ops and
   * handlers), then any explicit surface with that id is composed on top with
   * its entries and handlers winning collisions, yielding one surface id with
   * no duplicates. When no explicit surface exists the inferred composition is
   * registered as the surface. Returns an idempotent disposer that removes only
   * this inferred layer and restores the remaining inferred and explicit layers.
   * @param {string} pluginId - owning plugin id.
   * @param {ControlSurfaceDescriptor} descriptor - inferred surface descriptor.
   * @param {ControlSurfaceHandlers} [handlers={}] - inferred handlers.
   * @return {Function} disposer removing this inferred layer.
   * @function registerInferredSurface
   */
  registerInferredSurface(
    pluginId: string,
    descriptor: ControlSurfaceDescriptor,
    handlers: ControlSurfaceHandlers = {}
  ): () => void {
    return this.surfaces.registerInferredSurface(pluginId, descriptor, handlers);
  }

  /**
   * Unregisters a control surface by id.
   * @param {string} surfaceId - the surface id to remove.
   * @return {boolean} true when a surface was removed.
   * @function unregisterSurface
   */
  unregisterSurface(surfaceId: string): boolean {
    return this.surfaces.unregisterSurface(surfaceId);
  }

  /**
   * Checks whether a control surface is registered.
   * @param {string} surfaceId - the surface id to look up.
   * @return {boolean} true when the surface exists.
   * @function hasSurface
   */
  hasSurface(surfaceId: string): boolean {
    return this.surfaces.hasSurface(surfaceId);
  }

  /**
   * Lists the ids of every registered control surface.
   * @return {string[]} the registered surface ids.
   * @function listSurfaces
   */
  listSurfaces(): string[] {
    return this.surfaces.listSurfaces();
  }

  /**
   * Exposes the underlying control registry for read-only inspection.
   * @return {ControlRegistry} the registry instance.
   * @function registryRef
   */
  registryRef(): ControlRegistry {
    return this.registry;
  }

  private surfaceOf(surfaceId: string): ControlSurfaceDescriptor | undefined {
    return this.surfaces.surfaceOf(surfaceId);
  }

  /**
   * Registers a UI handler for a UI-backed control op.
   * @param {string} op - the op name (for example `session.focus`).
   * @param {ControlUiHandler} handler - the handler invoked by the op.
   * @return {Function} a disposer that removes the handler when it is still current.
   * @function registerUiHandler
   */
  registerUiHandler(op: string, handler: ControlUiHandler): () => void {
    this.uiHandlers.set(op, handler);
    return () => {
      if (this.uiHandlers.get(op) === handler) this.uiHandlers.delete(op);
    };
  }

  /**
   * Returns the UI handler registered for an op, when present.
   * @param {string} op - the op name.
   * @return {ControlUiHandler | undefined} the registered handler.
   * @function getUiHandler
   */
  getUiHandler(op: string): ControlUiHandler | undefined {
    return this.uiHandlers.get(op);
  }

  /**
   * Replaces the storyboard adapter backing the `storyboard` surface.
   * @summary Lets a UI layer replace the default in-memory adapter with its
   * own {@link StoryboardAdapter}; the returned disposer restores the previous
   * adapter (normally called from a plugin or UI effect unwinder).
   * @param {StoryboardAdapter} adapter - the adapter implementation to install.
   * @return {Function} a disposer that restores the previous adapter.
   * @function setStoryboardAdapter
   */
  setStoryboardAdapter(adapter: StoryboardAdapter): () => void {
    const previous = this.storyboardAdapter;
    this.storyboardAdapter = adapter;
    return () => {
      this.storyboardAdapter = previous;
    };
  }

  /**
   * Returns the active storyboard adapter.
   * @return {StoryboardAdapter} the currently installed adapter.
   * @function getStoryboardAdapter
   */
  getStoryboardAdapter(): StoryboardAdapter {
    return this.storyboardAdapter;
  }

  /**
   * Reads one storyboard run state through the active adapter.
   * @param {string} run - the storyboard run id.
   * @param {{ controlSession?: string }} [context={}] - control session scope.
   * @return {Promise<StoryboardState>} the run state.
   * @function storyboardState
   */
  async storyboardState(
    run: string,
    context: { controlSession?: string } = {}
  ): Promise<StoryboardState> {
    const state = await this.storyboardAdapter.state({ run }, context);
    return state.run;
  }

  /**
   * Publishes a control event into the bounded event buffer and event bus.
   * @summary Qualifies the event name with its surface, stores surface/target
   * metadata for subscription filtering, and dispatches the event on the
   * `control/event` bus channel.
   * @param {string} surface - the owning surface id.
   * @param {string} name - the short or already-qualified event name.
   * @param {Record<string, unknown>} payload - the event payload.
   * @param {string} [target] - optional event target used by subscription filters.
   * @return {ControlEventCursorEvent<Record<string, unknown>>} the buffered event with its cursor and sequence.
   * @function publishEvent
   */
  publishEvent(
    surface: string,
    name: string,
    payload: Record<string, unknown>,
    target?: string
  ): ControlEventCursorEvent<Record<string, unknown>> {
    return this.events.publishEvent(surface, name, payload, target);
  }

  private async emitBus(
    channel: string,
    payload: unknown
  ): Promise<void> {
    const bus = this.host?.bus;
    if (!bus || typeof bus.dispatch !== "function") return;
    try {
      await bus.dispatch(channel, payload);
    } catch {
      // event publication is best effort
    }
  }

  private policyRequest(
    surface: ControlSurfaceDescriptor,
    name: string,
    kind: "op" | "query" | "event",
    descriptor:
      | ControlOpDescriptor
      | ControlQueryDescriptor
      | ControlEventDescriptor
      | undefined,
    args: Record<string, unknown> | undefined,
    context: ControlExecutionContextInput,
    channel: ControlChannel
  ): ControlPolicyRequest {
    const raw = (descriptor ?? {}) as {
      risk?: string;
      tier?: string;
      tags?: string[];
    };
    const risk = raw.risk ?? "read";
    const tier = raw.tier ?? surface.tier ?? "read";
    const tags = new Set<string>(surface.tags ?? []);
    for (const tag of raw.tags ?? []) tags.add(tag);
    const target: ControlPolicyOpTarget = {
      surface: surface.id,
      name,
      kind,
      risk: risk as ControlPolicyOpTarget["risk"],
      tier: tier as ControlPolicyOpTarget["tier"],
      tags: [...tags],
    };
    const settingKey =
      surface.id === "settings" && typeof args?.key === "string"
        ? args.key
        : protectedUiSettingKey(name, args, context.target);
    return {
      principal: context.principal ?? "",
      ...(context.tenant !== undefined ? { tenant: context.tenant } : {}),
      ...(context.workspace !== undefined ? { workspace: context.workspace } : {}),
      ...(context.session !== undefined ? { session: context.session } : {}),
      channel,
      op: target,
      ...(args !== undefined ? { args } : {}),
      ...(settingKey !== undefined ? { settingKey } : {}),
      ...(context.target !== undefined ? { target: context.target } : {}),
    };
  }

  private denyError(
    decision: ControlPolicyDecision,
    request: ControlPolicyRequest
  ): Error {
    return controlError(
      "POLICY_DENIED",
      `policy denied ${decision.op}`,
      {
        surface: request.op.surface,
        op: decision.op,
        reasonCode: decision.reasonCode,
        reason: decision.reason,
        channel: decision.channel,
        policyRev: decision.policyRev,
      }
    );
  }

  private auditCall(
    request: ControlPolicyRequest,
    decision: ControlPolicyDecision,
    outcome: { target?: string; result?: unknown; error?: unknown } = {}
  ): void {
    const record: ControlAuditEntry = {
      timestamp: new Date().toISOString(),
      principal: request.principal,
      ...(request.tenant !== undefined ? { tenant: request.tenant } : {}),
      ...(request.workspace !== undefined ? { workspace: request.workspace } : {}),
      ...(request.session !== undefined ? { session: request.session } : {}),
      channel: decision.channel,
      policyRev: decision.policyRev,
      op: decision.op,
      surface: decision.surface,
      ...(outcome.target !== undefined || request.target !== undefined
        ? { target: outcome.target ?? request.target }
        : {}),
      decision: outcome.error ? "deny" : "allow",
      reasonCode: outcome.error ? "NOT_ALLOWED" : "ALLOWED",
      reason: outcome.error
        ? toControlError(outcome.error).message
        : decision.reason,
      ...(decision.profileId !== undefined ? { profileId: decision.profileId } : {}),
      kind: "call",
    };
    this.auditSvc.record(record);
  }

  private async checkApproval(
    descriptor: ControlOpDescriptor | ControlQueryDescriptor,
    surface: ControlSurfaceDescriptor,
    envelope: Record<string, unknown>,
    context: ControlExecutionContextInput,
    channel: ControlChannel,
    args: Record<string, unknown> = {}
  ): Promise<void> {
    if (!requiresHumanApproval(descriptor)) return;
    const opName =
      (typeof envelope.op === "string" ? envelope.op : undefined) ??
      (typeof envelope.query === "string" ? envelope.query : undefined) ??
      surface.id;
    const details: Record<string, unknown> = {
      approvalRequired: true,
      surface: surface.id,
      op: opName,
      risk: descriptor.risk,
      tier: descriptor.tier ?? surface.tier ?? "read",
      channel,
      policyRev: this.policyStore.policyRev,
      approvalSurface: "host",
      tool:
        envelope.kind === "batch"
          ? "control_batch"
          : envelope.kind === "query"
            ? "control_query"
            : "control_execute",
    };
    const approvalId =
      typeof envelope.approvalId === "string" ? envelope.approvalId : undefined;
    if (!approvalId) {
      throw controlError(
        "APPROVAL_REQUIRED",
        "operation requires human approval on the host approval surface",
        details
      );
    }
    let broker: any;
    try {
      broker = Service.get<any>("harness-approval-broker");
    } catch {
      broker = undefined;
    }
    if (!broker || typeof broker.get !== "function") {
      throw controlError(
        "APPROVAL_REQUIRED",
        "approval broker is unavailable; resolve approval on the host approval surface",
        { ...details, approvalId }
      );
    }
    const session = envelope.session ?? context.session;
    await this.approvals.verify({
      approvalId,
      broker,
      surface: surface.id,
      op: opName,
      args,
      ...(typeof envelope.target === "string" ? { target: envelope.target } : {}),
      channel,
      principal: context.principal ?? "",
      ...(typeof session === "string" ? { session } : {}),
      details,
    });
  }

  private async runWithTimeout<T>(
    fn: (signal: AbortSignal) => Promise<T>,
    timeoutMs: number | undefined,
    parentSignal?: AbortSignal
  ): Promise<T> {
    const controller = new AbortController();
    const onAbort = () => controller.abort();
    if (parentSignal) {
      if (parentSignal.aborted) controller.abort();
      else parentSignal.addEventListener("abort", onAbort, { once: true });
    }
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      if (timeoutMs === undefined || timeoutMs <= 0) {
        return await fn(controller.signal);
      }
      return await Promise.race([
        fn(controller.signal),
        new Promise<never>((_resolve, reject) => {
          timer = setTimeout(() => {
            controller.abort();
            reject(
              controlError("TIMEOUT", "control call timed out", { timeoutMs })
            );
          }, timeoutMs);
        }),
      ]);
    } catch (error) {
      if (parentSignal?.aborted) {
        throw controlError("CANCELLED", "control call was cancelled");
      }
      throw error;
    } finally {
      if (timer) clearTimeout(timer);
      if (parentSignal) parentSignal.removeEventListener("abort", onAbort);
    }
  }

  /**
   * Resolves the current revision and optional current value for a target.
   * @summary Uses settings revisions for `settings.set`, the storyboard
   * adapter's run revision for `storyboard`, tracked workflow revisions and
   * the generic per-target revision map for other surfaces.
   * @param {string} surfaceId - the surface id.
   * @param {string} opName - the op or query name.
   * @param {"op" | "query"} kind - the entry kind.
   * @param {string} target - the optional request target.
   * @param {Record<string, unknown>} args - the request arguments.
   * @param {{ session?: string }} [context={}] - optional control session scope.
   * @return {Promise<{ rev: number, current?: unknown }>} the revision and optional current state.
   * @function resolveRevisionInfo
   */
  async resolveRevisionInfo(
    surfaceId: string,
    opName: string,
    kind: "op" | "query",
    target: string | undefined,
    args: Record<string, unknown>,
    context: { session?: string } = {}
  ): Promise<RevisionInfo> {
    return this.revisions.resolveRevisionInfo(
      surfaceId,
      opName,
      kind,
      target,
      args,
      context
    );
  }

  /**
   * Returns the policy-filtered dcp-1 control manifest.
   * @summary Accepts `{ describe: { ... } }` or selector fields directly;
   * validates the detail level and tags, filters the manifest through the
   * active policy for the caller's identity and channel, and audits the call.
   * @param {unknown} input - describe selector (`surface`, `prefix`, `tags`, `detail`, `manifestRev`, `policyRev`).
   * @param {ControlExecutionContextInput} [context={}] - caller identity, channel and scope.
   * @return {Promise<{ ok: true, v: string, result: ControlDescribeResult }>} the filtered manifest result.
   * @function describe
   */
  async describe(
    input: unknown,
    context: ControlExecutionContextInput = {}
  ): Promise<{ ok: true; v: string; result: ControlDescribeResult }> {
    return describeControl(input, context, {
      registry: this.registry,
      evaluator: this.policyStore.evaluatorRef,
      policyRev: () => this.policyStore.policyRev,
      audit: (record) => this.auditSvc.record(record),
    });
  }

  /**
   * Executes one dcp-1 control operation.
   * @summary Validates the envelope and arguments, resolves the surface and op
   * (falling back from an op to a same-named query), enforces the availability
   * context resolved by {@link availabilityContext} and policy, checks human
   * approval for guarded ops, verifies
   * optional `expect.rev` CAS, runs the handler with timeout/cancellation and
   * optional idempotent replay, updates revisions, audits the call and projects
   * the result. Any thrown error is audited as a denied call before rethrow.
 * @param {unknown} input - the dcp-1 execute envelope.
 * @param {ControlExecutionContextInput} [context={}] - caller identity, channel, signal, approval flags and forwarded request headers.
   * @return {Promise<Record<string, unknown>>} the dcp-1 response envelope (`ok`, `v`, `result`, optional `truncated`/`replayed`).
   * @throws {ControlError} `VALIDATION`, `UNKNOWN_SURFACE`, `UNKNOWN_OP`, `POLICY_DENIED`, `APPROVAL_REQUIRED`/`APPROVAL_DENIED`, `STALE_REVISION`, `TIMEOUT`, `CANCELLED`, or a handler error.
   * @function execute
   * @mermaid
   * sequenceDiagram
   *   autonumber
   *   participant C as Caller
   *   participant S as ControlService
   *   participant P as PolicyStore
   *   participant A as AuditService
   *   participant H as OpHandler
   *   C->>S: execute(envelope, context)
   *   S->>S: validate envelope, surface, op, args
   *   S->>P: evaluate(request)
   *   P->>A: record decision
   *   P-->>S: decision
   *   alt denied
   *     S-->>C: POLICY_DENIED
   *   else allowed
   *     S->>S: checkApproval / expect.rev CAS
   *     S->>H: handler(args, execContext)
   *     H-->>S: result
   *     S->>A: record call
   *     S-->>C: { ok: true, v, result }
   *   end
   */
  async execute(
    input: unknown,
    context: ControlExecutionContextInput = {}
  ): Promise<Record<string, unknown>> {
    const raw = isRecord(input) ? { ...input } : {};
    if (context.autoVersion === true && raw.v === undefined) raw.v = DCP_VERSION;
    assertValidEnvelope(raw, "execute", this.getLimits());
    const envelope = raw as ControlExecuteEnvelope;
    const channel = normalizeChannel(context.channel ?? "tool");
    const surface = this.surfaceOf(envelope.surface);
    if (!surface) {
      throw controlError("UNKNOWN_SURFACE", `unknown control surface ${envelope.surface}`, {
        surface: envelope.surface,
      });
    }
    let op = this.registry.getOp(envelope.surface, envelope.op);
    if (!op) {
      const asQuery = this.registry.getQuery(envelope.surface, envelope.op);
      if (asQuery) {
        const q = asQuery.descriptor;
        op = {
          surface: asQuery.surface,
          name: asQuery.name,
          fullName: asQuery.fullName,
          descriptor: {
            kind: "query",
            risk: q.risk ?? "read",
            tier: q.tier ?? asQuery.surface.tier ?? "read",
            version: q.version,
            summary: q.summary ?? "",
            args: q.args ?? { type: "object" },
            ...(q.result !== undefined ? { result: q.result } : {}),
            ...(q.tags !== undefined ? { tags: q.tags } : {}),
            ...(q.backing !== undefined ? { backing: q.backing } : {}),
          },
          handler: asQuery.handler,
        };
      }
    }
    if (!op) {
      throw controlError("UNKNOWN_OP", `unknown control op ${envelope.surface}.${envelope.op}`, {
        surface: envelope.surface,
        op: envelope.op,
      });
    }
    assertSurfaceAvailable(surface, this.availabilityContext());
    const args = isRecord(envelope.args) ? envelope.args : {};
    assertValidArgs(op.descriptor.args, args, "args");
    const request = this.policyRequest(
      surface,
      op.name,
      "op",
      op.descriptor,
      args,
      { ...context, target: envelope.target },
      channel
    );
    const decision = this.policyStore.evaluate(request, { kind: "decision" });
    if (!decision.allow) throw this.denyError(decision, request);
    await this.checkApproval(
      op.descriptor,
      surface,
      envelope as unknown as Record<string, unknown>,
      context,
      channel,
      args
    );
    if (envelope.expect?.rev !== undefined) {
      const info = await this.resolveRevisionInfo(
        surface.id,
        op.name,
        "op",
        envelope.target,
        args,
        { session: envelope.session ?? context.session }
      );
      if (info.rev !== envelope.expect.rev) {
        throw controlError("STALE_REVISION", "revision is stale", {
          rev: info.rev,
          ...(info.current !== undefined ? { current: info.current } : {}),
        });
      }
    }
    const execContext: Record<string, unknown> = {
      principal: request.principal,
      ...(request.tenant !== undefined ? { tenant: request.tenant } : {}),
      ...(request.workspace !== undefined ? { workspace: request.workspace } : {}),
      session: envelope.session ?? context.session,
      channel,
      policyRev: decision.policyRev,
      requestId: envelope.id,
      target: envelope.target,
      expectedRev: envelope.expect?.rev,
      ...(envelope.approvalId !== undefined ? { approvalId: envelope.approvalId } : {}),
      approvalSatisfied: context.approvalSatisfied === true,
      ...(context.requestHeaders !== undefined
        ? { requestHeaders: context.requestHeaders }
        : {}),
    };
    const invoke = async (signal: AbortSignal): Promise<unknown> => {
      execContext.signal = signal;
      return op.handler(args, execContext as ControlExecutionContext);
    };
    try {
      let result: unknown;
      let replayed = false;
      if (envelope.idem) {
        const execution = await executeIdempotent<unknown>({
          key: envelope.idem,
          store: this.idempotency,
          request: {
            session: envelope.session ?? context.session,
            surface: envelope.surface,
            op: envelope.op,
            target: envelope.target,
            args,
          },
          execute: () =>
            this.runWithTimeout(invoke, envelope.timeoutMs, context.signal),
        });
        result = execution.result;
        replayed = execution.replayed;
      } else {
        result = await this.runWithTimeout(invoke, envelope.timeoutMs, context.signal);
      }
      if (!replayed) {
        await this.revisions.updateRevisionAfter(
          surface.id,
          op.name,
          envelope.target,
          args,
          result,
          op.descriptor.risk
        );
      }
      this.auditCall(request, decision, { result });
      const projected = projectResultWithMeta(result, {
        view: envelope.return?.view,
        fields: envelope.return?.fields,
        limits: this.getLimits(),
      });
      return {
        ok: true,
        v: DCP_VERSION,
        result: projected.result,
        ...(projected.truncated ? { truncated: true } : {}),
        ...(replayed ? { replayed: true } : {}),
      };
    } catch (error) {
      this.auditCall(request, decision, { error });
      throw error;
    }
  }

  /**
   * Executes one read-only dcp-1 query.
   * @summary Validates the envelope and arguments, resolves the surface and
   * query (falling back from a query to a same-named op), enforces the
   * availability context resolved by {@link availabilityContext}, policy and
   * approval, runs the handler with timeout and
   * cancellation, audits the call and projects the result.
 * @param {unknown} input - the dcp-1 query envelope.
 * @param {ControlExecutionContextInput} [context={}] - caller identity, channel, signal and forwarded request headers.
   * @return {Promise<Record<string, unknown>>} the dcp-1 response envelope (`ok`, `v`, `result`, optional `truncated`).
   * @function query
   */
  async query(
    input: unknown,
    context: ControlExecutionContextInput = {}
  ): Promise<Record<string, unknown>> {
    const raw = isRecord(input) ? { ...input } : {};
    if (context.autoVersion === true && raw.v === undefined) raw.v = DCP_VERSION;
    assertValidEnvelope(raw, "query", this.getLimits());
    const envelope = raw as ControlQueryEnvelope;
    const channel = normalizeChannel(context.channel ?? "tool");
    const surface = this.surfaceOf(envelope.surface);
    if (!surface) {
      throw controlError("UNKNOWN_SURFACE", `unknown control surface ${envelope.surface}`, {
        surface: envelope.surface,
      });
    }
    let query = this.registry.getQuery(envelope.surface, envelope.query);
    if (!query) {
      const asOp = this.registry.getOp(envelope.surface, envelope.query);
      if (asOp) {
        query = {
          surface: asOp.surface,
          name: asOp.name,
          fullName: asOp.fullName,
          descriptor: {
            version: asOp.descriptor.version,
            summary: asOp.descriptor.summary,
            risk: asOp.descriptor.risk,
            tier: asOp.descriptor.tier,
            args: asOp.descriptor.args,
            result: asOp.descriptor.result,
            tags: asOp.descriptor.tags,
            backing: asOp.descriptor.backing,
          },
          handler: asOp.handler,
        };
      }
    }
    if (!query) {
      throw controlError("UNKNOWN_QUERY", `unknown control query ${envelope.surface}.${envelope.query}`, {
        surface: envelope.surface,
        query: envelope.query,
      });
    }
    assertSurfaceAvailable(surface, this.availabilityContext());
    const args = isRecord(envelope.args) ? envelope.args : {};
    if (query.descriptor.args !== undefined) {
      assertValidArgs(query.descriptor.args, args, "args");
    }
    const request = this.policyRequest(
      surface,
      query.name,
      "query",
      query.descriptor,
      args,
      { ...context, target: envelope.target },
      channel
    );
    const decision = this.policyStore.evaluate(request, { kind: "decision" });
    if (!decision.allow) throw this.denyError(decision, request);
    await this.checkApproval(
      query.descriptor,
      surface,
      envelope as unknown as Record<string, unknown>,
      context,
      channel,
      args
    );
    const execContext: Record<string, unknown> = {
      principal: request.principal,
      ...(request.tenant !== undefined ? { tenant: request.tenant } : {}),
      ...(request.workspace !== undefined ? { workspace: request.workspace } : {}),
      session: envelope.session ?? context.session,
      channel,
      policyRev: decision.policyRev,
      requestId: envelope.id,
      target: envelope.target,
      cursor: envelope.cursor,
      limit: envelope.limit,
      ...((envelope as unknown as Record<string, unknown>).approvalId !== undefined
        ? { approvalId: (envelope as unknown as Record<string, unknown>).approvalId }
        : {}),
      approvalSatisfied: context.approvalSatisfied === true,
      ...(context.requestHeaders !== undefined
        ? { requestHeaders: context.requestHeaders }
        : {}),
    };
    const invoke = async (signal: AbortSignal): Promise<unknown> => {
      execContext.signal = signal;
      return query.handler(args, execContext as ControlExecutionContext);
    };
    try {
      const result = await this.runWithTimeout(invoke, envelope.timeoutMs, context.signal);
      this.auditCall(request, decision, { result });
      const projected = projectResultWithMeta(result, {
        view: envelope.return?.view,
        fields: envelope.return?.fields,
        limits: this.getLimits(),
      });
      return {
        ok: true,
        v: DCP_VERSION,
        result: projected.result,
        ...(projected.truncated ? { truncated: true } : {}),
      };
    } catch (error) {
      this.auditCall(request, decision, { error });
      throw error;
    }
  }

  /**
   * Runs an ordered, bounded batch of dcp-1 control steps.
   * @summary Preflights every step's surface, registration, availability
   * context (resolved by {@link availabilityContext}), policy decision,
   * revision and idempotency, delegates execution to the shared batch engine
   * (`atomic` is not supported on this backend), audits completed steps and
   * batch failures, and returns the aggregated result with approval metadata
   * when a guarded step requires host approval.
   * @param {unknown} input - the dcp-1 batch envelope with `steps`.
   * @param {ControlExecutionContextInput} [context={}] - caller identity, channel and scope.
   * @return {Promise<Record<string, unknown>>} the batch response (`ok`, `v`, `result`, optional `error`/`approvalRequired`).
   * @function batch
   */
  async batch(
    input: unknown,
    context: ControlExecutionContextInput = {}
  ): Promise<Record<string, unknown>> {
    return batchControl(input, context, {
      registry: this.registry,
      evaluator: this.policyStore.evaluatorRef,
      surfaceOf: (surfaceId) => this.surfaceOf(surfaceId),
      policyRequest: (surface, name, kind, descriptor, args, ctx, channel) =>
        this.policyRequest(surface, name, kind, descriptor, args, ctx, channel),
      evaluate: (request) => this.policyStore.evaluate(request, { kind: "decision" }),
      audit: (record) => this.auditSvc.record(record),
      auditCall: (request, decision, outcome) => this.auditCall(request, decision, outcome),
      availability: () => this.availabilityContext(),
      limits: () => this.getLimits(),
      policyRev: () => this.policyStore.policyRev,
      resolveRevision: (surfaceId, opName, kind, target, args, ctx) =>
        this.resolveRevisionInfo(surfaceId, opName, kind, target, args, ctx),
      idempotencyStore: this.idempotency,
    });
  }

  /**
   * Creates a bounded, TTL-limited event subscription.
   * @summary Resolves the requested events/surfaces through policy, clamps TTL
   * and buffer size to the protocol maxima, stores the subscription scoped to
   * the caller's channel and allowed event set, reads any events after the
   * initial cursor, and audits subscription creation.
   * @param {unknown} input - the dcp-1 subscribe envelope (`surface`, `event`/`events`, `target`, `after`/`cursor`, `ttlMs`, `bufferSize`, `limit`).
   * @param {ControlExecutionContextInput} [context={}] - caller identity and channel.
   * @return {Promise<Record<string, unknown>>} the response with subscription id, cursor, initial events and bounds.
   * @function subscribe
   */
  async subscribe(
    input: unknown,
    context: ControlExecutionContextInput = {}
  ): Promise<Record<string, unknown>> {
    return this.events.subscribe(input, context);
  }

  /**
   * Reads buffered events for an active subscription and advances its cursor.
   * @summary Expires stale subscriptions first, enforces the subscription
   * channel, reads and filters events after the requested cursor, persists the
   * new cursor on the subscription, and returns the public event projection.
   * @param {string} id - the subscription id.
   * @param {{ after?: string, limit?: number, principal?: string, channel?: ControlChannel }} [options={}] - cursor, limit and channel options.
   * @return {Object} the cursor, matched events and pagination flags.
   * @throws {ControlError} `NOT_FOUND` for an unknown subscription or `POLICY_DENIED` for a channel mismatch.
   * @function subscriptionEvents
   */
  hasSubscription(id: string): boolean {
    return this.events.hasSubscription(id);
  }

  subscriptionEvents(
    id: string,
    options: {
      after?: string;
      limit?: number;
      principal?: string;
      channel?: ControlChannel;
    } = {}
  ): {
    cursor: string;
    events: unknown[];
    hasMore: boolean;
    truncated: boolean;
    subscription: string;
  } {
    return this.events.subscriptionEvents(id, options);
  }

  /**
   * Waits for matching control events within a bounded timeout.
   * @summary Resolves policy-allowed event selectors, validates the cursor,
   * waits on the event buffer with the caller's abort signal and protocol
   * limits, and returns the matched public events plus cursor and timeout flags.
   * @param {unknown} input - the dcp-1 wait envelope (`surface`, `event`/`events`, `target`, `after`/`cursor`, `limit`, `timeoutMs`).
   * @param {ControlExecutionContextInput} [context={}] - caller identity, channel and abort signal.
   * @return {Promise<Record<string, unknown>>} the response with cursor, events, `hasMore`, `truncated` and `timedOut`.
   * @function wait
   */
  async wait(
    input: unknown,
    context: ControlExecutionContextInput = {}
  ): Promise<Record<string, unknown>> {
    return this.events.wait(input, context);
  }

  /**
   * Lists long-running control jobs.
   * @summary This backend exposes no job registry, so `list` returns an empty
   * job set and any job id or non-list action answers `NOT_FOUND`.
   * @param {unknown} input - the dcp-1 jobs envelope.
   * @param {ControlExecutionContextInput} [context={}] - caller identity and channel.
   * @return {Promise<Record<string, unknown>>} an empty jobs listing (`jobs: []`, `cursor: "e_0"`, `total: 0`).
   * @function jobs
   */
  async jobs(
    input: unknown,
    context: ControlExecutionContextInput = {}
  ): Promise<Record<string, unknown>> {
    const raw = isRecord(input) ? { ...input } : {};
    if (context.autoVersion === true && raw.v === undefined) raw.v = DCP_VERSION;
    assertValidEnvelope(raw, "jobs", this.getLimits());
    const envelope = raw as ControlJobsEnvelope;
    const jobId = envelope.job ?? envelope.jobId;
    if (jobId || (envelope.action && envelope.action !== "list")) {
      throw controlError("NOT_FOUND", "control job was not found", {
        ...(jobId ? { job: jobId } : {}),
        ...(envelope.action ? { action: envelope.action } : {}),
      });
    }
    return {
      ok: true,
      v: DCP_VERSION,
      result: { jobs: [], cursor: "e_0", total: 0 },
    };
  }

  /**
   * Resolves a dictated utterance to a policy-allowed control operation.
   * @summary Normalizes the utterance, matches registered op phrases in
   * surface/op order, extracts phrase slots as args, evaluates the `voice`
   * channel policy, and returns the resolved op without executing it. A
   * policy-denied match is audited and returns null; no match returns null.
   * Dictation never auto-sends the resolved operation.
   * @param {unknown} input - `{ utterance: string }`.
   * @param {ControlExecutionContextInput} [context={}] - caller identity and session scope.
   * @return {ControlVoiceResolution | null} the resolved operation, or null when unmatched or denied.
   * @throws {ControlError} `VALIDATION` for a missing/empty or overlong utterance.
   * @function voiceResolve
   */
  voiceResolve(
    input: unknown,
    context: ControlExecutionContextInput = {}
  ): ControlVoiceResolution | null {
    return voiceResolveControl(input, context, {
      registry: this.registry,
      policyRequest: (surface, name, kind, descriptor, args, ctx, channel) =>
        this.policyRequest(surface, name, kind, descriptor, args, ctx, channel),
      evaluate: (request) => this.policyStore.evaluate(request, { kind: "decision" }),
      audit: (record) => this.auditSvc.record(record),
      auditCall: (request, decision, outcome) => this.auditCall(request, decision, outcome),
    });
  }

  /**
   * Returns the most recent control audit records.
   * @param {number} [limit] - maximum records to return (audit service caps at 500).
   * @return {ControlAuditEntry[]} shallow copies of the recent audit records.
   * @function auditTail
   */
  auditTail(limit?: number): ControlAuditEntry[] {
    return this.auditSvc.tail(limit);
  }
}

/**
 * @description Resolves the registered control service from the decaf container
 * @return {ControlService} the `harness-control` service instance.
 * @function createControlService
 * @category Control
 * @memberOf module:harness-control
 */
export function createControlService(): ControlService {
  return Service.get<ControlService>("harness-control");
}

/**
 * @description Re-exported dcp-1 control contract types
 * @typedef ControlSurfaceDescriptor
 * @category Control
 * @memberOf module:harness-control
 */
export type {
  ControlSurfaceDescriptor,
  ControlHandler,
  ControlJsonSchema,
};
