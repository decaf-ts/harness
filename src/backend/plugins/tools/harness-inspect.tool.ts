import type { MaybeContextualArg } from "@decaf-ts/core";
import { EventBus } from "../../core/events/EventBus";
import {
  HarnessRegistry,
  HARNESS_CAPABILITIES,
  HARNESS_CAPABILITY_INJECTABLE_KEYS,
} from "../../core/registry/HarnessRegistry";
import { sessionEventTypes } from "../../../shared/session/models";
import { SystemPromptService } from "../../core/prompt/SystemPromptService";
import { SkillRegistryService } from "../../core/skills/SkillRegistryService";
import {
  Tool,
  type JsonSchema,
  type ToolExecutionContext,
  type ToolOutput,
} from "../../core/tools/Tool";
import { ToolRegistry } from "../../core/tools/ToolRegistry";
import { harnessEnvSnapshot } from "../../core/config";
import type { CommandRegistry } from "../commands/CommandRegistry";
import type { ContributionRegistry } from "../contributions/ContributionRegistry";
import {
  InspectorProviderRegistry,
  type InspectorProviderDependencies,
} from "../inspect";
import {
  redactHarnessConfig,
  type InspectorQuery,
} from "../inspect";
import type { PluginHttpRegistry } from "../PluginHttpRegistry";
import type { PluginLoaderService } from "../PluginLoaderService";
import {
  DEFAULT_PLUGIN_WATCH_DEBOUNCE_MS,
  type PluginWatcherService,
} from "../PluginWatcherService";
import type { PluginStatus, PluginWatcherStatus } from "../types";

export { redactHarnessConfig };

/**
 * @description Registered name of the runtime inspection tool
 * @const HARNESS_INSPECT_TOOL_NAME
 * @category Plugins
 */
export const HARNESS_INSPECT_TOOL_NAME = "harness_inspect";

/**
 * @description JSON schema for the `harness_inspect` tool parameters
 * @summary Restricts input to a provider name and optional query/detail options.
 * @const HARNESS_INSPECT_PARAMETERS
 * @category Plugins
 */
export const HARNESS_INSPECT_PARAMETERS: JsonSchema = {
  type: "object",
  additionalProperties: false,
  properties: {
    provider: {
      type: "string",
      enum: [
        "services",
        "events",
        "plugins",
        "tools",
        "skills",
        "prompts",
        "routes",
        "config",
        "api",
        "all",
      ],
      description:
        "Query provider to run. Omit all arguments for the backward-compatible live snapshot.",
    },
    id: {
      type: "string",
      description:
        "Optional exact id/name/owner/path filter for the selected provider.",
    },
    detail: {
      type: "string",
      enum: ["summary", "full"],
      description:
        "Response detail level; summary is the default for provider queries.",
    },
  },
};

/**
 * @description Dependencies read by the inspection tool
 * @summary Every field is a live harness capability; the tool never mutates
 * them. `plugins` is optional so the tool also runs in a harness build without
 * a plugin loader.
 * @interface HarnessInspectDependencies
 * @category Plugins
 */
export interface HarnessInspectDependencies
  extends InspectorProviderDependencies {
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
  /** Opt-in plugin file watcher; its status is exposed even when inactive. */
  pluginWatcher?: PluginWatcherService;
}

const INACTIVE_PLUGIN_WATCHER_STATUS: PluginWatcherStatus = {
  enabled: false,
  active: false,
  roots: [],
  debounceMs: DEFAULT_PLUGIN_WATCH_DEBOUNCE_MS,
  pending: [],
  reloads: 0,
  errors: [],
};

function parseInspectorQuery(
  args: Record<string, any> | undefined
): InspectorQuery | undefined {
  const record = args ?? {};
  const hasQuery = ["provider", "id", "detail"].some(
    (key) => record[key] !== undefined
  );
  if (!hasQuery) return undefined;
  return {
    ...(record.provider !== undefined ? { provider: record.provider } : {}),
    ...(record.id !== undefined ? { id: record.id } : {}),
    ...(record.detail !== undefined ? { detail: record.detail } : {}),
  };
}

/**
 * @description Read-only runtime inspection tool
 * @summary The decaf counterpart to upstream `cordis_inspect`. It returns live
 * catalogs only — registered capabilities, event channels, session event
 * types, tools, skills, prompt sections, plugin status, and the redacted
 * effective configuration. It has no mutation path and performs no registrations.
 * @class HarnessInspectTool
 * @extends Tool
 * @category Plugins
 * @example
 * ```typescript
 * const tool = new HarnessInspectTool({ registry, bus, tools, skills, prompts });
 * const snapshot = await tool.execute({}, context);
 * ```
 */
export class HarnessInspectTool extends Tool {
  /**
   * @description Tool name, `harness_inspect`
   */
  readonly name = HARNESS_INSPECT_TOOL_NAME;

  /**
   * @description Model-facing description of the read-only inspection surface
   */
  readonly description =
    "Inspect the running harness without changing it. Omit arguments for the full redacted snapshot, or pass a provider (services, events, plugins, tools, skills, prompts, routes, config, api, all) with an optional id and detail (summary/full) for a bounded query.";

  /**
   * @description JSON schema accepting optional provider, id, and detail query arguments
   */
  readonly parameters = HARNESS_INSPECT_PARAMETERS;

  private readonly inspector: InspectorProviderRegistry;

  constructor(private readonly deps: HarnessInspectDependencies) {
    super();
    this.inspector = new InspectorProviderRegistry(deps);
  }

  /**
   * @description Collect the live runtime snapshot or answer a bounded inspection query
   * @param {Record<string, any>} args - optional provider, id, and detail query arguments; omit for the full redacted snapshot.
   * @param {ToolExecutionContext} context - the executing session.
   * @param {...MaybeContextualArg} ctxArgs - optional decaf context arguments.
   * @returns {Promise<ToolOutput>} the JSON snapshot or query result and the same data in `meta`.
   */
  async execute(
    args: Record<string, any>,
    context: ToolExecutionContext,
    ...ctxArgs: MaybeContextualArg<any>[]
  ): Promise<ToolOutput> {
    const query = parseInspectorQuery(args);
    if (query) {
      const result = await this.inspector.query(query, ...ctxArgs);
      const meta =
        result && typeof result === "object" && !Array.isArray(result)
          ? { ...(result as Record<string, unknown>), sessionId: context.sessionId }
          : { result, sessionId: context.sessionId };
      return {
        content: JSON.stringify(result, null, 2),
        meta,
      };
    }
    const { registry, bus, tools, skills, prompts, plugins, pluginWatcher } =
      this.deps;
    const catalog = await skills.catalog(...ctxArgs);
    const pluginStatus: PluginStatus[] = plugins
      ? await plugins.status(...ctxArgs)
      : [];
    const pluginWatcherStatus: PluginWatcherStatus = pluginWatcher
      ? pluginWatcher.status()
      : INACTIVE_PLUGIN_WATCHER_STATUS;
    const toolSettings =
      typeof (tools as any).settings === "function"
        ? (tools as any).settings(ctxArgs[0])
        : {};
    const approvalChannel =
      typeof (tools as any).approvalChannel === "function"
        ? (tools as any).approvalChannel(ctxArgs[0])
        : toolSettings?.guardMode === "ask" &&
            typeof toolSettings?.approvalHandler === "function"
          ? "interactive"
          : "unavailable";
    const routes =
      this.deps.pluginHttp &&
      typeof this.deps.pluginHttp.describeRoutes === "function"
        ? this.deps.pluginHttp.describeRoutes()
        : [];
    const harnessVersion = pluginStatus.find(
      (plugin) => typeof plugin.harnessVersion === "string"
    )?.harnessVersion;
    const compatibility = {
      harnessVersion,
      ok: pluginStatus.every(
        (plugin) => plugin.compatibility?.ok !== false
      ),
      plugins: pluginStatus.map((plugin) => ({
        name: plugin.name,
        id: plugin.id,
        ok: plugin.compatibility?.ok !== false,
        ...(plugin.compatibility?.required
          ? { required: plugin.compatibility.required }
          : {}),
        ...(plugin.compatibility?.reason
          ? { reason: plugin.compatibility.reason }
          : {}),
        harnessVersion: plugin.harnessVersion ?? harnessVersion,
      })),
    };
    const restart =
      typeof plugins?.restartStatus === "function"
        ? plugins.restartStatus()
        : undefined;
    const snapshot = {
      services: HARNESS_CAPABILITIES.map((capability) => ({
        capability,
        serviceKey: HARNESS_CAPABILITY_INJECTABLE_KEYS[capability],
        available: registry.has(capability, ...ctxArgs),
      })),
      eventChannels: bus.listChannels(...ctxArgs),
      sessionEventTypes: sessionEventTypes.list(),
      approvalChannel,
      guardMode: toolSettings?.guardMode,
      ...(restart?.requiresRestart
        ? {
            requiresRestart: true,
            ...(restart.restartReason
              ? { restartReason: restart.restartReason }
              : {}),
          }
        : {}),
      tools: tools.list(...ctxArgs).map((definition) => ({
        name: definition.name,
        description: definition.description,
        requiresApproval: definition.requiresApproval === true,
        parameters: definition.parameters,
      })),
      skills: catalog,
      promptSections: prompts.listSections(...ctxArgs),
      plugins: pluginStatus,
      pluginWatcher: pluginWatcherStatus,
      routes,
      compatibility,
      config: redactHarnessConfig(
        this.deps.environment === undefined ? harnessEnvSnapshot() : this.deps.environment
      ),
    };
    return {
      content: JSON.stringify(snapshot, null, 2),
      meta: { ...snapshot, sessionId: context.sessionId },
    };
  }
}

/**
 * @description Register {@link HarnessInspectTool} on a tool registry
 * @param {ToolRegistry} registry - the target registry.
 * @param {HarnessInspectDependencies} deps - the live capabilities to inspect.
 * @param {...MaybeContextualArg} args - optional decaf context arguments.
 * @return {function(): void} the registration disposer.
 * @function registerHarnessInspectTool
 * @category Plugins
 */
export function registerHarnessInspectTool(
  registry: ToolRegistry,
  deps: HarnessInspectDependencies,
  ...args: MaybeContextualArg<any>
): () => void {
  return registry.register(new HarnessInspectTool(deps), ...args);
}
