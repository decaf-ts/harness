import type { MaybeContextualArg } from "@decaf-ts/core";
import { HarnessError } from "../../../shared/errors";
import { assertSandboxWrite } from "../../core/tools/sandboxWrite";
import {
  Tool,
  type JsonSchema,
  type ToolExecutionContext,
  type ToolOutput,
} from "../../core/tools/Tool";
import type { ToolRegistry } from "../../core/tools/ToolRegistry";
import { PluginLoaderService } from "../PluginLoaderService";
import type { PluginStatus } from "../types";

/**
 * @description Registered name of the plugin self-management tool
 * @const HARNESS_PLUGINS_TOOL_NAME
 * @category Plugins
 */
export const HARNESS_PLUGINS_TOOL_NAME = "harness_plugins";

const ACTIONS = [
  "list",
  "enable",
  "disable",
  "install",
  "remove",
  "update",
  "update_config",
] as const;

type HarnessPluginsAction = (typeof ACTIONS)[number];

const HARNESS_PLUGINS_PARAMETERS: JsonSchema = {
  type: "object",
  additionalProperties: false,
  required: ["action"],
  properties: {
    action: {
      type: "string",
      enum: [...ACTIONS],
      description: "Management operation to run.",
    },
    target: {
      type: "string",
      description:
        "Plugin package name, a local directory, or an npm spec of the form name[@version] (scoped: @scope/name[@version]) for install.",
    },
    registry: {
      type: "string",
      description: "Optional npm registry to try before configured fallbacks.",
    },
    config: {
      type: "object",
      description:
        "Plugin config object for update_config. Validated against the plugin's manifest config schema.",
      additionalProperties: true,
    },
    merge: {
      type: "boolean",
      description:
        "For update_config, merge into the existing config (default true) or replace it when false.",
    },
  },
};

/**
 * @description Model-facing plugin management tool
 * @summary Exposes the six actions of {@link PluginLoaderService}: `list`,
 * `enable`, `disable`, `install`, `remove`, and `update`. Installation places a
 * package under the managed plugin root and never activates it implicitly;
 * activation remains governed by the boot allowlist and explicit `enable`.
 *
 * **Trust:** enabling any plugin runs its bundles in the harness process with
 * the full service graph, environment, persistence root, and network access
 * ({@link PLUGIN_TRUST_MODEL}). The tool therefore requires approval on every
 * call and the caller must treat install/remove/update as trust-boundary
 * changes, not ordinary file edits.
 * @class HarnessPluginsTool
 * @extends Tool
 * @category Plugins
 * @example
 * ```typescript
 * const tool = new HarnessPluginsTool(loader);
 * await tool.execute({ action: "list" }, context);
 * await tool.execute({ action: "enable", target: "@scope/plugin" }, context);
 * ```
 */
export class HarnessPluginsTool extends Tool {
  /**
   * @description Tool name, `harness_plugins`
   */
  readonly name = HARNESS_PLUGINS_TOOL_NAME;

  /**
   * @description Model-facing description including the trust boundary
   */
  readonly description =
    "List, enable, disable, install, remove, update, or update_config harness plugins. Enable and install grant process-level trust: a plugin bundle runs in the harness process with the full service graph, environment, and network access. Installation never activates a plugin; use enable explicitly. update_config validates and persists runtime plugin config against the manifest schema. list is read-only and needs no approval; every mutating action requires approval.";

  /**
   * @description JSON schema describing `action`, `target`, and `registry`
   */
  readonly parameters = HARNESS_PLUGINS_PARAMETERS;

  /**
   * @description Every action changes the process trust boundary or reads it,
   * so the guard pipeline always decides it.
   */
  override readonly requiresApproval = true;

  override readonly requiresApprovalFor = (args: Record<string, any>): boolean =>
    args?.action !== "list";

  /**
   * @description Create the plugin management tool
   * @param {PluginLoaderService} loader - the loader that owns plugin state.
   */
  constructor(private readonly loader: PluginLoaderService) {
    super();
  }

  /**
   * @description Run one plugin management action
   * @param {Record<string, any>} args - `action`, optional `target`, `registry`.
   * @param {ToolExecutionContext} context - the executing session.
   * @param {...MaybeContextualArg} ctxArgs - optional decaf context arguments.
   * @returns {Promise<ToolOutput>} the JSON result and the same object in `meta`.
   * @throws {HarnessError} when the action is unknown or a required target is missing.
   */
  async execute(
    args: Record<string, any>,
    context: ToolExecutionContext,
    ...ctxArgs: MaybeContextualArg<any>[]
  ): Promise<ToolOutput> {
    const action = String(args.action ?? "") as HarnessPluginsAction;
    if (!ACTIONS.includes(action)) {
      throw new HarnessError(
        `Unknown plugin action "${String(args.action)}"; expected ${ACTIONS.join(
          ", "
        )}`,
        "PluginActionError",
        400
      );
    }
    const target =
      typeof args.target === "string" && args.target.length > 0
        ? args.target
        : undefined;
    const registry =
      typeof args.registry === "string" && args.registry.length > 0
        ? args.registry
        : undefined;
    if (action !== "list") {
      const guardedTarget = this.requireTarget(action, target);
      await this.assertModelToolAllowed(action, guardedTarget);
    }
    // These three write or delete files, so a read-only session refuses them.
    if (action === "install" || action === "remove" || action === "update") {
      await assertSandboxWrite(
        undefined,
        {
          sessionId: context.sessionId,
          workspaceRoot: context.workspaceRoot,
        },
        []
      );
    }

    switch (action) {
      case "list": {
        const plugins = await this.loader.status(...ctxArgs);
        return this.output(context, { action, plugins });
      }
      case "enable": {
        const status = await this.loader.setEnabled(
          this.requireTarget(action, target),
          true,
          ...ctxArgs
        );
        return this.output(context, { action, plugin: status });
      }
      case "disable": {
        const status = await this.loader.setEnabled(
          this.requireTarget(action, target),
          false,
          ...ctxArgs
        );
        return this.output(context, { action, plugin: status });
      }
      case "install": {
        const status = await this.loader.install(
          this.requireTarget(action, target),
          { registry },
          ...ctxArgs
        );
        return this.output(context, { action, plugin: status });
      }
      case "remove": {
        const status = await this.loader.remove(
          this.requireTarget(action, target),
          ...ctxArgs
        );
        return this.output(context, { action, plugin: status });
      }
      case "update": {
        const status = await this.loader.update(
          this.requireTarget(action, target),
          { registry },
          ...ctxArgs
        );
        return this.output(context, { action, plugin: status });
      }
      case "update_config": {
        const config = this.requireConfig(args.config);
        const merge = args.merge === undefined ? true : args.merge;
        if (typeof merge !== "boolean") {
          throw new HarnessError(
            'Plugin action "update_config" requires merge to be a boolean',
            "PluginActionError",
            400
          );
        }
        const status = await this.loader.updateConfig(
          this.requireTarget(action, target),
          config,
          { merge },
          ...ctxArgs
        );
        return this.output(context, { action, plugin: status });
      }
    }
  }

  private async assertModelToolAllowed(
    action: HarnessPluginsAction,
    target: string
  ): Promise<void> {
    const manifest = await this.loader.manifestForTarget(target);
    if (manifest?.localUserOnly !== true) return;
    throw new HarnessError(
      `Plugin action "${action}" is not allowed for "${target}": this plugin is local-user-only and its configuration, sources, trust and activation can only be changed by the local user`,
      "PluginLocalOnlyError",
      403
    );
  }

  private requireTarget(
    action: HarnessPluginsAction,
    target: string | undefined
  ): string {
    if (!target) {
      throw new HarnessError(
        `Plugin action "${action}" requires a target`,
        "PluginActionError",
        400
      );
    }
    if (target.startsWith("-")) {
      throw new HarnessError(
        `Plugin action "${action}" rejected target "${target}": option-like targets are not allowed`,
        "PluginActionError",
        400
      );
    }
    return target;
  }

  private requireConfig(value: unknown): Record<string, unknown> {
    if (!value || typeof value !== "object" || Array.isArray(value)) {
      throw new HarnessError(
        'Plugin action "update_config" requires a config object',
        "PluginActionError",
        400
      );
    }
    return value as Record<string, unknown>;
  }

  private output(
    context: ToolExecutionContext,
    data: Record<string, any>
  ): ToolOutput {
    return {
      content: JSON.stringify(data, null, 2),
      meta: { ...data, sessionId: context.sessionId },
    };
  }
}

/**
 * @description Register {@link HarnessPluginsTool} on a tool registry
 * @param {ToolRegistry} registry - the target registry.
 * @param {PluginLoaderService} loader - the plugin loader.
 * @param {...MaybeContextualArg} args - optional decaf context arguments.
 * @return {function(): void} the registration disposer.
 * @function registerHarnessPluginsTool
 * @category Plugins
 */
export function registerHarnessPluginsTool(
  registry: ToolRegistry,
  loader: PluginLoaderService,
  ...args: MaybeContextualArg<any>
): () => void {
  return registry.register(new HarnessPluginsTool(loader), ...args);
}

/**
 * @description Re-exported plugin status type used by the tool result
 * @typedef {PluginStatus}
 * @category Plugins
 */
export type { PluginStatus };
