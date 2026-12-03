import "reflect-metadata";
import {
  collectPluginContributions,
  PLUGIN_API_VERSION,
  type PluginBundle,
  type PluginContext,
  type PluginContribution,
  type PluginContributionRegistry,
  type PluginDefinition,
  type PluginDisposable,
  type PluginEventBus,
} from "@decaf-ts/ui-decorators/plugin";
import type { EventBus } from "../../core/events/EventBus.js";
import {
  collectLlmProviderContributions,
  type LlmProviderContribution,
} from "../../core/llm/decorators.js";
import type {
  HarnessCapability,
  HarnessRegistry,
} from "../../core/registry/HarnessRegistry.js";
import type { BundleContext } from "../types.js";
import type { ContributionRegistry } from "./ContributionRegistry.js";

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

function stamp(
  contribution: PluginContribution,
  pluginId: string
): PluginContribution {
  return contribution.pluginId
    ? contribution
    : { ...contribution, pluginId };
}

function createPluginEventBus(bus: EventBus): EventBus & PluginEventBus {
  const subscriptions = new Map<
    string,
    Map<(payload: unknown) => void, PluginDisposable>
  >();
  const adapter = {
    register: (event: string, mode: any, handler: any, ...args: any[]) =>
      bus.register(event, mode, handler, ...args),
    dispatch: (event: string, payload: any, ...args: any[]) =>
      bus.dispatch(event, payload, ...args),
    observable: (event: string, ...args: any[]) => bus.observable(event, ...args),
    handlerCount: (event: string, ...args: any[]) =>
      bus.handlerCount(event, ...args),
    listChannels: (...args: any[]) => bus.listChannels(...args),
    modeOf: (event: string, ...args: any[]) => bus.modeOf(event, ...args),
    clear: (...args: any[]) => bus.clear(...args),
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
  };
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
  };
  return adapter as unknown as HarnessRegistry & PluginContributionRegistry;
}

export function createPluginContext(
  base: BundleContext,
  contributions: ContributionRegistry,
  pluginId: string
): PluginAwareBundleContext {
  const contributionRegistry = createContributionRegistry(contributions, pluginId);
  const registry = createHybridRegistry(base.registry, contributionRegistry);
  const bus = createPluginEventBus(base.bus);
  const services = new Map<string, unknown>();
  const registerContribution = <T>(disposer: T): T => {
    base.effect(disposer as unknown as () => void);
    return disposer;
  };
  return {
    ...base,
    pluginId,
    apiVersion: PLUGIN_API_VERSION,
    bus,
    registry,
    contributions,
    registerService<T = unknown>(key: string, service: T): PluginDisposable {
      services.set(key, service);
      const dispose = () => {
        if (services.get(key) === service) services.delete(key);
      };
      return registerContribution(dispose);
    },
    registerPanel(contribution) {
      return registerContribution(
        contributions.registerPanel(stamp(contribution, pluginId) as never, {
          pluginId,
        })
      );
    },
    registerPage(contribution) {
      return registerContribution(
        contributions.registerPage(stamp(contribution, pluginId) as never, {
          pluginId,
        })
      );
    },
    registerFlowStep(contribution) {
      return registerContribution(
        contributions.registerFlowStep(stamp(contribution, pluginId) as never, {
          pluginId,
        })
      );
    },
    registerTheme(contribution) {
      return registerContribution(
        contributions.registerTheme(stamp(contribution, pluginId) as never, {
          pluginId,
        })
      );
    },
    registerLocaleNamespace(contribution) {
      return registerContribution(
        contributions.registerLocaleNamespace(
          stamp(contribution, pluginId) as never,
          { pluginId }
        )
      );
    },
    registerLlmProvider(contribution) {
      const stamped: LlmProviderContribution = {
        ...contribution,
        ...(contribution.pluginId ? {} : { pluginId }),
      };
      const disposeProvider = base.llm.registerProvider(stamped);
      const disposeCatalog = contributions.registerLlmProvider(stamped, {
        pluginId,
      });
      return registerContribution(() => {
        disposeCatalog();
        disposeProvider();
      });
    },
  } as PluginAwareBundleContext;
}
