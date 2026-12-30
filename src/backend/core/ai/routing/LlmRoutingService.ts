import "reflect-metadata";
import { Service, service, type MaybeContextualArg } from "@decaf-ts/core";
import { withHarnessContext } from "../../context";
import { asHarnessError, HarnessError } from "../../../../shared/errors";
import { redactSensitiveText } from "../../llm/redaction";
import { EventBus } from "../../events/EventBus";
import { SessionLogService } from "../../session/SessionLogService";
import { sessionEventTypes } from "../../../../shared/session/models";
import {
  LLM_MODEL_ROLES,
  type LlmFallbackReason,
  type LlmFallbackTrigger,
  type LlmModelProviderDescriptor,
  type LlmRoleSelection,
  type LlmRoutingPolicy,
  type LlmRoutingScopes,
  type LlmSelection,
  type LlmModelRole,
} from "../models";

/**
 * @description Event-bus channel published for every routing fallback
 * @summary Carries the redacted fallback payload on the harness event bus so
 * live consumers can observe a failover without reading the session log.
 * @const LLM_FALLBACK_CHANNEL
 * @category AI
 */
export const LLM_FALLBACK_CHANNEL = "ai/fallback";

/**
 * @description Session event type written when a routing fallback occurs
 * @summary Registered with `sessionEventTypes` so `ai/routing-fallback` rows are
 * valid durable session events. The payload mirrors {@link LLM_FALLBACK_CHANNEL}.
 * @const LLM_FALLBACK_EVENT_TYPE
 * @category AI
 */
export const LLM_FALLBACK_EVENT_TYPE = "ai/routing-fallback";

/**
 * @description Optional collaborators and defaults for the routing service
 * @summary `bus` and `sessions` override the injected event bus and session log
 * (useful for isolated tests); `defaults` seeds a selection per role;
 * `providers` pre-registers model providers so default models are resolvable.
 * @interface LlmRoutingDependencies
 * @category AI
 */
export interface LlmRoutingDependencies {
  bus?: EventBus;
  sessions?: SessionLogService;
  defaults?: Partial<Record<LlmModelRole, LlmSelection>>;
  providers?: LlmModelProviderDescriptor[];
}

/**
 * @description Ids selecting which scoped routing policies apply
 * @summary Omitting `agentId` or `blockId` excludes that policy layer from
 * resolution, leaving only the layers that are present.
 * @interface LlmRoutingScopesInput
 * @category AI
 */
export interface LlmRoutingScopesInput {
  agentId?: string;
  blockId?: string;
}

/**
 * @description Options for {@link LlmRoutingService.executeWithFallback}
 * @summary `execute` runs against each candidate selection in chain order. The
 * remaining fields select the role and scope, identify the session and entities
 * for fallback records, and optionally override the classified reason.
 * @template T The value produced by a successful `execute` call.
 * @interface ExecuteWithFallbackOptions
 * @category AI
 */
export interface ExecuteWithFallbackOptions<T> {
  requestedRole?: LlmModelRole;
  scopes?: LlmRoutingScopesInput;
  sessionId?: string;
  agentId?: string;
  blockId?: string;
  reason?: LlmFallbackReason;
  selection?: LlmSelection;
  /**
   * @description Ordered fallback models tried after the primary selection
   * @summary When present, it replaces the role resolution: the chain is the
   * primary selection (given directly, or the requested role when absent)
   * followed by each pair in order, without repeating a provider/model pair.
   * The first reserve that is not skipped takes the `cheap` role and the rest
   * the `fallback` role.
   * @type {Array<{ provider: string; model: string }>}
   */
  reserves?: readonly { provider: string; model: string }[];
  execute: (selection: LlmSelection) => Promise<T>;
}

/**
 * @description Outcome of a successful {@link LlmRoutingService.executeWithFallback}
 * @summary `result` is the value from the candidate that succeeded, `selection`
 * is that candidate, and `triggers` lists the fallbacks recorded before it.
 * @template T The value produced by a successful `execute` call.
 * @interface ExecuteWithFallbackResult
 * @category AI
 */
export interface ExecuteWithFallbackResult<T> {
  result: T;
  selection: LlmSelection;
  triggers: LlmFallbackTrigger[];
}

/**
 * @description Resolves an LLM provider/model per role and executes with failover
 * @summary Owns the layered routing policy (global, then agent, then block) and
 * the provider/model defaults used when a policy is partial. {@link resolve}
 * returns one role's selection, {@link plan} returns every role it can resolve,
 * {@link chain} returns the ordered, de-duplicated failover chain for a role,
 * and {@link executeWithFallback} runs a caller-supplied operation through that
 * chain, recording each fallback on the event bus and session log.
 * @class LlmRoutingService
 * @extends Service
 * @category AI
 */
@service("harness-ai-routing")
export class LlmRoutingService extends Service {
  @service("harness-event-bus")
  protected injectedBus!: EventBus;

  @service("harness-sessions")
  protected injectedSessions!: SessionLogService;

  private busRef?: EventBus;
  private sessionsRef?: SessionLogService;

  private globalPolicy: LlmRoutingPolicy = {};
  private readonly agentPolicies = new Map<string, LlmRoutingPolicy>();
  private readonly blockPolicies = new Map<string, LlmRoutingPolicy>();
  private defaults: Partial<Record<LlmModelRole, LlmSelection>> = {};
  private readonly providerModels = new Map<string, string[]>();
  private readonly providerDefaults = new Map<string, string>();
  private readonly typeDisposers: Array<() => void> = [];

  constructor() {
    super();
  }

  private get bus(): EventBus {
    return this.busRef ?? this.injectedBus;
  }

  private get sessionLog(): SessionLogService {
    return this.sessionsRef ?? this.injectedSessions;
  }

  /**
   * @description Wire collaborators, defaults, and providers and register the
   * fallback session event type
   * @summary Replaces any previously registered event-type handlers, then
   * registers {@link LLM_FALLBACK_EVENT_TYPE}. Re-initializing is safe and
   * returns a disposer that disposes the routing type registrations.
   * @param {LlmRoutingDependencies} [deps] - optional collaborators, defaults,
   * and model providers.
   * @param {...MaybeContextualArg} [args] - trailing contextual arguments for `logCtx`.
   * @return {function(): void} a disposer that unregisters the event type.
   */
  initialize(
    deps: LlmRoutingDependencies = {},
    ...args: MaybeContextualArg<any>
  ): () => void {
    const { log } = this.logCtx(withHarnessContext(args), this.initialize);
    if (deps.bus) this.busRef = deps.bus;
    if (deps.sessions) this.sessionsRef = deps.sessions;
    if (deps.defaults) this.defaults = { ...deps.defaults };
    if (deps.providers) {
      for (const provider of deps.providers) this.registerProvider(provider);
    }
    this.disposeTypes();
    this.typeDisposers.push(
      sessionEventTypes.register({
        type: LLM_FALLBACK_EVENT_TYPE,
        description: "An LLM routing fallback was triggered",
      })
    );
    log.info("LLM routing subscribed");
    return () => this.dispose();
  }

  /**
   * @description Register a provider's models and default model for resolution
   * @summary Records the provider's model ids and, when present, its default
   * model, so {@link resolve} and {@link chain} can complete a provider-only
   * policy without an explicit model.
   * @param {LlmModelProviderDescriptor} provider - the provider descriptor to register.
   * @return {void}
   * @throws {HarnessError} when `provider` lacks an `id` or a `models` array.
   */
  registerProvider(provider: LlmModelProviderDescriptor): void {
    if (!provider?.id || !Array.isArray(provider.models)) {
      throw new HarnessError(
        "A model provider requires an id and a models array"
      );
    }
    this.providerModels.set(
      provider.id,
      provider.models.map((entry) => entry.model)
    );
    if (provider.defaultModel) {
      this.providerDefaults.set(provider.id, provider.defaultModel);
    }
  }

  /**
   * @description Replace the global routing policy layer
   * @summary The global layer is the base for every resolution; agent and block
   * policies override its role entries when present.
   * @param {LlmRoutingPolicy} policy - the policy to store as the global layer.
   * @return {void}
   */
  setGlobalPolicy(policy: LlmRoutingPolicy): void {
    this.globalPolicy = { ...policy };
  }

  /**
   * @description Register a policy override for one agent
   * @summary Overlays the global layer for selections carrying this `agentId`.
   * @param {string} agentId - the non-empty agent id the policy applies to.
   * @param {LlmRoutingPolicy} policy - the agent-scoped policy.
   * @return {function(): void} a disposer that removes the agent policy.
   * @throws {HarnessError} when `agentId` is empty.
   */
  registerAgentPolicy(agentId: string, policy: LlmRoutingPolicy): () => void {
    this.assertScope("agent", agentId);
    this.agentPolicies.set(agentId, { ...policy });
    return () => this.agentPolicies.delete(agentId);
  }

  /**
   * @description Register a policy override for one block
   * @summary Overlays both the global and agent layers for selections carrying
   * this `blockId`, making it the most specific layer.
   * @param {string} blockId - the non-empty block id the policy applies to.
   * @param {LlmRoutingPolicy} policy - the block-scoped policy.
   * @return {function(): void} a disposer that removes the block policy.
   * @throws {HarnessError} when `blockId` is empty.
   */
  registerBlockPolicy(blockId: string, policy: LlmRoutingPolicy): () => void {
    this.assertScope("block", blockId);
    this.blockPolicies.set(blockId, { ...policy });
    return () => this.blockPolicies.delete(blockId);
  }

  /**
   * @description Collect the routing layers active for the given ids
   * @summary Always returns `global`; adds `agent` and/or `block` only when a
   * policy is registered for the supplied ids.
   * @param {LlmRoutingScopesInput} [input] - the agent and block ids to resolve.
   * @return {LlmRoutingScopes} the active policy layers.
   */
  scopes(input: LlmRoutingScopesInput = {}): LlmRoutingScopes {
    const resolved: LlmRoutingScopes = { global: this.globalPolicy };
    if (input.agentId) {
      const agent = this.agentPolicies.get(input.agentId);
      if (agent) resolved.agent = agent;
    }
    if (input.blockId) {
      const block = this.blockPolicies.get(input.blockId);
      if (block) resolved.block = block;
    }
    return resolved;
  }

  /**
   * @description Resolve one routing role to a concrete provider and model
   * @summary Merges the active policy layers for the role (later layers win
   * per field), then falls back to the role default, the provider's default
   * model, and finally the provider's first model.
   * @param {LlmModelRole} role - the role to resolve.
   * @param {LlmRoutingScopesInput} [input] - the agent and block ids to scope by.
   * @return {LlmSelection} the resolved provider, model, and role.
   * @throws {HarnessError} when `role` is unknown or no provider/model resolves.
   */
  resolve(
    role: LlmModelRole,
    input: LlmRoutingScopesInput = {}
  ): LlmSelection {
    if (!LLM_MODEL_ROLES.includes(role)) {
      throw new HarnessError(`Unknown LLM model role "${String(role)}"`);
    }
    return this.roleSelection(role, this.scopes(input));
  }

  /**
   * @description Resolve every role that can be resolved for the given scopes
   * @summary Roles that cannot be resolved are omitted, except `primary`: a
   * missing primary selection is a configuration error.
   * @param {LlmRoutingScopesInput} [input] - the agent and block ids to scope by.
   * @return {Partial<Record<LlmModelRole, LlmSelection>>} the resolvable role plan.
   * @throws {HarnessError} when the `primary` role cannot be resolved.
   */
  plan(input: LlmRoutingScopesInput = {}): Partial<Record<LlmModelRole, LlmSelection>> {
    const scopes = this.scopes(input);
    const plan: Partial<Record<LlmModelRole, LlmSelection>> = {};
    for (const role of LLM_MODEL_ROLES) {
      try {
        plan[role] = this.roleSelection(role, scopes);
      } catch {
        if (role === "primary") throw new HarnessError(
          "No primary LLM selection is configured"
        );
      }
    }
    return plan;
  }

  /**
   * @description Build the ordered failover chain for a requested role
   * @summary Starts at the requested role in `primary -> cheap -> fallback`
   * order, skips roles that cannot be resolved, and removes duplicate
   * provider/model selections while treating the first occurrence as canonical.
   * @param {LlmModelRole} requestedRole - the role to start the chain from.
   * @param {LlmRoutingScopesInput} [input] - the agent and block ids to scope by.
   * @return {LlmSelection[]} the ordered, de-duplicated candidate chain.
   * @throws {HarnessError} when the chain is empty.
   */
  chain(
    requestedRole: LlmModelRole,
    input: LlmRoutingScopesInput = {},
    override?: LlmSelection
  ): LlmSelection[] {
    const scopes = this.scopes(input);
    const order: LlmModelRole[] = ["primary", "cheap", "fallback"];
    const start = Math.max(0, order.indexOf(requestedRole));
    const chain: LlmSelection[] = [];
    const seen = new Set<string>();
    for (const role of order.slice(start)) {
      let selection: LlmSelection;
      if (role === "primary" && override) {
        selection = { ...override, role };
      } else {
        try {
          selection = this.roleSelection(role, scopes);
        } catch {
          continue;
        }
      }
      const key = `${selection.provider}::${selection.model}`;
      if (seen.has(key)) continue;
      seen.add(key);
      chain.push(selection);
    }
    if (!chain.length) {
      throw new HarnessError(
        "No LLM selection is available for the requested routing chain"
      );
    }
    return chain;
  }

  /**
   * @description Build the failover chain of an explicit primary and reserves
   * @summary Starts at the primary selection (or the requested role when the
   * caller gave none) and appends each reserve in order, assigning the first
   * reserve that enters the chain the `cheap` role and the rest `fallback`.
   * Provider/model pairs already in the chain are skipped.
   * @param {LlmSelection} [primary] - the primary model; resolved from
   * `requestedRole` when omitted.
   * @param {readonly Array<{ provider: string; model: string }>} reserves - the
   * reserve models in the order they are tried.
   * @param {LlmRoutingScopesInput} scopes - the agent and block ids to resolve
   * the requested role with.
   * @param {LlmModelRole} requestedRole - the role used when `primary` is absent.
   * @return {LlmSelection[]} the ordered, de-duplicated candidate chain.
   * @throws {HarnessError} when neither the primary nor any reserve resolves.
   * @private
   */
  private reserveChain(
    primary: LlmSelection | undefined,
    reserves: readonly { provider: string; model: string }[],
    scopes: LlmRoutingScopesInput,
    requestedRole: LlmModelRole
  ): LlmSelection[] {
    const chain: LlmSelection[] = [];
    const seen = new Set<string>();
    const push = (selection: LlmSelection): void => {
      const key = `${selection.provider}::${selection.model}`;
      if (seen.has(key)) return;
      seen.add(key);
      chain.push(selection);
    };
    if (primary) {
      push({ ...primary, role: "primary" });
    } else {
      try {
        push({ ...this.roleSelection(requestedRole, this.scopes(scopes)), role: requestedRole });
      } catch {
        // The reserves alone form the chain when the requested role is unresolved.
      }
    }
    reserves.forEach((reserve) => {
      const role: LlmModelRole =
        chain.length === 0 ? "primary" : chain.length === 1 ? "cheap" : "fallback";
      push({ provider: reserve.provider, model: reserve.model, role });
    });
    if (!chain.length) {
      throw new HarnessError(
        "No LLM selection is available for the requested routing chain"
      );
    }
    return chain;
  }

  /**
   * @description Run an operation through the failover chain for a role
   * @summary Tries each candidate in {@link chain} order, or the primary
   * selection followed by `options.reserves` when reserves are given. When a
   * candidate fails, the next attempt records an {@link LlmFallbackTrigger} (on
   * the event bus and, when `sessionId` is set, the session log) with a
   * classified reason and redacted error detail before moving on. The first
   * success returns its result, selection, and the triggers accumulated so far.
   * An error with `noFallback: true` ends the chain at once and is thrown as it
   * is: its provider already showed output or ran tools, and another one would
   * do them again.
   * @template T The value produced by a successful `execute` call.
   * @param {ExecuteWithFallbackOptions<T>} options - the operation and routing
   * selection options.
   * @param {...MaybeContextualArg} [args] - trailing contextual arguments for `logCtx`.
   * @return {Promise<ExecuteWithFallbackResult<T>>} the successful result and its
   * selection, plus the recorded fallback triggers.
   * @throws {BaseError} a `LlmRoutingError` wrapping the last failure when every
   * candidate fails.
   * @throws {unknown} the error of a candidate marked `noFallback`.
   */
  async executeWithFallback<T>(
    options: ExecuteWithFallbackOptions<T>,
    ...args: MaybeContextualArg<any>
  ): Promise<ExecuteWithFallbackResult<T>> {
    const requestedRole = options.requestedRole ?? "primary";
    const scopesInput: LlmRoutingScopesInput = {
      agentId: options.agentId ?? options.scopes?.agentId,
      blockId: options.blockId ?? options.scopes?.blockId,
    };
    const chain = options.reserves
      ? this.reserveChain(options.selection, options.reserves, scopesInput, requestedRole)
      : this.chain(requestedRole, scopesInput, options.selection);
    const triggers: LlmFallbackTrigger[] = [];
    let previous: LlmSelection | undefined;
    let lastError: unknown;
    for (const selection of chain) {
      if (previous) {
        const trigger: LlmFallbackTrigger = {
          sessionId: options.sessionId,
          agentId: scopesInput.agentId,
          blockId: scopesInput.blockId,
          requestedRole,
          from: previous,
          to: selection,
          reason: this.classifyReason(lastError, options.reason),
          detail: redactSensitiveText(
            lastError instanceof Error ? lastError.message : undefined
          ),
          at: Date.now(),
        };
        triggers.push(trigger);
        await this.recordFallback(trigger, ...args);
      }
      try {
        const result = await options.execute(selection);
        return { result, selection, triggers };
      } catch (error) {
        if ((error as { noFallback?: boolean } | undefined)?.noFallback) throw error;
        previous = selection;
        lastError = error;
      }
    }
    throw asHarnessError(
      lastError,
      "All LLM routing candidates failed",
      "LlmRoutingError"
    );
  }

  /**
   * @description Persist and broadcast a single routing fallback
   * @summary Logs a warning, publishes the redacted payload on
   * {@link LLM_FALLBACK_CHANNEL}, and appends an {@link LLM_FALLBACK_EVENT_TYPE}
   * session event when the trigger carries a `sessionId`. Broadcast failures are
   * logged and swallowed; a failed session append is wrapped and re-thrown.
   * @param {LlmFallbackTrigger} trigger - the fallback to record.
   * @param {...MaybeContextualArg} [args] - trailing contextual arguments for `logCtx`.
   * @return {Promise<void>} resolves once the fallback is recorded.
   * @throws {BaseError} a `LlmFallbackRecordError` when the session append fails.
   */
  async recordFallback(
    trigger: LlmFallbackTrigger,
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    const { log } = (await this.logCtx(args, "recordFallback", true)).for(
      this.recordFallback
    );
    const payload: Record<string, any> = {
      requestedRole: trigger.requestedRole,
      from: trigger.from,
      to: trigger.to,
      reason: trigger.reason,
      detail: redactSensitiveText(trigger.detail),
      agentId: trigger.agentId,
      blockId: trigger.blockId,
      at: trigger.at,
    };
    log.warn(
      `LLM routing fallback: ${trigger.from?.provider ?? "?"}/${
        trigger.from?.model ?? "?"
      } -> ${trigger.to.provider}/${trigger.to.model} (${trigger.reason})`
    );
    try {
      await this.bus.dispatch(LLM_FALLBACK_CHANNEL, payload);
    } catch (error) {
      log.warn("Failed to broadcast LLM fallback trigger", error as Error);
    }
    if (trigger.sessionId) {
      try {
        await this.sessionLog.append(
          trigger.sessionId,
          LLM_FALLBACK_EVENT_TYPE,
          payload,
          ...args
        );
      } catch (error) {
        throw asHarnessError(
          error,
          `Failed to record LLM fallback for session "${trigger.sessionId}"`,
          "LlmFallbackRecordError"
        );
      }
    }
  }

  private roleSelection(
    role: LlmModelRole,
    scopes: LlmRoutingScopes
  ): LlmSelection {
    const layers: Array<LlmRoutingPolicy | undefined> = [
      scopes.global,
      scopes.agent,
      scopes.block,
    ];
    const merged: LlmRoleSelection = {};
    for (const layer of layers) {
      const entry = layer?.[role];
      if (!entry) continue;
      if (entry.provider) merged.provider = entry.provider;
      if (entry.model) merged.model = entry.model;
    }
    const fallbackDefault = this.defaults[role];
    const provider = merged.provider ?? fallbackDefault?.provider;
    if (!provider) {
      throw new HarnessError(
        `No provider is configured for the "${role}" LLM role`
      );
    }
    const model =
      merged.model ??
      fallbackDefault?.model ??
      this.providerDefaults.get(provider) ??
      this.providerModels.get(provider)?.[0];
    if (!model) {
      throw new HarnessError(
        `No model is configured for the "${role}" LLM role on provider "${provider}"`
      );
    }
    return { provider, model, role };
  }

  private classifyReason(
    error: unknown,
    override?: LlmFallbackReason
  ): LlmFallbackReason {
    if (override) return override;
    const message = error instanceof Error ? error.message.toLowerCase() : "";
    if (message.includes("rate limit") || message.includes("429")) {
      return "rate-limit";
    }
    if (
      message.includes("unavailable") ||
      message.includes("503") ||
      message.includes("timeout")
    ) {
      return "unavailable";
    }
    return "error";
  }

  private assertScope(kind: string, id: string): void {
    if (!id || typeof id !== "string") {
      throw new HarnessError(
        `A non-empty ${kind} id is required to register a routing policy`
      );
    }
  }

  private disposeTypes(): void {
    while (this.typeDisposers.length) {
      const disposer = this.typeDisposers.pop();
      if (disposer) disposer();
    }
  }

  /**
   * @description Unregister the session event types owned by the service
   * @summary Idempotent; safe to call before re-initialization or on shutdown.
   * @return {void}
   */
  dispose(): void {
    this.disposeTypes();
  }
}
