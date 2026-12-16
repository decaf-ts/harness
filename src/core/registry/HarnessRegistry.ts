import "reflect-metadata";
import { Service, service, type MaybeContextualArg } from "@decaf-ts/core";
import { Injectables } from "@decaf-ts/injectable-decorators";
import { withHarnessContext } from "../context";
import { asHarnessError, HarnessError } from "../../shared/errors";
import { EventBus } from "../events/EventBus";

/**
 * @description Capability keys resolvable through the {@link HarnessRegistry}
 * @summary Mirrors Cordis' `ctx.<key>` surface: consumers ask the registry for a
 * capability, never for a concrete import.
 * @const HARNESS_CAPABILITIES
 * @category Registry
 */
export const HARNESS_CAPABILITIES = [
  "tools",
  "llm",
  "sessions",
  "skills",
  "prompts",
  "agents",
] as const;

/**
 * @description A capability key resolvable through the harness registry
 * @typedef HarnessCapability
 * @category Registry
 */
export type HarnessCapability = (typeof HARNESS_CAPABILITIES)[number];

/**
 * @description Injectable key backing each capability
 * @summary The default resolution convention. A capability service registers
 * itself with `@service(<key>)`; the registry resolves it lazily through the
 * decaf injectable registry, so plugins and consumers share one instance.
 * @const HARNESS_CAPABILITY_INJECTABLE_KEYS
 * @category Registry
 */
export const HARNESS_CAPABILITY_INJECTABLE_KEYS: Record<
  HarnessCapability,
  string
> = {
  tools: "harness-tools",
  llm: "harness-llm",
  sessions: "harness-sessions",
  skills: "harness-skills",
  prompts: "harness-prompts",
  agents: "harness-agents",
};

/**
 * @description Live event published when a capability is explicitly registered
 * @const HARNESS_CAPABILITY_REGISTERED_EVENT
 * @category Registry
 */
export const HARNESS_CAPABILITY_REGISTERED_EVENT =
  "registry/capability-registered";

/**
 * @description Payload of the capability registration event
 * @interface CapabilityRegisteredPayload
 * @category Registry
 */
export interface CapabilityRegisteredPayload {
  capability: HarnessCapability;
  instance: unknown;
}

/**
 * @description Capability locator for the harness runtime
 * @summary The decaf replacement for Cordis' `ctx.<key>` service repository.
 * Each capability resolves from an explicit runtime registration first, then
 * from the injectable registry using the naming convention in
 * {@link HARNESS_CAPABILITY_INJECTABLE_KEYS}. Explicit registrations are
 * reversible effects: `register(...)` returns a disposer and publishes
 * {@link HARNESS_CAPABILITY_REGISTERED_EVENT} on the event bus.
 * @class HarnessRegistry
 * @category Registry
 * @example
 * ```typescript
 * const registry = new HarnessRegistry();
 * const sessions = registry.sessions<SessionLogService>();
 * const dispose = registry.register("llm", mockService);
 * ```
 */
@service("harness-registry")
export class HarnessRegistry extends Service {
  @service("harness-event-bus")
  protected bus!: EventBus;

  private readonly capabilities = new Map<HarnessCapability, unknown>();

  constructor() {
    super();
  }

  /**
   * @description Explicitly bind a capability to an instance
   * @summary Overrides the injectable convention for one capability. Intended
   * for plugins and tests that provide a scoped implementation.
   * @param {HarnessCapability} capability - the capability to bind.
   * @param {T} instance - the implementation.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {function(): void} an idempotent disposer that restores the prior binding.
   * @method
   * @memberOf HarnessRegistry
   */
  register<T>(
    capability: HarnessCapability,
    instance: T,
    ...args: MaybeContextualArg<any>
  ): () => void {
    const { log } = this.logCtx(withHarnessContext(args), this.register);
    if (!this.isCapability(capability)) {
      throw new HarnessError(
        `Unknown harness capability "${String(capability)}"`
      );
    }
    if (!instance) {
      throw new HarnessError(
        `Cannot register an empty implementation for capability "${capability}"`
      );
    }
    const previous = this.capabilities.get(capability);
    this.capabilities.set(capability, instance);
    log.debug(`Registered capability "${capability}"`);

    void this.bus
      .dispatch<CapabilityRegisteredPayload>(
        HARNESS_CAPABILITY_REGISTERED_EVENT,
        { capability, instance },
        ...args
      )
      .catch((error: unknown) => {
        log.error(
          `Failed to announce capability "${capability}" registration`,
          asHarnessError(
            error,
            `Failed to announce capability "${capability}" registration`,
            "CapabilityAnnouncementError"
          )
        );
      });

    let disposed = false;
    return () => {
      if (disposed) return;
      disposed = true;
      if (this.capabilities.get(capability) !== instance) return;
      if (previous) {
        this.capabilities.set(capability, previous);
      } else {
        this.capabilities.delete(capability);
      }
    };
  }

  /**
   * @description Resolve a capability implementation
   * @param {HarnessCapability} capability - the capability to resolve.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {T} the registered or injectable-backed implementation.
   * @throws {HarnessError} when the capability is unknown or not registered.
   * @method
   * @memberOf HarnessRegistry
   */
  resolve<T = Service>(
    capability: HarnessCapability,
    ...args: MaybeContextualArg<any>
  ): T {
    const { log } = this.logCtx(withHarnessContext(args), this.resolve);
    if (!this.isCapability(capability)) {
      throw new HarnessError(
        `Unknown harness capability "${String(capability)}"`
      );
    }
    const explicit = this.capabilities.get(capability);
    if (explicit) {
      log.debug(`Resolved capability "${capability}" from explicit binding`);
      return explicit as T;
    }

    const key = HARNESS_CAPABILITY_INJECTABLE_KEYS[capability];
    const resolved = Injectables.get(key);
    if (!resolved) {
      throw new HarnessError(
        `Harness capability "${capability}" is not registered; expected service "${key}" or an explicit register(...) call`
      );
    }
    log.debug(`Resolved capability "${capability}" from service "${key}"`);
    return resolved as T;
  }

  /**
   * @description Whether a capability can be resolved
   * @param {HarnessCapability} capability - the capability to inspect.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {boolean} true when an explicit or injectable implementation exists.
   * @method
   * @memberOf HarnessRegistry
   */
  has(
    capability: HarnessCapability,
    ...args: MaybeContextualArg<any>
  ): boolean {
    const { log } = this.logCtx(withHarnessContext(args), this.has);
    if (!this.isCapability(capability)) return false;
    const registered =
      this.capabilities.has(capability) ||
      !!Injectables.get(HARNESS_CAPABILITY_INJECTABLE_KEYS[capability]);
    log.debug(
      `Capability "${capability}" is ${registered ? "available" : "missing"}`
    );
    return registered;
  }

  /**
   * @description Resolve the tool registry capability
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {T} the registered tool registry service.
   * @method
   * @memberOf HarnessRegistry
   */
  tools<T = Service>(...args: MaybeContextualArg<any>): T {
    return this.resolve<T>("tools", ...args);
  }

  /**
   * @description Resolve the LLM service capability
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {T} the registered LLM service.
   * @method
   * @memberOf HarnessRegistry
   */
  llm<T = Service>(...args: MaybeContextualArg<any>): T {
    return this.resolve<T>("llm", ...args);
  }

  /**
   * @description Resolve the session log capability
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {T} the session log service.
   * @method
   * @memberOf HarnessRegistry
   */
  sessions<T = Service>(...args: MaybeContextualArg<any>): T {
    return this.resolve<T>("sessions", ...args);
  }

  /**
   * @description Resolve the skill registry capability
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {T} the skill registry service.
   * @method
   * @memberOf HarnessRegistry
   */
  skills<T = Service>(...args: MaybeContextualArg<any>): T {
    return this.resolve<T>("skills", ...args);
  }

  /**
   * @description Resolve the system prompt capability
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {T} the system prompt service.
   * @method
   * @memberOf HarnessRegistry
   */
  prompts<T = Service>(...args: MaybeContextualArg<any>): T {
    return this.resolve<T>("prompts", ...args);
  }

  /**
   * @description Resolve the agent registry capability
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {T} the agent registry service.
   * @method
   * @memberOf HarnessRegistry
   */
  agents<T = Service>(...args: MaybeContextualArg<any>): T {
    return this.resolve<T>("agents", ...args);
  }

  private isCapability(value: string): value is HarnessCapability {
    return (HARNESS_CAPABILITIES as readonly string[]).includes(value);
  }
}
