import "reflect-metadata";
import {
  collectPluginContributions,
  PLUGIN_API_VERSION,
  type AnyPluginContribution,
  type GeneratorContribution,
  type PluginBundle,
  type PluginContext,
  type PluginContribution,
  type PluginContributionRegistry,
  type PluginDefinition,
  type PluginDisposable,
  type PluginEventBus,
} from "@decaf-ts/ui-decorators/plugin";
import { createGenericKindRegistry } from "@decaf-ts/integrations/plugins/sdk";
import { Service } from "@decaf-ts/core";
import type { EventBus } from "../../core/events/EventBus";
import {
  collectLlmProviderContributions,
  type LlmProviderContribution,
} from "../../../shared/llm/decorators";
import { AI_CONTRIBUTION_KINDS } from "../../core/ai/models";
import type {
  HarnessCapability,
  HarnessRegistry,
} from "../../core/registry/HarnessRegistry";
import type {
  BundleContext,
  BundleServices,
  EffectDisposer,
  PluginSurfaceMetadata,
} from "../types";
import {
  isServiceIsolated,
  PluginServiceScope,
  serviceIsolationError,
} from "../scope";
import {
  assertPluginServiceKey,
  assertReplaceableSeamKey,
  createDelegatingProxy,
  type CoreSeam,
  type ReplaceableSeamKey,
} from "../../core/registry/ReplaceableService";
import type { CommandRegistry } from "../commands/CommandRegistry";
import type {
  ContributionRegistry,
  PluginSurfaceEntry,
} from "./ContributionRegistry";
import { HarnessError } from "../../../shared/errors";

/**
 * @description Bundle context enriched with the plugin contribution surface
 * @summary The per-plugin `register(ctx)` contract: the shared
 * {@link BundleContext} services plus the contribution registry, ownership
 * identity (`pluginId`/`apiVersion`), the namespaced event bus, and the
 * stamped `registerPanel`/`registerPage`/`registerFlowStep`/`registerTheme`/
 * `registerLocaleNamespace`/`registerLlmProvider` helpers produced by
 * {@link createPluginContext}. At runtime the `contributions` field is always
 * the plugin-scoped wrapper built by {@link createContributionRegistry}, never
 * the raw shared {@link ContributionRegistry}: every contribution it registers
 * is stamped with the loader's `pluginId`, so a plugin cannot attribute
 * contributions to another plugin or mutate the shared catalog directly.
 * @typedef PluginAwareBundleContext
 * @category Plugins
 */
export type PluginAwareBundleContext = BundleContext &
  PluginContext & {
    readonly services: BundleServices;
    extend(
      overrides: Partial<BundleContext> & Record<string, unknown>
    ): BundleContext;
    isolate(keys: readonly string[]): BundleContext;
    resolve<T = unknown>(key: string): T;
    require<T = unknown>(key: string): T;
  };

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

function dedupe(contributions: PluginContribution[]): PluginContribution[] {
  const byKey = new Map<string, PluginContribution>();
  for (const contribution of contributions) {
    byKey.set(`${contribution.kind}:${contribution.id}`, contribution);
  }
  return [...byKey.values()];
}

function scanClass(value: unknown): PluginContribution[] {
  if (typeof value !== "function" || !value.prototype) return [];
  try {
    return collectPluginContributions(value as never);
  } catch {
    return [];
  }
}

function contributionsOf(value: unknown): PluginContribution[] {
  const direct = scanClass(value);
  if (direct.length) return direct;
  if (!isRecord(value)) return [];
  const nested: PluginContribution[] = [];
  for (const entry of Object.values(value)) {
    nested.push(...scanClass(entry));
  }
  return nested;
}

/**
 * @description Collect the contributions declared anywhere in a loaded module.
 * @summary Scans every exported value of an ES module namespace for decaf
 * contribution metadata and returns the deduplicated contribution list, so a
 * plugin bundle can be discovered without a hand-maintained registry.
 * @param {Object} namespace - the imported module namespace object.
 * @return {PluginContribution[]} deduplicated contributions, in discovery order.
 * @function collectModuleContributions
 * @category Plugins
 */
export function collectModuleContributions(
  namespace: Readonly<Record<string, unknown>>
): PluginContribution[] {
  const collected: PluginContribution[] = [];
  for (const [key, value] of Object.entries(namespace)) {
    if (key === "__esModule") continue;
    collected.push(...contributionsOf(value));
  }
  return dedupe(collected);
}

function llmProvidersOf(value: unknown): LlmProviderContribution[] {
  if (typeof value !== "function" || !value.prototype) return [];
  try {
    return collectLlmProviderContributions(value as never);
  } catch {
    return [];
  }
}

/**
 * @description Collect the LLM-provider contributions declared in a module.
 * @summary Scans exported values for `@llmProvider` metadata and keys the
 * results by contribution id, so a later declaration replaces an earlier one
 * with the same id.
 * @param {Object} namespace - the imported module namespace object.
 * @return {LlmProviderContribution[]} unique provider contributions keyed by id.
 * @function collectModuleLlmProviders
 * @category Plugins
 */
export function collectModuleLlmProviders(
  namespace: Readonly<Record<string, unknown>>
): LlmProviderContribution[] {
  const byId = new Map<string, LlmProviderContribution>();
  for (const [key, value] of Object.entries(namespace)) {
    if (key === "__esModule") continue;
    for (const contribution of llmProvidersOf(value)) {
      byId.set(contribution.id, contribution);
    }
  }
  return [...byId.values()];
}

/**
 * @description Narrow a value to a plugin definition.
 * @summary A plugin definition is an object carrying a non-empty string `id`
 * and a `setup` function.
 * @param {unknown} value - value to test.
 * @return {boolean} `true` when `value` is a {@link PluginDefinition}.
 * @function isPluginDefinition
 * @category Plugins
 */
export function isPluginDefinition(value: unknown): value is PluginDefinition {
  return (
    isRecord(value) &&
    typeof value.id === "string" &&
    value.id.length > 0 &&
    typeof value.setup === "function"
  );
}

/**
 * @description Collect unique plugin definitions from a loaded module.
 * @summary Scans exported values, keeps the first {@link PluginDefinition} seen
 * for each object identity, and skips the ES-module marker.
 * @param {Object} namespace - the imported module namespace object.
 * @return {PluginDefinition[]} the module's plugin definitions, deduplicated.
 * @function collectPluginDefinitions
 * @category Plugins
 */
export function collectPluginDefinitions(
  namespace: Readonly<Record<string, unknown>>
): PluginDefinition[] {
  const definitions: PluginDefinition[] = [];
  const seen = new Set<PluginDefinition>();
  for (const [key, value] of Object.entries(namespace)) {
    if (key === "__esModule") continue;
    if (isPluginDefinition(value) && !seen.has(value)) {
      seen.add(value);
      definitions.push(value);
    }
  }
  return definitions;
}

/**
 * @description Collect plugin bundles from a loaded module.
 * @summary Prefers an exported `bundles` array when present; otherwise treats
 * the module's `default` export and named exports as candidate bundles. A value
 * is accepted as a bundle when it carries a string `name` and a `register`
 * function.
 * @param {Object} namespace - the imported module namespace object.
 * @return {PluginBundle[]} the module's plugin bundles.
 * @function collectPluginBundles
 * @category Plugins
 */
export function collectPluginBundles(
  namespace: Readonly<Record<string, unknown>>
): PluginBundle[] {
  const bundles: PluginBundle[] = [];
  const push = (value: unknown) => {
    if (!isRecord(value)) return;
    if (typeof value.name === "string" && typeof value.register === "function") {
      bundles.push(value as unknown as PluginBundle);
    }
  };
  const containers = [
    namespace,
    isRecord(namespace.default) ? namespace.default : undefined,
    isRecord(namespace["module.exports"])
      ? namespace["module.exports"]
      : undefined,
  ].filter((entry): entry is Record<string, unknown> => isRecord(entry));
  const listContainer = containers.find((entry) =>
    Array.isArray(entry.bundles)
  );
  if (listContainer) {
    for (const entry of listContainer.bundles as unknown[]) push(entry);
  } else {
    push(namespace.default);
    for (const [key, value] of Object.entries(namespace)) {
      if (
        key === "default" ||
        key === "__esModule" ||
        key === "module.exports"
      ) {
        continue;
      }
      push(value);
    }
  }
  return bundles;
}

/**
 * @description Force a contribution to the loader's plugin identity
 * @summary The loader-supplied `pluginId` always wins over any `pluginId`
 * carried on the contribution object, so a plugin cannot attribute a
 * contribution to another plugin. {@link ContributionRegistry} then rejects a
 * mismatched declared identity with `ContributionOwnershipError`.
 * @param {AnyPluginContribution} contribution - the contribution to stamp.
 * @param {string} pluginId - the plugin being activated.
 * @return {AnyPluginContribution} a copy carrying the loader plugin id.
 * @function stamp
 * @category Plugins
 */
function stamp(
  contribution: AnyPluginContribution,
  pluginId: string
): AnyPluginContribution {
  return { ...contribution, pluginId };
}

function pluginOwnedChannel(channel: string, pluginId: string): boolean {
  if (typeof channel !== "string" || !channel.length) return false;
  return (
    channel === `plugin:${pluginId}` ||
    channel.startsWith(`plugin:${pluginId}/`) ||
    channel.startsWith(`plugin:${pluginId}:`) ||
    channel.startsWith(`plugin:${pluginId}.`) ||
    channel === `plugin.${pluginId}` ||
    channel.startsWith(`plugin.${pluginId}/`) ||
    channel.startsWith(`plugin.${pluginId}:`) ||
    channel.startsWith(`plugin.${pluginId}.`) ||
    channel === `plugin/${pluginId}` ||
    channel.startsWith(`plugin/${pluginId}/`) ||
    channel.startsWith(`plugin/${pluginId}:`) ||
    channel.startsWith(`plugin/${pluginId}.`)
  );
}

function assertPluginChannel(channel: string, pluginId: string): void {
  if (!pluginOwnedChannel(channel, pluginId)) {
    throw new HarnessError(
      `Plugin "${pluginId}" may only dispatch, emit, or observe its own channel namespace (plugin:${pluginId}/*); register/on may subscribe to any channel`,
      "PluginChannelError",
      403
    );
  }
}

/**
 * @description Per-plugin view of the shared event bus
 * @summary `dispatch`, `emit`, and `observable` are confined to the plugin's
 * own namespace (`plugin:<id>`, `plugin:<id>/*`, and the `.`/`/` separator
 * variants); any other channel throws `PluginChannelError` before reaching the
 * shared bus. `register` and `on` may subscribe to any live channel so plugins
 * can observe harness events; every subscription is tracked and disposed with
 * the plugin. The returned bus no longer exposes `clear()`, so a plugin cannot
 * wipe another plugin's or the harness's subscriptions.
 * @param {EventBus} bus - the shared harness event bus.
 * @param {string} pluginId - the plugin being activated.
 * @return {PluginEventBus} the namespaced bus view.
 * @function createPluginEventBus
 * @category Plugins
 */
function createPluginEventBus(
  bus: EventBus,
  pluginId: string
): EventBus & PluginEventBus {
  const subscriptions = new Map<
    string,
    Map<(payload: unknown) => void, PluginDisposable>
  >();
  const adapter = {
    register: (event: string, mode: any, handler: any, ...args: any[]) => {
      const forwarded = [...args];
      if (surfaceMetadata(forwarded[forwarded.length - 1])) forwarded.pop();
      return bus.register(event, mode, handler, ...forwarded);
    },
    dispatch: (event: string, payload: any, ...args: any[]) => {
      assertPluginChannel(event, pluginId);
      return bus.dispatch(event, payload, ...args);
    },
    observable: (event: string, ...args: any[]) => {
      assertPluginChannel(event, pluginId);
      return bus.observable(event, ...args);
    },
    handlerCount: (event: string, ...args: any[]) =>
      bus.handlerCount(event, ...args),
    listChannels: (...args: any[]) => bus.listChannels(...args),
    modeOf: (event: string, ...args: any[]) => bus.modeOf(event, ...args),
    on<T = unknown>(
      channel: string,
      handler: (payload: T) => void
    ): PluginDisposable {
      const wrapped = (payload: T) => handler(payload);
      const dispose = bus.register(channel, "emit", wrapped as never);
      const byHandler =
        subscriptions.get(channel) ??
        new Map<(payload: unknown) => void, PluginDisposable>();
      byHandler.set(handler as (payload: unknown) => void, dispose);
      subscriptions.set(channel, byHandler);
      let disposed = false;
      return () => {
        if (disposed) return;
        disposed = true;
        dispose();
        byHandler.delete(handler as (payload: unknown) => void);
        if (byHandler.size === 0) subscriptions.delete(channel);
      };
    },
    off<T = unknown>(channel: string, handler: (payload: T) => void): void {
      subscriptions
        .get(channel)
        ?.get(handler as (payload: unknown) => void)?.();
    },
    emit<T = unknown>(channel: string, payload: T): void {
      assertPluginChannel(channel, pluginId);
      void bus.dispatch(channel, payload).catch(() => undefined);
    },
  };
  return adapter as unknown as EventBus & PluginEventBus;
}

function createContributionRegistry(
  contributions: ContributionRegistry,
  pluginId: string
): PluginContributionRegistry {
  return {
    register: (contribution) =>
      contributions.register(stamp(contribution, pluginId), { pluginId }),
    registerPanel: (contribution) =>
      contributions.registerPanel(stamp(contribution, pluginId) as never, {
        pluginId,
      }),
    registerPage: (contribution) =>
      contributions.registerPage(stamp(contribution, pluginId) as never, {
        pluginId,
      }),
    registerFlowStep: (contribution) =>
      contributions.registerFlowStep(stamp(contribution, pluginId) as never, {
        pluginId,
      }),
    registerTheme: (contribution) =>
      contributions.registerTheme(stamp(contribution, pluginId) as never, {
        pluginId,
      }),
    registerLocaleNamespace: (contribution) =>
      contributions.registerLocaleNamespace(
        stamp(contribution, pluginId) as never,
        { pluginId }
      ),
    registerGenerator: (contribution) =>
      contributions.registerGenerator(stamp(contribution, pluginId) as never, {
        pluginId,
      }),
  };
}

/**
 * @description Restrict a plugin's view of the plugin loader
 * @summary Wraps the live `PluginLoaderService` so plugin code cannot reach
 * the loader's raw registry access. Reading either `contributionRegistry` or
 * `contributions` throws `PluginCapabilityError` (403) before the shared
 * catalog is exposed; every other member is read through and functions are
 * bound to the real loader so its methods keep working. The result is the
 * `ctx.plugins` value a plugin receives from {@link createPluginContext}.
 * @param {PluginLoaderService} loader - the live loader, or undefined when
 * the harness booted without plugin management.
 * @return {PluginLoaderService} the loader view with raw registry access
 * blocked, or the original value when no loader is present.
 * @function restrictPluginLoader
 * @category Plugins
 */
function restrictPluginLoader(
  loader: BundleContext["plugins"]
): BundleContext["plugins"] {
  if (!loader) return loader;
  return new Proxy(loader, {
    get(target, property) {
      if (property === "contributionRegistry" || property === "contributions") {
        throw new HarnessError(
          "Plugin code cannot access the shared contribution registry",
          "PluginCapabilityError",
          403
        );
      }
      const value = Reflect.get(target, property, target);
      return typeof value === "function" ? value.bind(target) : value;
    },
  });
}

function createHybridRegistry(
  registry: HarnessRegistry,
  contributionRegistry: PluginContributionRegistry,
  pluginId?: string
): HarnessRegistry & PluginContributionRegistry {
  const adapter = {
    register: (first: unknown, second?: unknown, ...rest: any[]) => {
      if (typeof first === "string") {
        return (registry.register as any)(
          first as HarnessCapability,
          second,
          ...rest
        );
      }
      return contributionRegistry.register(first as never);
    },
    resolve: (...args: any[]) => (registry.resolve as any)(...args),
    has: (...args: any[]) => (registry.has as any)(...args),
    provide: (key: string, value: unknown, owner?: string, version?: string) => {
      const serviceKey = assertPluginServiceKey(key);
      return registry.provide(
        serviceKey,
        value,
        pluginId ??
          (typeof owner === "string" && owner.trim() ? owner.trim() : "unknown"),
        version
      );
    },
    resolveService: (...args: any[]) =>
      registry.resolveService(...(args as [any])),
    serviceProviders: (...args: any[]) =>
      registry.serviceProviders(...(args as [any])),
    hasService: (...args: any[]) => registry.hasService(...(args as [any])),
    onServiceChange: (...args: any[]) =>
      registry.onServiceChange(...(args as [any])),
    defineSeam: (...args: any[]) =>
      (registry.defineSeam as any)(...args),
    getSeam: (...args: any[]) => (registry.getSeam as any)(...args),
    replaceSeam: (...args: any[]) =>
      (registry.replaceSeam as any)(...args),
    seamKeys: () => registry.seamKeys(),
    tools: (...args: any[]) => (registry.tools as any)(...args),
    llm: (...args: any[]) => (registry.llm as any)(...args),
    sessions: (...args: any[]) => (registry.sessions as any)(...args),
    skills: (...args: any[]) => (registry.skills as any)(...args),
    prompts: (...args: any[]) => (registry.prompts as any)(...args),
    agents: (...args: any[]) => (registry.agents as any)(...args),
    registerPanel: contributionRegistry.registerPanel,
    registerPage: contributionRegistry.registerPage,
    registerFlowStep: contributionRegistry.registerFlowStep,
    registerTheme: contributionRegistry.registerTheme,
    registerLocaleNamespace: contributionRegistry.registerLocaleNamespace,
    registerGenerator: contributionRegistry.registerGenerator,
  };
  return adapter as unknown as HarnessRegistry & PluginContributionRegistry;
}

function text(value: unknown): string | undefined {
  return typeof value === "string" && value.trim().length ? value : undefined;
}

function nameOf(value: unknown, fallback: string): string {
  const candidate = value as { name?: unknown; id?: unknown } | undefined;
  return text(candidate?.name) ?? text(candidate?.id) ?? fallback;
}

const SURFACE_METADATA_KEYS = new Set([
  "description",
  "label",
  "location",
  "order",
  "version",
]);

function surfaceMetadata(value: unknown): PluginSurfaceMetadata | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return undefined;
  }
  if (Object.getPrototypeOf(value) !== Object.prototype) return undefined;
  const keys = Object.keys(value);
  if (!keys.length) return undefined;
  return keys.every((key) => SURFACE_METADATA_KEYS.has(key))
    ? (value as PluginSurfaceMetadata)
    : undefined;
}

function lastSurfaceMetadata(args: unknown[]): PluginSurfaceMetadata | undefined {
  return args.length ? surfaceMetadata(args[args.length - 1]) : undefined;
}

function describeRegistration(
  value: unknown,
  surface: string,
  id: string,
  location?: string,
  type?: string
): PluginSurfaceEntry {
  const record = (value ?? {}) as Record<string, unknown>;
  return {
    surface,
    id,
    label: nameOf(value, id),
    ...(text(record["description"])
      ? { description: text(record["description"]) as string }
      : {}),
    ...(location ? { location } : {}),
    type: type ?? surface,
  };
}

function recordMethods<T extends object>(
  target: T,
  methods: Record<
    string,
    (...args: any[]) => PluginSurfaceEntry | undefined
  >,
  record: (entry: PluginSurfaceEntry) => void
): T {
  return new Proxy(target, {
    get(obj, property) {
      if (typeof property === "string" && methods[property]) {
        const describe = methods[property];
        return (...args: any[]) => {
          const result = (
            Reflect.get(obj, property, obj) as (...a: any[]) => any
          ).apply(obj, args);
          try {
            const entry = describe(...args);
            if (entry) record(entry);
          } catch {
            void 0;
          }
          return result;
        };
      }
      const value = Reflect.get(obj, property, obj);
      return typeof value === "function" ? value.bind(obj) : value;
    },
  }) as T;
}

/**
 * @description Build the isolated bundle context for one plugin
 * @summary Wraps the shared {@link BundleContext} so every registration,
 * event, and LLM provider is stamped with `pluginId`. Event dispatch is
 * namespaced (see {@link createPluginEventBus}), contributions are registered
 * with their owning plugin id, and every disposable the plugin creates is
 * forwarded to the base `effect` so disabling the plugin unwinds it. The
 * returned `contributions` is the plugin-scoped wrapper built by
 * {@link createContributionRegistry} (stamping `pluginId` on every entry),
 * never the raw shared {@link ContributionRegistry}; `plugins` is the
 * {@link restrictPluginLoader} view that blocks the loader's raw registry
 * access. `control` is a fail-closed proxy exposing only `registerSurface`,
 * `unregisterSurface`, `hasSurface` and `listSurfaces` of the live
 * `harness-control` service; any other property raises `ControlCapabilityError`
 * (403) and a missing service raises it with status 503.
 * @param {BundleContext} base - the fully populated harness context.
 * @param {ContributionRegistry} contributions - the shared contribution catalog.
 * @param {string} pluginId - the plugin being activated.
 * @return {PluginAwareBundleContext} the plugin-scoped context.
 * @function createPluginContext
 * @category Plugins
 */
export function createPluginContext(
  base: BundleContext,
  contributions: ContributionRegistry,
  pluginId: string,
  commands?: CommandRegistry
): PluginAwareBundleContext {
  const contributionRegistry = createContributionRegistry(contributions, pluginId);
  const registry = createHybridRegistry(
    base.registry,
    contributionRegistry,
    pluginId
  );
  const kinds = createGenericKindRegistry();
  kinds.registerMany([
    {
      kind: AI_CONTRIBUTION_KINDS.modelProvider,
      base: false,
      description: "An AI model provider contribution",
    },
    {
      kind: AI_CONTRIBUTION_KINDS.agentRunner,
      base: false,
      description: "An AI agent runner contribution",
    },
    {
      kind: AI_CONTRIBUTION_KINDS.usageWidget,
      base: false,
      description: "An AI usage/cost widget contribution",
    },
    {
      kind: "evalGrader",
      base: false,
      description: "An eval grader contribution",
    },
    {
      kind: "evalDatasetProvider",
      base: false,
      description: "An eval dataset provider contribution",
    },
  ]);
  const rootScope = new PluginServiceScope(base.registry);
  const fallbackServices = new Map<string, unknown>();
  const localFallbackProvide = (key: string, service: unknown): (() => void) => {
    fallbackServices.set(key, service);
    return () => {
      if (fallbackServices.get(key) === service) fallbackServices.delete(key);
    };
  };
  const collectEffect = <T>(disposer: T): T => {
    base.effect(disposer as unknown as EffectDisposer);
    return disposer;
  };
  const recordSurface = (entry: PluginSurfaceEntry): void => {
    collectEffect(
      contributions.registerSurface({ ...entry, pluginId }, { pluginId })
    );
  };
  const recordServiceSurface = (
    key: string,
    metadata: PluginSurfaceMetadata = {},
    type = "service"
  ): void => {
    const description = text(metadata.description);
    recordSurface({
      surface: "service",
      id: key,
      label: text(metadata.label) ?? key,
      ...(description ? { description } : {}),
      location: text(metadata.location) ?? key,
      type,
      ...(typeof metadata.order === "number" ? { order: metadata.order } : {}),
    });
  };
  const provideService = <T = unknown>(
    key: string,
    service: T,
    metadata: PluginSurfaceMetadata = {}
  ): PluginDisposable => {
    const serviceKey = assertPluginServiceKey(key);
    const baseRegistry = base.registry as unknown as Partial<HarnessRegistry>;
    const dispose =
      typeof baseRegistry?.provide === "function"
        ? baseRegistry.provide(serviceKey, service, pluginId, metadata.version)
        : localFallbackProvide(serviceKey, service);
    recordServiceSurface(serviceKey, metadata);
    return collectEffect(dispose);
  };
  const replaceSeam = <T extends object>(
    seamKey: string,
    impl: T
  ): PluginDisposable => {
    const key = assertReplaceableSeamKey(seamKey);
    const baseRegistry = base.registry as unknown as
      | Partial<HarnessRegistry>
      | undefined;
    const existing =
      typeof baseRegistry?.getSeam === "function"
        ? baseRegistry.getSeam<T>(key)
        : undefined;
    let seam: CoreSeam<T>;
    if (existing) {
      seam = existing;
    } else {
      const baseValue = (base as unknown as Record<string, unknown>)[key];
      if (
        baseValue === null ||
        baseValue === undefined ||
        (typeof baseValue !== "object" && typeof baseValue !== "function")
      ) {
        throw new HarnessError(
          `Core seam "${key}" is not available`,
          "SeamUnavailableError",
          503
        );
      }
      if (typeof baseRegistry?.defineSeam !== "function") {
        throw new HarnessError(
          `Core seam "${key}" is not registered for replacement`,
          "SeamUnavailableError",
          503
        );
      }
      seam = baseRegistry.defineSeam(key, baseValue as T);
    }
    const dispose = seam.replace(impl, pluginId);
    recordServiceSurface(key, {}, "service-seam");
    return collectEffect(dispose);
  };
  const seamProxy = <T extends object>(
    key: ReplaceableSeamKey
  ): T | undefined => {
    const baseRegistry = base.registry as unknown as
      | Partial<HarnessRegistry>
      | undefined;
    if (typeof baseRegistry?.getSeam !== "function") return undefined;
    const seam = baseRegistry.getSeam<T>(key);
    return seam ? seam.proxy() : undefined;
  };
  const rootHolder: { current?: PluginAwareBundleContext } = {};
  const rootServices: BundleServices = {
    provide: provideService,
    resolve: <T = unknown>(key: string) => rootScope.resolve<T>(key),
    require: <T = unknown>(key: string) => rootScope.resolve<T>(key),
    replace: replaceSeam,
  };
  const buildScopedContext = (
    parentContext: BundleContext,
    childScope: PluginServiceScope,
    overrides: Partial<BundleContext> & Record<string, unknown> = {}
  ): BundleContext => {
    const bindings = childScope.bindings as Map<string, unknown>;
    const localStacks = new Map<
      string,
      Array<{ value: unknown; hadPrevious: boolean; previous?: unknown }>
    >();
    const scopedServices: BundleServices = {
      provide: <T = unknown>(
        key: string,
        value: T,
        metadata: PluginSurfaceMetadata = {}
      ) => {
        const normalizedKey = assertPluginServiceKey(key);
        const stack = localStacks.get(normalizedKey) ?? [];
        const hadPrevious = bindings.has(normalizedKey);
        const previous = hadPrevious ? bindings.get(normalizedKey) : undefined;
        const entry = { value, hadPrevious, previous };
        stack.push(entry);
        localStacks.set(normalizedKey, stack);
        bindings.set(normalizedKey, value);
        recordServiceSurface(normalizedKey, metadata);
        let disposed = false;
        return collectEffect(() => {
          if (disposed) return;
          disposed = true;
          const currentStack = localStacks.get(normalizedKey);
          if (!currentStack) return;
          const index = currentStack.lastIndexOf(entry);
          if (index >= 0) currentStack.splice(index, 1);
          if (currentStack.length) {
            bindings.set(
              normalizedKey,
              currentStack[currentStack.length - 1].value
            );
          } else {
            localStacks.delete(normalizedKey);
            if (entry.hadPrevious) bindings.set(normalizedKey, entry.previous);
            else bindings.delete(normalizedKey);
          }
        });
      },
      resolve: <T = unknown>(key: string) => childScope.resolve<T>(key),
      require: <T = unknown>(key: string) => childScope.resolve<T>(key),
      replace: replaceSeam,
    };
    const target: Record<string, unknown> = Object.create(parentContext);
    Object.defineProperties(target, {
      services: {
        value: scopedServices,
        enumerable: true,
        configurable: true,
      },
      extend: {
        value: (
          nextOverrides: Partial<BundleContext> & Record<string, unknown>
        ) =>
          buildScopedContext(
            childContext,
            childScope.extend(nextOverrides ?? {}) as PluginServiceScope,
            nextOverrides
          ),
        enumerable: true,
        configurable: true,
      },
      isolate: {
        value: (keys: readonly string[]) =>
          buildScopedContext(
            childContext,
            childScope.isolate(keys ?? []) as PluginServiceScope,
            {}
          ),
        enumerable: true,
        configurable: true,
      },
      resolve: {
        value: <T = unknown>(key: string) => childScope.resolve<T>(key),
        enumerable: true,
        configurable: true,
      },
      require: {
        value: <T = unknown>(key: string) => childScope.resolve<T>(key),
        enumerable: true,
        configurable: true,
      },
      registerService: {
        value: (
          key: string,
          service: unknown,
          metadata: PluginSurfaceMetadata = {}
        ) => scopedServices.provide(key, service, metadata),
        enumerable: true,
        configurable: true,
      },
      effect: {
        value: parentContext.effect,
        enumerable: true,
        configurable: true,
      },
    });
    const reserved = new Set([
      "services",
      "extend",
      "isolate",
      "resolve",
      "require",
      "registerService",
      "effect",
      "pluginId",
      "apiVersion",
    ]);
    for (const [key, value] of Object.entries(overrides ?? {})) {
      if (reserved.has(key)) continue;
      Object.defineProperty(target, key, {
        value,
        enumerable: true,
        configurable: true,
        writable: true,
      });
    }
    const childContext = new Proxy(target as unknown as BundleContext, {
      get(obj, property, receiver) {
        if (
          typeof property === "string" &&
          isServiceIsolated(childScope, property)
        ) {
          throw serviceIsolationError(property);
        }
        return Reflect.get(obj, property, receiver);
      },
    });
    return childContext;
  };
  const bus = recordMethods(
    createPluginEventBus(base.bus, pluginId),
    {
      register: (
        event: unknown,
        mode: unknown,
        _handler: unknown,
        ...args: unknown[]
      ) => {
        const id = typeof event === "string" && event ? event : "event";
        const metadata = lastSurfaceMetadata(args);
        const description = text(metadata?.description);
        return {
          surface: "event-handler",
          id: `${id}:${typeof mode === "string" ? mode : "emit"}`,
          label: text(metadata?.label) ?? id,
          ...(description ? { description } : {}),
          location: text(metadata?.location) ?? id,
          type: "event-handler",
          ...(typeof metadata?.order === "number"
            ? { order: metadata.order }
            : {}),
        };
      },
    },
    recordSurface
  );
  const toolsSource = createDelegatingProxy<typeof base.tools>(
    () => seamProxy<typeof base.tools>("tools") ?? base.tools
  );
  let toolsView: typeof base.tools | undefined;
  const toolsForContext = (): typeof base.tools => {
    if (!toolsView) {
      toolsView = recordMethods(
        toolsSource,
      {
        register: (tool: unknown) => {
          const id = nameOf(tool, "tool");
          return describeRegistration(tool, "tool", id, id, "tool");
        },
      },
        recordSurface
      );
    }
    return toolsView;
  };
  const skills = new Proxy(base.skills, {
    get(obj, property) {
      if (property === "registerProvider") {
        return (provider: any, ...args: any[]) => {
          const dispose = (
            Reflect.get(obj, property, obj) as (...a: any[]) => () => void
          ).apply(obj, [provider, ...args]);
          const providerId = nameOf(provider, "skill");
          const providerRecord = (provider ?? {}) as Record<string, unknown>;
          const disposers: Array<() => void> = [];
          const add = (entry: PluginSurfaceEntry): void => {
            try {
              const record = contributions.registerSurface(
                { ...entry, pluginId },
                { pluginId }
              );
              base.effect(record);
              disposers.push(record);
            } catch {
              void 0;
            }
          };
          add({
            surface: "skill",
            id: providerId,
            label: providerId,
            ...(text(providerRecord["description"])
              ? { description: text(providerRecord["description"]) as string }
              : {}),
            location: providerId,
            type: "skill-provider",
          });
          let active = true;
          if (provider && typeof provider.discover === "function") {
            Promise.resolve()
              .then(() => provider.discover())
              .then((candidates: unknown) => {
                if (!active) return;
                const list = Array.isArray(candidates) ? candidates : [];
                for (const candidate of list) {
                  const record = (candidate ?? {}) as Record<string, unknown>;
                  const name = text(record["name"]);
                  if (!name) continue;
                  add({
                    surface: "skill",
                    id: name,
                    label: name,
                    ...(text(record["description"])
                      ? { description: text(record["description"]) as string }
                      : {}),
                    location: name,
                    type: "skill",
                    ...(typeof record["rank"] === "number"
                      ? { order: record["rank"] as number }
                      : {}),
                    data: { provider: providerId },
                  });
                }
              })
              .catch(() => undefined);
          }
          let disposed = false;
          return () => {
            if (disposed) return;
            disposed = true;
            active = false;
            for (const record of disposers.splice(0)) record();
            dispose();
          };
        };
      }
      const value = Reflect.get(obj, property, obj);
      return typeof value === "function" ? value.bind(obj) : value;
    },
  }) as typeof base.skills;
  const promptsSource = createDelegatingProxy<typeof base.prompts>(
    () => seamProxy<typeof base.prompts>("prompts") ?? base.prompts
  );
  let promptsView: typeof base.prompts | undefined;
  const promptsForContext = (): typeof base.prompts => {
    if (!promptsView) {
      promptsView = recordMethods(
        promptsSource,
      {
        section: (section: unknown) => {
          const id = text((section as { name?: unknown })?.name) ?? "section";
          return describeRegistration(
            section,
            "prompt",
            id,
            `section:${id}`,
            "prompt-section"
          );
        },
        addContext: (context: unknown) => {
          const id = text((context as { name?: unknown })?.name) ?? "context";
          return describeRegistration(
            context,
            "prompt",
            id,
            `context:${id}`,
            "prompt-context"
          );
        },
        variable: (name: unknown) => {
          const id = typeof name === "string" && name ? name : "variable";
          return {
            surface: "prompt",
            id,
            label: id,
            location: `variable:${id}`,
            type: "prompt-variable",
          };
        },
      },
        recordSurface
      );
    }
    return promptsView;
  };
  const liveSeamValue = <T extends object>(
    key: ReplaceableSeamKey,
    fallback: T | undefined
  ): T | undefined =>
    fallback === undefined || fallback === null
      ? fallback
      : createDelegatingProxy<T>(() => seamProxy<T>(key) ?? fallback);
  const llmValue = liveSeamValue("llm", base.llm);
  const sessionsValue = liveSeamValue("sessions", base.sessions);
  const agentsValue = liveSeamValue("agents", base.agents);
  const controlSurfaceProxy = new Proxy({}, {
    get(_target, property) {
      if (
        typeof property === "string" &&
        !["registerSurface", "unregisterSurface", "hasSurface", "listSurfaces"].includes(property)
      ) {
        if (property === "then") return undefined;
        throw new HarnessError(
          `Control surface "${property}" is not exposed`,
          "ControlCapabilityError",
          403
        );
      }
      let hub: any;
      try {
        hub = Service.get<any>("harness-control");
      } catch {
        throw new HarnessError(
          "Control surface is not available",
          "ControlCapabilityError",
          503
        );
      }
      if (!hub || typeof hub !== "object") {
        throw new HarnessError(
          "Control surface is not available",
          "ControlCapabilityError",
          503
        );
      }
      const value = Reflect.get(hub, property);
      return typeof value === "function" ? value.bind(hub) : value;
    },
  });
  const rootTarget = {
    ...base,
    pluginId,
    control: controlSurfaceProxy,
    apiVersion: PLUGIN_API_VERSION,
    kinds,
    bus,
    skills,
    registry,
    plugins: restrictPluginLoader(base.plugins),
    contributions: contributionRegistry as unknown as ContributionRegistry,
    services: rootServices,
    extend(
      overrides: Partial<BundleContext> & Record<string, unknown>
    ): BundleContext {
      return buildScopedContext(
        rootHolder.current!,
        rootScope.extend(overrides ?? {}) as PluginServiceScope,
        overrides
      );
    },
    isolate(keys: readonly string[]): BundleContext {
      return buildScopedContext(
        rootContext,
        rootScope.isolate(keys ?? []) as PluginServiceScope,
        {}
      );
    },
    resolve<T = unknown>(key: string): T {
      return rootScope.resolve<T>(key);
    },
    require<T = unknown>(key: string): T {
      return rootScope.resolve<T>(key);
    },
    registerModel(model: any, options?: { always?: boolean }) {
      const dispose = base.registerModel(model, options);
      collectEffect(dispose);
      const id = nameOf(model, "model");
      recordSurface(
        describeRegistration(model, "model", id, `${id} REST routes`, "model")
      );
      return dispose;
    },
    ...(typeof base.registerController === "function"
      ? {
          registerController(
            controller: any,
            options?: { always?: boolean }
          ) {
            const dispose = base.registerController!(controller, options);
            collectEffect(dispose);
            const id = nameOf(controller, "controller");
            recordSurface(
              describeRegistration(controller, "controller", id, id, "controller")
            );
            return dispose;
          },
        }
      : {}),
    ...(typeof base.registerRoute === "function"
      ? {
          registerRoute(route: any) {
            const dispose = base.registerRoute!(route);
            collectEffect(dispose);
            const methods = Array.isArray(route?.method)
              ? route.method.join("|")
              : (route?.method ?? "GET");
            const path = text(route?.path) ?? "route";
            const id = `${String(methods).toUpperCase()} ${path}`;
            recordSurface({
              surface: "route",
              id,
              label: path,
              ...(text(route?.description)
                ? { description: text(route?.description) as string }
                : {}),
              location: path,
              type: "route",
            });
            return dispose;
          },
        }
      : {}),
    registerContribution(contribution: any) {
      return collectEffect(
        contributions.register(stamp(contribution, pluginId), { pluginId })
      );
    },
    ...(commands
      ? {
          registerCommand(registration: {
            id: string;
            run: (execution: any) => unknown | Promise<unknown>;
          }) {
            return collectEffect(
              commands.register(registration, { pluginId })
            );
          },
        }
      : {}),
    registerService<T = unknown>(
      key: string,
      service: T,
      metadata: PluginSurfaceMetadata = {}
    ): PluginDisposable {
      return provideService(key, service, metadata);
    },
    registerPanel(contribution: any) {
      return collectEffect(
        contributions.registerPanel(stamp(contribution, pluginId) as never, {
          pluginId,
        })
      );
    },
    registerPage(contribution: any) {
      return collectEffect(
        contributions.registerPage(stamp(contribution, pluginId) as never, {
          pluginId,
        })
      );
    },
    registerFlowStep(contribution: any) {
      return collectEffect(
        contributions.registerFlowStep(stamp(contribution, pluginId) as never, {
          pluginId,
        })
      );
    },
    registerTheme(contribution: any) {
      return collectEffect(
        contributions.registerTheme(stamp(contribution, pluginId) as never, {
          pluginId,
        })
      );
    },
    registerLocaleNamespace(contribution: any) {
      return collectEffect(
        contributions.registerLocaleNamespace(
          stamp(contribution, pluginId) as never,
          { pluginId }
        )
      );
    },
    registerGenerator(contribution: GeneratorContribution) {
      return collectEffect(
        contributions.registerGenerator(stamp(contribution, pluginId) as never, {
          pluginId,
        })
      );
    },
    registerLlmProvider(contribution: any) {
      const stamped: LlmProviderContribution = {
        ...contribution,
        pluginId,
      };
      const disposeProvider = base.llm.registerProvider(stamped);
      const disposeCatalog = contributions.registerLlmProvider(stamped, {
        pluginId,
      });
      return collectEffect(() => {
        disposeCatalog();
        disposeProvider();
      });
    },
  } as unknown as Record<string, unknown>;
  Object.defineProperties(rootTarget, {
    tools: {
      get: () => toolsForContext(),
      enumerable: true,
      configurable: true,
    },
    prompts: {
      get: () => promptsForContext(),
      enumerable: true,
      configurable: true,
    },
    llm: {
      get: () => llmValue,
      enumerable: true,
      configurable: true,
    },
    sessions: {
      get: () => sessionsValue,
      enumerable: true,
      configurable: true,
    },
    agents: {
      get: () => agentsValue,
      enumerable: true,
      configurable: true,
    },
  });
  const rootContext = new Proxy(
    rootTarget as unknown as PluginAwareBundleContext,
    {
      get(obj, property, receiver) {
        if (
          typeof property === "string" &&
          isServiceIsolated(rootScope, property)
        ) {
          throw serviceIsolationError(property);
        }
        return Reflect.get(obj, property, receiver);
      },
    }
  );
  rootHolder.current = rootContext;
  return rootContext;
}
