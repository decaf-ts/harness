import type { MaybeContextualArg } from "@decaf-ts/core";
import { HarnessError } from "../../../shared/errors";
import type { EventBus } from "../../core/events/EventBus";
import type { SystemPromptService } from "../../core/prompt/SystemPromptService";
import type { HarnessRegistry } from "../../core/registry/HarnessRegistry";
import type { SkillRegistryService } from "../../core/skills/SkillRegistryService";
import type { ToolRegistry } from "../../core/tools/ToolRegistry";
import { harnessEnvSnapshot } from "../../core/config";
import type { CommandRegistry } from "../commands/CommandRegistry";
import type { ContributionRegistry } from "../contributions/ContributionRegistry";
import type { PluginLoaderService } from "../PluginLoaderService";
import type {
  MountedOwnerRoute,
  PluginHttpRegistry,
} from "../PluginHttpRegistry";
import type { PluginStatus } from "../types";
import { redactHarnessConfig, redactHarnessStrings } from "./redaction";
import {
  boundInspectorValue,
  INSPECTOR_MAX_ITEMS,
  INSPECTOR_PROVIDER_IDS,
  type InspectorProvider,
  type InspectorProviderDescriptor,
  type InspectorProviderId,
  type InspectorQuery,
  type InspectorQueryDetail,
} from "./types";

/**
 * @description Runtime services injected into the built-in inspector providers
 * @interface InspectorProviderDependencies
 * @category Plugins
 */
export interface InspectorProviderDependencies {
  registry: HarnessRegistry;
  bus: EventBus;
  tools: ToolRegistry;
  skills: SkillRegistryService;
  prompts: SystemPromptService;
  plugins?: PluginLoaderService;
  pluginHttp?: PluginHttpRegistry;
  contributions?: ContributionRegistry;
  commands?: CommandRegistry;
  environment?: unknown;
}

function asRecord(value: unknown): Record<string, any> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, any>)
    : {};
}

function nonEmpty(value: unknown): string | undefined {
  return typeof value === "string" && value.trim().length
    ? value.trim()
    : undefined;
}

function compact(record: Record<string, unknown>): Record<string, unknown> {
  const output: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(record)) {
    if (value !== undefined) output[key] = value;
  }
  return output;
}

function matchesId(
  queryId: string | undefined,
  candidates: ReadonlyArray<unknown>
): boolean {
  if (!queryId) return true;
  return candidates.some(
    (candidate) => typeof candidate === "string" && candidate === queryId
  );
}

function normalizeQueryId(query: InspectorQuery): string | undefined {
  return typeof query.id === "string" && query.id.trim().length
    ? query.id.trim()
    : undefined;
}

function normalizeDetail(query: InspectorQuery): InspectorQueryDetail {
  return query.detail === "full" ? "full" : "summary";
}

function boundedList<T>(
  items: T[]
): { items: T[]; count: number; truncated: boolean } {
  return {
    items: items.slice(0, INSPECTOR_MAX_ITEMS),
    count: items.length,
    truncated: items.length > INSPECTOR_MAX_ITEMS,
  };
}

function buildEffectTree(effects: PluginStatus["effects"]): {
  total: number;
  groups: Array<{
    group: string;
    count: number;
    effects: Array<{ label?: string; count: number }>;
  }>;
} {
  const groups = new Map<
    string,
    {
      group: string;
      count: number;
      effects: Array<{ label?: string; count: number }>;
    }
  >();
  let total = 0;
  for (const effect of effects ?? []) {
    const group = effect.group ?? "ungrouped";
    let bucket = groups.get(group);
    if (!bucket) {
      bucket = { group, count: 0, effects: [] };
      groups.set(group, bucket);
    }
    bucket.count += effect.count;
    total += effect.count;
    bucket.effects.push({
      ...(effect.label ? { label: effect.label } : {}),
      count: effect.count,
    });
  }
  return { total, groups: [...groups.values()] };
}

function createServicesProvider(
  deps: InspectorProviderDependencies
): InspectorProvider {
  const description =
    "List service and capability keys with provider owners, seam/provider overrides, and availability.";
  return {
    id: "services",
    description,
    describe(): InspectorProviderDescriptor {
      return { id: "services", description, filters: ["id", "detail"] };
    },
    async query(query: InspectorQuery): Promise<unknown> {
      const queryId = normalizeQueryId(query);
      const detail = normalizeDetail(query);
      const entries = deps.registry.describeServices();
      const filtered = entries.filter((entry) =>
        matchesId(queryId, [
          entry.key,
          entry.serviceKey,
          entry.capability,
          ...entry.owners,
        ])
      );
      const bounded = boundedList(filtered);
      const items = bounded.items.map((entry) => {
        const base = {
          key: entry.key,
          ...(entry.capability ? { capability: entry.capability } : {}),
          serviceKey: entry.serviceKey,
          available: entry.available,
          source: entry.source,
          owners: [...entry.owners],
          overrides: entry.overrides.map((override) => ({ ...override })),
        };
        if (detail === "full") {
          return compact({
            ...base,
            providers: entry.providers.map((provider) => ({ ...provider })),
            ...(entry.seam ? { seam: { ...entry.seam } } : {}),
          });
        }
        return compact({
          ...base,
          providerCount: entry.providers.length,
          ...(entry.seam
            ? {
                seam: {
                  key: entry.seam.key,
                  base: entry.seam.base,
                  overrideCount: entry.seam.overrides.length,
                },
              }
            : {}),
        });
      });
      return {
        provider: "services",
        ...(queryId ? { id: queryId } : {}),
        detail,
        count: bounded.count,
        truncated: bounded.truncated,
        items,
      };
    },
  };
}

function createEventsProvider(
  deps: InspectorProviderDependencies
): InspectorProvider {
  const description =
    "List bound event channels with dispatch modes and listener counts; payloads and secrets are never included.";
  return {
    id: "events",
    description,
    describe(): InspectorProviderDescriptor {
      return { id: "events", description, filters: ["id", "detail"] };
    },
    async query(
      query: InspectorQuery,
      ...ctxArgs: MaybeContextualArg<any>[]
    ): Promise<unknown> {
      const queryId = normalizeQueryId(query);
      const detail = normalizeDetail(query);
      const channels = deps.bus.listChannels(...ctxArgs) ?? [];
      const filtered = channels.filter((channel) =>
        matchesId(queryId, [channel.event])
      );
      const bounded = boundedList(filtered);
      return {
        provider: "events",
        ...(queryId ? { id: queryId } : {}),
        detail,
        count: bounded.count,
        truncated: bounded.truncated,
        items: bounded.items.map((channel) => ({
          event: channel.event,
          mode: channel.mode,
          handlers: channel.handlers,
        })),
      };
    },
  };
}

function createPluginsProvider(
  deps: InspectorProviderDependencies
): InspectorProvider {
  const description =
    "Inspect plugin lifecycle state, capabilities, dependencies, effects, unwind failures, owned routes and contributions, and declared config metadata.";
  return {
    id: "plugins",
    description,
    describe(): InspectorProviderDescriptor {
      return { id: "plugins", description, filters: ["id", "detail"] };
    },
    async query(
      query: InspectorQuery,
      ...ctxArgs: MaybeContextualArg<any>[]
    ): Promise<unknown> {
      const queryId = normalizeQueryId(query);
      const detail = normalizeDetail(query);
      if (!deps.plugins) {
        return {
          provider: "plugins",
          ...(queryId ? { id: queryId } : {}),
          detail,
          available: false,
          count: 0,
          truncated: false,
          items: [],
        };
      }
      const statuses = await deps.plugins.status(...ctxArgs);
      const filtered = statuses.filter((plugin) =>
        matchesId(queryId, [plugin.name, plugin.id])
      );
      const bounded = boundedList(filtered);
      const allRoutes =
        deps.pluginHttp &&
        typeof deps.pluginHttp.describeRoutes === "function"
          ? deps.pluginHttp.describeRoutes()
          : [];
      const items = bounded.items.map((plugin) => {
        const manifest =
          typeof deps.plugins?.manifestFor === "function"
            ? deps.plugins.manifestFor(plugin.name) ??
              deps.plugins.manifestFor(plugin.id)
            : undefined;
        const capabilities =
          plugin.capabilities ?? manifest?.capabilities ?? [];
        const dependsOn = plugin.dependsOn ?? manifest?.dependsOn;
        const inject = plugin.inject ?? manifest?.inject;
        const rawCurrent =
          typeof deps.plugins?.currentConfig === "function"
            ? deps.plugins.currentConfig(plugin.name)
            : undefined;
        const rawOverride =
          typeof deps.plugins?.configOverride === "function"
            ? deps.plugins.configOverride(plugin.name)
            : undefined;
        const hasConfigValues =
          rawCurrent !== undefined &&
          (manifest?.config !== undefined ||
            (rawOverride !== undefined &&
              Object.keys(rawOverride).length > 0) ||
            Object.keys(rawCurrent).length > 0);
        const ownedRoutes = allRoutes.filter(
          (route: MountedOwnerRoute) =>
            route.owner === plugin.name || route.owner === plugin.id
        );
        const modelRoutes = ownedRoutes.filter(
          (route) => route.surface === "model"
        );
        const controllerRoutes = ownedRoutes.filter(
          (route) => route.surface === "controller"
        );
        const effects = plugin.effects ?? [];
        const base = compact({
          name: plugin.name,
          id: plugin.id,
          version: plugin.version,
          enabled: plugin.enabled,
          state: plugin.state,
          trustModel: plugin.trustModel,
          loadingMode: plugin.loadingMode,
          compatibility: plugin.compatibility,
          capabilities: [...capabilities],
          dependsOn: dependsOn ? { ...dependsOn } : {},
          inject:
            inject === undefined
              ? undefined
              : Array.isArray(inject)
                ? [...inject]
                : { ...inject },
          configCurrent: hasConfigValues
            ? redactHarnessConfig(rawCurrent)
            : undefined,
          effects: effects.map((effect) => ({ ...effect })),
          effectsTree: buildEffectTree(effects),
          unwindErrors: (plugin.unwindErrors ?? []).map((error) => ({
            ...error,
          })),
          requiresRestart: plugin.requiresRestart === true,
          restartReason: plugin.restartReason,
          error: plugin.error,
          missingDependencies: [...(plugin.missingDependencies ?? [])],
          missingServices: [...(plugin.missingServices ?? [])],
          routes: ownedRoutes.map((route) => ({ ...route })),
          models: modelRoutes.map((route) => ({ ...route })),
          controllers: controllerRoutes.map((route) => ({ ...route })),
        });
        if (detail !== "full") return base;
        const surfaces =
          deps.contributions &&
          typeof deps.contributions.surfaces === "function"
            ? deps.contributions.surfaces(plugin.id)
            : [];
        const rawConfig = manifest?.config;
        const schema = rawConfig?.schema ?? null;
        const defaults = rawConfig?.defaults
          ? redactHarnessConfig(rawConfig.defaults)
          : {};
        const volatile = rawConfig?.volatile
          ? [...rawConfig.volatile]
          : [];
        const manifestMeta = manifest
          ? compact({
              bundles: [...manifest.bundles],
              apiVersion: manifest.apiVersion,
              id: manifest.id,
              capabilities: manifest.capabilities
                ? [...manifest.capabilities]
                : undefined,
              dependsOn: manifest.dependsOn
                ? { ...manifest.dependsOn }
                : undefined,
              inject:
                manifest.inject === undefined
                  ? undefined
                  : Array.isArray(manifest.inject)
                    ? [...manifest.inject]
                    : { ...manifest.inject },
              entry: manifest.entry,
              compatibility: manifest.compatibility
                ? { ...manifest.compatibility }
                : undefined,
              config: rawConfig
                ? {
                    ...(schema !== null ? { schema } : {}),
                    ...(rawConfig.defaults ? { defaults } : {}),
                    ...(rawConfig.volatile ? { volatile } : {}),
                  }
                : undefined,
            })
          : null;
        return compact({
          ...base,
          bundles: [...plugin.bundles],
          manifest: manifestMeta,
          config: rawConfig
            ? {
                ...(schema !== null ? { schema } : {}),
                ...(rawConfig.defaults ? { defaults } : {}),
                ...(rawConfig.volatile ? { volatile } : {}),
              }
            : null,
          configSchema: schema,
          configDefaults: defaults,
          configVolatile: volatile,
          surfaces: surfaces.map((surface) => ({
            ...surface,
            ...(surface.data !== undefined
              ? { data: redactHarnessConfig(surface.data) }
              : {}),
          })),
        });
      });
      return {
        provider: "plugins",
        ...(queryId ? { id: queryId } : {}),
        detail,
        count: bounded.count,
        truncated: bounded.truncated,
        items,
      };
    },
  };
}

function createToolsProvider(
  deps: InspectorProviderDependencies
): InspectorProvider {
  const description =
    "List registered tools; full detail includes each model-facing JSON parameter schema.";
  return {
    id: "tools",
    description,
    describe(): InspectorProviderDescriptor {
      return { id: "tools", description, filters: ["id", "detail"] };
    },
    async query(
      query: InspectorQuery,
      ...ctxArgs: MaybeContextualArg<any>[]
    ): Promise<unknown> {
      const queryId = normalizeQueryId(query);
      const detail = normalizeDetail(query);
      const definitions = deps.tools.list(...ctxArgs) ?? [];
      const filtered = definitions.filter((definition) =>
        matchesId(queryId, [definition.name])
      );
      const bounded = boundedList(filtered);
      return {
        provider: "tools",
        ...(queryId ? { id: queryId } : {}),
        detail,
        count: bounded.count,
        truncated: bounded.truncated,
        items: bounded.items.map((definition) =>
          detail === "full"
            ? compact({
                name: definition.name,
                description: definition.description,
                requiresApproval: definition.requiresApproval === true,
                parameters: definition.parameters,
              })
            : compact({
                name: definition.name,
                description: definition.description,
                requiresApproval: definition.requiresApproval === true,
                hasParameters: Boolean(definition.parameters),
              })
        ),
      };
    },
  };
}

function createSkillsProvider(
  deps: InspectorProviderDependencies
): InspectorProvider {
  const description =
    "List the merged skill catalog with summary metadata; full detail adds resolved provider paths.";
  return {
    id: "skills",
    description,
    describe(): InspectorProviderDescriptor {
      return { id: "skills", description, filters: ["id", "detail"] };
    },
    async query(
      query: InspectorQuery,
      ...ctxArgs: MaybeContextualArg<any>[]
    ): Promise<unknown> {
      const queryId = normalizeQueryId(query);
      const detail = normalizeDetail(query);
      const catalog = await deps.skills.catalog(...ctxArgs);
      const filtered = catalog.filter((skill) => matchesId(queryId, [skill.name]));
      const bounded = boundedList(filtered);
      return {
        provider: "skills",
        ...(queryId ? { id: queryId } : {}),
        detail,
        count: bounded.count,
        truncated: bounded.truncated,
        items: bounded.items.map((skill) =>
          detail === "full"
            ? compact({
                name: skill.name,
                description: skill.description,
                source: skill.source,
                path: skill.path,
              })
            : {
                name: skill.name,
                description: skill.description,
                source: skill.source,
              }
        ),
      };
    },
  };
}

function createPromptsProvider(
  deps: InspectorProviderDependencies
): InspectorProvider {
  const description =
    "List registered prompt sections in render order without evaluating prompt text.";
  return {
    id: "prompts",
    description,
    describe(): InspectorProviderDescriptor {
      return { id: "prompts", description, filters: ["id", "detail"] };
    },
    async query(
      query: InspectorQuery,
      ...ctxArgs: MaybeContextualArg<any>[]
    ): Promise<unknown> {
      const queryId = normalizeQueryId(query);
      const detail = normalizeDetail(query);
      const sections = deps.prompts.listSections(...ctxArgs) ?? [];
      const filtered = sections.filter((section) =>
        matchesId(queryId, [section.name])
      );
      const bounded = boundedList(filtered);
      return {
        provider: "prompts",
        ...(queryId ? { id: queryId } : {}),
        detail,
        count: bounded.count,
        truncated: bounded.truncated,
        items: bounded.items.map((section) => ({
          name: section.name,
          order: section.order,
        })),
      };
    },
  };
}

function createRoutesProvider(
  deps: InspectorProviderDependencies
): InspectorProvider {
  const description =
    "List live plugin HTTP routes and mounted model/controller routes with owner, method, path, enabled state, and surface.";
  return {
    id: "routes",
    description,
    describe(): InspectorProviderDescriptor {
      return { id: "routes", description, filters: ["id", "detail"] };
    },
    async query(query: InspectorQuery): Promise<unknown> {
      const queryId = normalizeQueryId(query);
      const detail = normalizeDetail(query);
      const routes =
        deps.pluginHttp &&
        typeof deps.pluginHttp.describeRoutes === "function"
          ? deps.pluginHttp.describeRoutes()
          : [];
      const filtered = routes.filter((route) =>
        matchesId(queryId, [
          route.owner,
          route.path,
          `${route.method} ${route.path}`,
          `${route.method.toUpperCase()} ${route.path}`,
        ])
      );
      const bounded = boundedList(filtered);
      return {
        provider: "routes",
        ...(queryId ? { id: queryId } : {}),
        detail,
        count: bounded.count,
        truncated: bounded.truncated,
        items: bounded.items.map((route) => ({
          owner: route.owner,
          method: route.method,
          path: route.path,
          enabled: route.enabled,
          surface: route.surface,
        })),
      };
    },
  };
}

function createConfigProvider(
  deps: InspectorProviderDependencies
): InspectorProvider {
  const description =
    "Return the redacted effective harness config, or a plugin's declared config schema/defaults/volatile keys when queried by plugin id.";
  return {
    id: "config",
    description,
    describe(): InspectorProviderDescriptor {
      return { id: "config", description, filters: ["id", "detail"] };
    },
    async query(
      query: InspectorQuery,
      ...ctxArgs: MaybeContextualArg<any>[]
    ): Promise<unknown> {
      const queryId = normalizeQueryId(query);
      const detail = normalizeDetail(query);
      if (!queryId) {
        const restart =
          typeof deps.plugins?.restartStatus === "function"
            ? deps.plugins.restartStatus()
            : undefined;
        return {
          provider: "config",
          detail,
          config: redactHarnessConfig(
            deps.environment === undefined ? harnessEnvSnapshot() : deps.environment
          ),
          ...(restart?.requiresRestart
            ? {
                requiresRestart: true,
                ...(restart.restartReason
                  ? { restartReason: restart.restartReason }
                  : {}),
              }
            : {}),
        };
      }
      const statuses = deps.plugins
        ? await deps.plugins.status(...ctxArgs)
        : [];
      const status = statuses.find(
        (entry) => entry.name === queryId || entry.id === queryId
      );
      if (!status) {
        return {
          provider: "config",
          id: queryId,
          detail,
          found: false,
          plugin: null,
          available: false,
          schema: null,
          defaults: null,
          volatile: [],
        };
      }
      const manifest =
        typeof deps.plugins?.manifestFor === "function"
          ? deps.plugins.manifestFor(status.name) ??
            deps.plugins.manifestFor(status.id)
          : undefined;
      const rawOverride =
        typeof deps.plugins?.configOverride === "function"
          ? deps.plugins.configOverride(status.name)
          : undefined;
      const hasOverride =
        rawOverride !== undefined && Object.keys(rawOverride).length > 0;
      const current =
        (hasOverride || manifest?.config !== undefined) &&
        typeof deps.plugins?.currentConfig === "function"
          ? redactHarnessConfig(deps.plugins.currentConfig(status.name))
          : undefined;
      const rawConfig = manifest?.config;
      if (!rawConfig) {
        return {
          provider: "config",
          id: queryId,
          detail,
          found: true,
          plugin: { name: status.name, id: status.id },
          available: false,
          schema: null,
          defaults: null,
          volatile: [],
          ...(current !== undefined ? { current } : {}),
        };
      }
      const schema = rawConfig.schema ?? null;
      const defaults = rawConfig.defaults
        ? redactHarnessConfig(rawConfig.defaults)
        : {};
      const volatile = rawConfig.volatile ? [...rawConfig.volatile] : [];
      return {
        provider: "config",
        id: queryId,
        detail,
        found: true,
        plugin: { name: status.name, id: status.id },
        available: true,
        schema,
        defaults,
        volatile,
        ...(current !== undefined ? { current } : {}),
      };
    },
  };
}

function createApiProvider(
  deps: InspectorProviderDependencies
): InspectorProvider {
  const description =
    "Return the generated API surface catalog: tools, prompts, skills, commands, and contributions with schemas or signatures where available.";
  return {
    id: "api",
    description,
    describe(): InspectorProviderDescriptor {
      return { id: "api", description, filters: ["id", "detail"] };
    },
    async query(
      query: InspectorQuery,
      ...ctxArgs: MaybeContextualArg<any>[]
    ): Promise<unknown> {
      const queryId = normalizeQueryId(query);
      const detail = normalizeDetail(query);
      const definitions = deps.tools.list(...ctxArgs) ?? [];
      const toolItems = boundedList(
        definitions.filter((definition) =>
          matchesId(queryId, [definition.name])
        )
      );
      const catalog = await deps.skills.catalog(...ctxArgs);
      const skillItems = boundedList(
        catalog.filter((skill) => matchesId(queryId, [skill.name]))
      );
      const sections = deps.prompts.listSections(...ctxArgs) ?? [];
      const promptItems = boundedList(
        sections.filter((section) => matchesId(queryId, [section.name]))
      );
      const contributionList =
        deps.contributions &&
        typeof deps.contributions.contributions === "function"
          ? deps.contributions.contributions()
          : [];
      const commandMap = new Map<string, Record<string, unknown>>();
      for (const contribution of contributionList) {
        const record = asRecord(contribution);
        if (record.kind !== "command") continue;
        const id = nonEmpty(record.id);
        if (!id) continue;
        const data = asRecord(record.data);
        const pluginId = nonEmpty(record.pluginId);
        const key = `${pluginId ?? ""}\u0000${id}`;
        commandMap.set(
          key,
          compact({
            id,
            pluginId,
            label: nonEmpty(record.label) ?? nonEmpty(data.label) ?? `/${id}`,
            title: nonEmpty(record.title) ?? nonEmpty(data.title),
            description:
              nonEmpty(record.description) ?? nonEmpty(data.description),
            category: nonEmpty(data.category),
            icon: nonEmpty(data.icon),
            shortcut: nonEmpty(data.shortcut),
            handler: nonEmpty(data.handler),
            available:
              typeof deps.commands?.has === "function"
                ? deps.commands.has(id, pluginId)
                : false,
            source: detail === "full" ? "contribution" : undefined,
          })
        );
      }
      if (typeof deps.commands?.entries === "function") {
        for (const handler of deps.commands.entries()) {
          const key = `${handler.pluginId ?? ""}\u0000${handler.id}`;
          if (commandMap.has(key)) continue;
          commandMap.set(
            key,
            compact({
              id: handler.id,
              pluginId: handler.pluginId,
              label: `/${handler.id}`,
              available:
                typeof deps.commands.has === "function"
                  ? deps.commands.has(handler.id, handler.pluginId)
                  : true,
              source: detail === "full" ? "handler" : undefined,
            })
          );
        }
      }
      const commandItems = boundedList(
        [...commandMap.values()].filter((command) =>
          matchesId(queryId, [command.id, command.pluginId, command.label])
        )
      );
      const contributionItems = boundedList(
        contributionList
          .map((contribution) => {
            const record = asRecord(contribution);
            const data = asRecord(record.data);
            const kind = nonEmpty(record.kind) ?? "";
            const id = nonEmpty(record.id) ?? "";
            const pluginId = nonEmpty(record.pluginId);
            const signature =
              nonEmpty(record.signature) ??
              nonEmpty(data.signature) ??
              nonEmpty(record.handler) ??
              nonEmpty(data.handler);
            const parameters =
              record.parameters ??
              data.parameters ??
              record.schema ??
              data.schema;
            return compact({
              kind,
              id,
              pluginId,
              title: nonEmpty(record.title) ?? nonEmpty(data.title),
              label: nonEmpty(record.label) ?? nonEmpty(data.label),
              description:
                nonEmpty(record.description) ?? nonEmpty(data.description),
              order:
                typeof record.order === "number" ? record.order : undefined,
              location:
                nonEmpty(record.location) ?? nonEmpty(data.location),
              ...(detail === "full"
                ? {
                    signature,
                    parameters: redactHarnessConfig(parameters),
                    data: redactHarnessConfig(record.data),
                  }
                : {}),
            });
          })
          .map((contribution) => redactHarnessConfig(contribution) as Record<string, unknown>)
          .filter((contribution) =>
            matchesId(queryId, [contribution.id, contribution.pluginId])
          )
      );
      return {
        provider: "api",
        ...(queryId ? { id: queryId } : {}),
        detail,
        counts: {
          tools: toolItems.count,
          skills: skillItems.count,
          prompts: promptItems.count,
          commands: commandItems.count,
          contributions: contributionItems.count,
        },
        truncated:
          toolItems.truncated ||
          skillItems.truncated ||
          promptItems.truncated ||
          commandItems.truncated ||
          contributionItems.truncated,
        tools: toolItems.items.map((definition) =>
          detail === "full"
            ? compact({
                name: definition.name,
                description: definition.description,
                requiresApproval: definition.requiresApproval === true,
                parameters: definition.parameters,
              })
            : compact({
                name: definition.name,
                description: definition.description,
                requiresApproval: definition.requiresApproval === true,
                hasParameters: Boolean(definition.parameters),
              })
        ),
        skills: skillItems.items.map((skill) =>
          detail === "full"
            ? compact({
                name: skill.name,
                description: skill.description,
                source: skill.source,
                path: skill.path,
              })
            : {
                name: skill.name,
                description: skill.description,
                source: skill.source,
              }
        ),
        prompts: promptItems.items.map((section) => ({
          name: section.name,
          order: section.order,
        })),
        commands: commandItems.items,
        contributions: contributionItems.items,
      };
    },
  };
}

/**
 * @description Registry of read-only harness inspection providers
 * @summary Builds the built-in services, events, plugins, tools, skills,
 * prompts, routes, config, and API providers, then dispatches validated,
 * redacted, and bounded queries to them.
 * @class InspectorProviderRegistry
 * @category Plugins
 */
export class InspectorProviderRegistry {
  private readonly providers = new Map<string, InspectorProvider>();

  constructor(private readonly deps: InspectorProviderDependencies) {
    for (const provider of [
      createServicesProvider(deps),
      createEventsProvider(deps),
      createPluginsProvider(deps),
      createToolsProvider(deps),
      createSkillsProvider(deps),
      createPromptsProvider(deps),
      createRoutesProvider(deps),
      createConfigProvider(deps),
      createApiProvider(deps),
    ]) {
      this.providers.set(provider.id, provider);
    }
  }

  /**
   * @description Lists all registered inspection providers
   * @return {InspectorProvider[]} providers in registration order.
   * @method
   */
  list(): InspectorProvider[] {
    return [...this.providers.values()];
  }

  /**
   * @description Lists the identifiers of all registered providers
   * @return {string[]} provider ids.
   * @method
   */
  ids(): string[] {
    return [...this.providers.keys()];
  }

  /**
   * @description Looks up an inspection provider by id
   * @param {string} id - provider identifier.
   * @return {InspectorProvider | undefined} the provider, when registered.
   * @method
   */
  get(id: string): InspectorProvider | undefined {
    return this.providers.get(id);
  }

  /**
   * @description Describes all registered providers for tool schemas
   * @return {InspectorProviderDescriptor[]} provider descriptors.
   * @method
   */
  describe(): InspectorProviderDescriptor[] {
    return this.list().map((provider) => provider.describe());
  }

  /**
   * @description Runs an inspection query against one provider or all of them
   * @param {InspectorQuery} query - provider id, optional item id, and detail level.
   * @param {...MaybeContextualArg<any>} ctxArgs - trailing contextual arguments.
   * @return {Promise<unknown>} redacted and size-bounded inspection result.
   * @throws {HarnessError} with `InspectorQueryError` (400) for invalid queries.
   * @method
   */
  async query(
    query: InspectorQuery,
    ...ctxArgs: MaybeContextualArg<any>[]
  ): Promise<unknown> {
    const providerId = query.provider ?? "all";
    if (
      typeof providerId !== "string" ||
      !(INSPECTOR_PROVIDER_IDS as readonly string[]).includes(providerId)
    ) {
      throw new HarnessError(
        `Unknown inspect provider "${String(providerId)}"; expected one of ${INSPECTOR_PROVIDER_IDS.join(", ")}`,
        "InspectorQueryError",
        400
      );
    }
    if (
      query.detail !== undefined &&
      query.detail !== "summary" &&
      query.detail !== "full"
    ) {
      throw new HarnessError(
        `Unknown inspect detail "${String(query.detail)}"; expected summary or full`,
        "InspectorQueryError",
        400
      );
    }
    if (query.id !== undefined && typeof query.id !== "string") {
      throw new HarnessError(
        "Inspect id must be a string",
        "InspectorQueryError",
        400
      );
    }
    const normalized: InspectorQuery = {
      ...query,
      provider: providerId as InspectorProviderId,
      detail: normalizeDetail(query),
    };
    let result: unknown;
    if (providerId === "all") {
      const results: Record<string, unknown> = {};
      for (const provider of this.providers.values()) {
        results[provider.id] = await provider.query(normalized, ...ctxArgs);
      }
      result = {
        provider: "all",
        ...(normalized.id ? { id: normalized.id } : {}),
        detail: normalized.detail,
        results,
      };
    } else {
      const provider = this.providers.get(providerId);
      if (!provider) {
        throw new HarnessError(
          `Unknown inspect provider "${providerId}"`,
          "InspectorQueryError",
          400
        );
      }
      result = await provider.query(normalized, ...ctxArgs);
    }
    return redactHarnessStrings(boundInspectorValue(result));
  }
}

/**
 * @description Creates an inspector provider registry over runtime dependencies
 * @param {InspectorProviderDependencies} deps - runtime services to inspect.
 * @return {InspectorProviderRegistry} a registry with all built-in providers.
 * @function createInspectorProviderRegistry
 */
export function createInspectorProviderRegistry(
  deps: InspectorProviderDependencies
): InspectorProviderRegistry {
  return new InspectorProviderRegistry(deps);
}
