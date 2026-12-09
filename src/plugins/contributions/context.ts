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
import type { EventBus } from "../../core/events/EventBus";
import {
  collectLlmProviderContributions,
  type LlmProviderContribution,
} from "../../core/llm/decorators";
import { AI_CONTRIBUTION_KINDS } from "../../core/ai/models";
import type {
  HarnessCapability,
  HarnessRegistry,
} from "../../core/registry/HarnessRegistry";
import type { BundleContext } from "../types";
import type { ContributionRegistry } from "./ContributionRegistry";
import { HarnessError } from "../../core/errors";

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
export type PluginAwareBundleContext = BundleContext & PluginContext;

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

export function isPluginDefinition(value: unknown): value is PluginDefinition {
  return (
    isRecord(value) &&
    typeof value.id === "string" &&
    value.id.length > 0 &&
    typeof value.setup === "function"
  );
}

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
  if (Array.isArray(namespace.bundles)) {
    for (const entry of namespace.bundles) push(entry);
  } else {
    push(namespace.default);
    for (const [key, value] of Object.entries(namespace)) {
      if (key === "default" || key === "__esModule") continue;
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
      `Plugin "${pluginId}" may only dispatch or observe its own channel namespace (plugin:${pluginId}/*)`,
      "PluginChannelError",
      403
    );
  }
}

/**
 * @description Per-plugin view of the shared event bus
 * @summary `dispatch`, `observable`, and `emit` are confined to the plugin's
 * own namespace (`plugin:<id>`, `plugin:<id>/*`, and the `.`/`/` separator
 * variants); any other channel throws `PluginChannelError` before reaching the
 * shared bus. The returned bus no longer exposes `clear()`, so a plugin cannot
 * wipe another plugin's or the harness's subscriptions. Subscriptions made with
 * `on()` are tracked per plugin and disposed with it.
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
    register: (event: string, mode: any, handler: any, ...args: any[]) =>
      bus.register(event, mode, handler, ...args),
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
  contributionRegistry: PluginContributionRegistry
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
 * access.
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
  pluginId: string
): PluginAwareBundleContext {
  const contributionRegistry = createContributionRegistry(contributions, pluginId);
  const registry = createHybridRegistry(base.registry, contributionRegistry);
  const bus = createPluginEventBus(base.bus, pluginId);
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
  ]);
  const services = new Map<string, unknown>();
  const collectEffect = <T>(disposer: T): T => {
    base.effect(disposer as unknown as () => void);
    return disposer;
  };
  return {
    ...base,
    pluginId,
    apiVersion: PLUGIN_API_VERSION,
    kinds,
    bus,
    registry,
    plugins: restrictPluginLoader(base.plugins),
    contributions: contributionRegistry as unknown as ContributionRegistry,
    registerContribution(contribution) {
      return collectEffect(
        contributions.register(stamp(contribution, pluginId), { pluginId })
      );
    },
    registerService<T = unknown>(key: string, service: T): PluginDisposable {
      services.set(key, service);
      const dispose = () => {
        if (services.get(key) === service) services.delete(key);
      };
      return collectEffect(dispose);
    },
    registerPanel(contribution) {
      return collectEffect(
        contributions.registerPanel(stamp(contribution, pluginId) as never, {
          pluginId,
        })
      );
    },
    registerPage(contribution) {
      return collectEffect(
        contributions.registerPage(stamp(contribution, pluginId) as never, {
          pluginId,
        })
      );
    },
    registerFlowStep(contribution) {
      return collectEffect(
        contributions.registerFlowStep(stamp(contribution, pluginId) as never, {
          pluginId,
        })
      );
    },
    registerTheme(contribution) {
      return collectEffect(
        contributions.registerTheme(stamp(contribution, pluginId) as never, {
          pluginId,
        })
      );
    },
    registerLocaleNamespace(contribution) {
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
    registerLlmProvider(contribution) {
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
  } as PluginAwareBundleContext;
}
