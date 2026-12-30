import "reflect-metadata";
import { Service, service, type MaybeContextualArg } from "@decaf-ts/core";
import { Injectables } from "@decaf-ts/injectable-decorators";
import { withHarnessContext } from "../context";
import { asHarnessError, HarnessError } from "../../../shared/errors";
import { EventBus } from "../events/EventBus";
import {
  assertRegistryServiceKey,
  assertReplaceableSeamKey,
  isReplaceableSeamKey,
  ReplaceableService,
  REPLACEABLE_SEAM_KEYS,
  REPLACEABLE_SEAM_SERVICE_KEYS,
  type CoreSeam,
  type CoreSeamChangeEvent,
  type ReplaceableSeamKey,
} from "./ReplaceableService";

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
 * @description Event-bus channel emitted when a service provider is added
 * @const HARNESS_SERVICE_PROVIDED_EVENT
 * @category Registry
 */
export const HARNESS_SERVICE_PROVIDED_EVENT = "registry/service-provided";
/**
 * @description Event-bus channel emitted when a service provider is withdrawn
 * @const HARNESS_SERVICE_WITHDRAWN_EVENT
 * @category Registry
 */
export const HARNESS_SERVICE_WITHDRAWN_EVENT = "registry/service-withdrawn";
/**
 * @description Event-bus channel emitted when a core seam is replaced
 * @const HARNESS_SERVICE_REPLACED_EVENT
 * @category Registry
 */
export const HARNESS_SERVICE_REPLACED_EVENT = "registry/service-replaced";
/**
 * @description Event-bus channel emitted when a core seam replacement is restored
 * @const HARNESS_SERVICE_RESTORED_EVENT
 * @category Registry
 */
export const HARNESS_SERVICE_RESTORED_EVENT = "registry/service-restored";

/**
 * @description Record of a runtime service provider registered with the registry
 * @template T The provided service value type; defaults to `unknown`.
 * @interface ServiceProviderRecord
 * @category Registry
 */
export interface ServiceProviderRecord<T = unknown> {
  readonly key: string;
  readonly value: T;
  readonly owner: string;
  readonly version?: string;
}

/**
 * @description Payload published on service registry event-bus channels
 * @interface ServiceRegistryEventPayload
 * @category Registry
 */
export interface ServiceRegistryEventPayload {
  key: string;
  owner: string;
}

/**
 * @description Kind of service registry change notification
 * @typedef ServiceChangeType
 * @category Registry
 */
export type ServiceChangeType =
  | "provided"
  | "withdrawn"
  | "replaced"
  | "restored";

/**
 * @description Notification describing a service provider or seam change
 * @interface ServiceChangeEvent
 * @category Registry
 */
export interface ServiceChangeEvent {
  type: ServiceChangeType;
  key: string;
  owner: string;
  version?: string;
}

/**
 * @description Listener invoked for every service registry change
 * @typedef ServiceChangeListener
 * @category Registry
 */
export type ServiceChangeListener = (event: ServiceChangeEvent) => void;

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
  private readonly providers = new Map<string, ServiceProviderRecord[]>();
  private readonly seams = new Map<ReplaceableSeamKey, CoreSeam<object>>();
  private readonly serviceChangeListeners = new Set<ServiceChangeListener>();

  constructor() {
    super();
  }

  /**
   * @description Registers a runtime service provider for a key
   * @summary Providers stack per key; resolution returns the most recently
   * provided value. The returned disposer withdraws only this provider and
   * notifies service-change listeners.
   * @template T The provided service implementation type.
   * @param {string} key - service key being provided.
   * @param {T} value - service implementation.
   * @param {string} owner - plugin or owner identifier recorded with the provider.
   * @param {string} [version] - optional provider version metadata.
   * @return {function(): void} idempotent disposer withdrawing the provider.
   * @method
   */
  provide<T>(
    key: string,
    value: T,
    owner: string,
    version?: string
  ): () => void {
    const serviceKey = assertRegistryServiceKey(key);
    const normalizedOwner =
      typeof owner === "string" && owner.trim().length ? owner.trim() : "unknown";
    const record: ServiceProviderRecord<T> = {
      key: serviceKey,
      value,
      owner: normalizedOwner,
      ...(typeof version === "string" && version.length ? { version } : {}),
    };
    const stack = this.providers.get(serviceKey) ?? [];
    stack.push(record as ServiceProviderRecord);
    this.providers.set(serviceKey, stack);
    this.notifyServiceChange({
      type: "provided",
      key: serviceKey,
      owner: normalizedOwner,
      ...(record.version ? { version: record.version } : {}),
    });
    let disposed = false;
    return () => {
      if (disposed) return;
      disposed = true;
      const current = this.providers.get(serviceKey) ?? [];
      const index = current.lastIndexOf(record as ServiceProviderRecord);
      if (index >= 0) current.splice(index, 1);
      if (current.length) {
        this.providers.set(serviceKey, current);
      } else {
        this.providers.delete(serviceKey);
      }
      this.notifyServiceChange({
        type: "withdrawn",
        key: serviceKey,
        owner: normalizedOwner,
        ...(record.version ? { version: record.version } : {}),
      });
    };
  }

  /**
   * @description Resolves a service by key
   * @summary Checks explicit providers first, then registered core seams, then
   * the decaf injectable registry.
   * @template T The resolved service type.
   * @param {string} key - service key to resolve.
   * @return {T} the resolved service instance.
   * @throws {HarnessError} with `ServiceUnavailableError` (503) when unavailable.
   * @method
   */
  resolveService<T>(key: string): T {
    const serviceKey = typeof key === "string" ? key.trim() : "";
    if (!serviceKey) {
      throw new HarnessError(
        'Service "" is not available',
        "ServiceUnavailableError",
        503
      );
    }
    const stack = this.providers.get(serviceKey);
    if (stack?.length) return stack[stack.length - 1].value as T;
    const seam = this.seamForServiceKey(serviceKey);
    if (seam) return seam.proxy() as T;
    const fromInjectables = Injectables.get(serviceKey);
    if (fromInjectables !== undefined && fromInjectables !== null) {
      return fromInjectables as T;
    }
    throw new HarnessError(
      `Service "${serviceKey}" is not available`,
      "ServiceUnavailableError",
      503
    );
  }

  /**
   * @description Lists the provider stack currently registered for a key
   * @param {string} key - service key to inspect.
   * @return {ReadonlyArray<ServiceProviderRecord>} shallow copy of providers.
   * @method
   */
  serviceProviders(key: string): ReadonlyArray<ServiceProviderRecord> {
    const serviceKey = typeof key === "string" ? key.trim() : "";
    if (!serviceKey) return [];
    return [...(this.providers.get(serviceKey) ?? [])];
  }

  /**
   * @description Tests whether a service key can be resolved
   * @param {string} key - service key to check.
   * @return {boolean} true when a provider, seam, or injectable backs the key.
   * @method
   */
  hasService(key: string): boolean {
    const serviceKey = typeof key === "string" ? key.trim() : "";
    if (!serviceKey) return false;
    if ((this.providers.get(serviceKey)?.length ?? 0) > 0) return true;
    if (this.seamForServiceKey(serviceKey)) return true;
    const fromInjectables = Injectables.get(serviceKey);
    return fromInjectables !== undefined && fromInjectables !== null;
  }

  /**
   * @description Defines a replaceable seam over a core capability
   * @template T The seam implementation object type.
   * @param {ReplaceableSeamKey} key - allowed seam capability key.
   * @param {T} base - default implementation when no replacement is active.
   * @return {CoreSeam<T>} the seam, existing or newly created.
   * @method
   */
  defineSeam<T extends object>(
    key: ReplaceableSeamKey,
    base: T
  ): CoreSeam<T> {
    if (!isReplaceableSeamKey(key)) {
      assertReplaceableSeamKey(key);
    }
    const existing = this.seams.get(key);
    if (existing) return existing as unknown as CoreSeam<T>;
    const seam = new ReplaceableService<T>(
      key,
      base,
      (event: CoreSeamChangeEvent) => {
        this.notifyServiceChange({
          type: event.type,
          key: event.key,
          owner: event.owner,
        });
      }
    );
    this.seams.set(key, seam as unknown as CoreSeam<object>);
    return seam;
  }

  /**
   * @description Looks up a core seam by capability or service key
   * @template T The seam implementation object type.
   * @param {string} key - seam capability key or backing service key.
   * @return {CoreSeam<T> | undefined} the matching seam, when registered.
   * @method
   */
  getSeam<T extends object>(key: string): CoreSeam<T> | undefined {
    const seam = this.seamForServiceKey(
      typeof key === "string" ? key.trim() : ""
    );
    return seam as unknown as CoreSeam<T> | undefined;
  }

  /**
   * @description Lists the core seams defined on this registry
   * @return {ReadonlyArray<ReplaceableSeamKey>} registered seam keys.
   * @method
   */
  seamKeys(): ReadonlyArray<ReplaceableSeamKey> {
    return [...this.seams.keys()];
  }

  /**
   * @description Describes the effective resolution state of every service
   * @summary Reports capability mappings, active provider stacks, seam
   * overrides, and availability for inspection surfaces.
   * @return {Array<object>} sorted service description records.
   * @method
   */
  describeServices(): Array<{
    key: string;
    capability?: HarnessCapability;
    serviceKey: string;
    available: boolean;
    source: "provider" | "seam" | "capability" | "injectable" | "none";
    owners: string[];
    overrides: Array<{
      owner: string;
      source: "provider" | "seam" | "capability";
      active: boolean;
    }>;
    providers: Array<{
      owner: string;
      version?: string;
      active: boolean;
      key: string;
    }>;
    seam?: {
      key: ReplaceableSeamKey;
      base: boolean;
      overrides: Array<{ owner: string; active: boolean }>;
    };
  }> {
    const seamEntries = (
      seam: CoreSeam<object> | undefined
    ): ReadonlyArray<{ owner: string; value: object }> => {
      const reader = seam as unknown as
        | { entries?: () => ReadonlyArray<{ owner: string; value: object }> }
        | undefined;
      return reader && typeof reader.entries === "function"
        ? reader.entries()
        : [];
    };
    const providerEntries = (
      stack: ReadonlyArray<ServiceProviderRecord> | undefined,
      key: string
    ) =>
      (stack ?? []).map((record, index, list) => ({
        owner: record.owner,
        ...(record.version ? { version: record.version } : {}),
        active: index === list.length - 1,
        key,
      }));
    const entries: Array<{
      key: string;
      capability?: HarnessCapability;
      serviceKey: string;
      available: boolean;
      source: "provider" | "seam" | "capability" | "injectable" | "none";
      owners: string[];
      overrides: Array<{
        owner: string;
        source: "provider" | "seam" | "capability";
        active: boolean;
      }>;
      providers: Array<{
        owner: string;
        version?: string;
        active: boolean;
        key: string;
      }>;
      seam?: {
        key: ReplaceableSeamKey;
        base: boolean;
        overrides: Array<{ owner: string; active: boolean }>;
      };
    }> = [];
    const capabilityKeys = new Set<string>();
    for (const capability of HARNESS_CAPABILITIES) {
      const serviceKey = HARNESS_CAPABILITY_INJECTABLE_KEYS[capability];
      capabilityKeys.add(capability);
      capabilityKeys.add(serviceKey);
      const seamKey = capability as ReplaceableSeamKey;
      const seam = this.seams.get(seamKey);
      const overrides: Array<{
        owner: string;
        source: "provider" | "seam" | "capability";
        active: boolean;
      }> = [];
      const providers = [
        ...providerEntries(this.providers.get(capability), capability),
        ...providerEntries(this.providers.get(serviceKey), serviceKey),
      ];
      for (const provider of providers) {
        overrides.push({
          owner: provider.owner,
          source: "provider",
          active: provider.active,
        });
      }
      const seamStack = seamEntries(seam);
      seamStack.forEach((entry, index) => {
        overrides.push({
          owner: entry.owner,
          source: "seam",
          active: index === seamStack.length - 1,
        });
      });
      const explicitCapability = this.capabilities.has(capability);
      if (explicitCapability) {
        overrides.push({
          owner: "explicit",
          source: "capability",
          active: true,
        });
      }
      const injectable = Injectables.get(serviceKey);
      const available = this.has(capability);
      const source: "provider" | "seam" | "capability" | "injectable" | "none" =
        explicitCapability
          ? "capability"
          : providers.length
            ? "provider"
            : seam
              ? "seam"
              : injectable !== undefined && injectable !== null
                ? "injectable"
                : "none";
      const owners = [
        ...new Set([
          ...providers.map((provider) => provider.owner),
          ...seamStack.map((entry) => entry.owner),
          ...(explicitCapability ? ["explicit"] : []),
          ...(injectable !== undefined && injectable !== null
            ? ["injectable"]
            : []),
        ]),
      ];
      entries.push({
        key: capability,
        capability,
        serviceKey,
        available,
        source,
        owners,
        overrides,
        providers,
        ...(seam
          ? {
              seam: {
                key: seamKey,
                base: true,
                overrides: seamStack.map((entry, index) => ({
                  owner: entry.owner,
                  active: index === seamStack.length - 1,
                })),
              },
            }
          : {}),
      });
    }
    for (const [key, stack] of this.providers.entries()) {
      if (capabilityKeys.has(key)) continue;
      const providers = providerEntries(stack, key);
      entries.push({
        key,
        serviceKey: key,
        available: this.hasService(key),
        source: providers.length ? "provider" : "none",
        owners: [...new Set(providers.map((provider) => provider.owner))],
        overrides: providers.map((provider) => ({
          owner: provider.owner,
          source: "provider" as const,
          active: provider.active,
        })),
        providers,
      });
    }
    return entries.sort((left, right) => left.key.localeCompare(right.key));
  }

  /**
   * @description Removes every seam definition from the registry
   * @return {void}
   * @method
   */
  clearSeams(): void {
    this.seams.clear();
  }

  /**
   * @description Replaces a defined core seam with a plugin implementation
   * @template T The replacement implementation object type.
   * @param {string} key - allowed seam capability or service key.
   * @param {T} next - replacement implementation object.
   * @param {string} owner - plugin identifier recorded with the replacement.
   * @return {function(): void} idempotent disposer restoring the previous seam value.
   * @throws {HarnessError} when the seam is not registered.
   * @method
   */
  replaceSeam<T extends object>(
    key: string,
    next: T,
    owner: string
  ): () => void {
    const seamKey = assertReplaceableSeamKey(key);
    const seam = this.seams.get(seamKey);
    if (!seam) {
      throw new HarnessError(
        `Core seam "${seamKey}" is not registered`,
        "SeamUnavailableError",
        503
      );
    }
    return seam.replace(next, owner);
  }

  private seamForServiceKey(key: string): CoreSeam<object> | undefined {
    if (!key) return undefined;
    if (isReplaceableSeamKey(key)) return this.seams.get(key);
    for (const seamKey of REPLACEABLE_SEAM_KEYS) {
      if (REPLACEABLE_SEAM_SERVICE_KEYS[seamKey] === key) {
        return this.seams.get(seamKey);
      }
    }
    return undefined;
  }

  /**
   * @description Subscribes to service registry change notifications
   * @param {ServiceChangeListener} listener - callback for provider/seam changes.
   * @return {function(): void} idempotent disposer removing the listener.
   * @method
   */
  onServiceChange(listener: ServiceChangeListener): () => void {
    this.serviceChangeListeners.add(listener);
    let disposed = false;
    return () => {
      if (disposed) return;
      disposed = true;
      this.serviceChangeListeners.delete(listener);
    };
  }

  private notifyServiceChange(event: ServiceChangeEvent): void {
    for (const listener of [...this.serviceChangeListeners]) {
      try {
        listener(event);
      } catch {
        // Service-change observers must not break provisioning.
      }
    }
    const channel =
      event.type === "provided"
        ? HARNESS_SERVICE_PROVIDED_EVENT
        : event.type === "withdrawn"
          ? HARNESS_SERVICE_WITHDRAWN_EVENT
          : event.type === "replaced"
            ? HARNESS_SERVICE_REPLACED_EVENT
            : HARNESS_SERVICE_RESTORED_EVENT;
    const payload: ServiceRegistryEventPayload = {
      key: event.key,
      owner: event.owner,
    };
    try {
      if (this.bus) {
        void this.bus.dispatch(channel, payload).catch(() => undefined);
      }
    } catch {
      // The event bus is optional for isolated registry use.
    }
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

    if (isReplaceableSeamKey(capability)) {
      const seam = this.seams.get(capability);
      if (seam) {
        log.debug(`Resolved capability "${capability}" from core seam`);
        return seam.proxy() as T;
      }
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
      (isReplaceableSeamKey(capability) && this.seams.has(capability)) ||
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
