/**
 * @module harness-hooks/backend/bundle
 * @description Bundle registration of the hooks plugin.
 * @summary Resolves the host `harness-subprocess`, `harness-redaction` and
 * workspace registry services, initializes {@link HookBridgeService} on the
 * lifecycle seams, and moves the tool guard after the hooks handler so guard
 * mode `auto` still runs `PreToolUse` hooks. Every effect is pushed through
 * `ctx.effect`, so disabling the plugin unwinds the bridge and drains detached
 * runs.
 */
import "reflect-metadata";
import { Service } from "@decaf-ts/core";
import { defineBundle } from "@decaf-ts/integrations/plugins/sdk";
import type { PluginContext } from "@decaf-ts/ui-decorators/plugin";
import { HooksSettingsRecord } from "./models/HooksSettingsRecord.js";
import { HooksSettingsService } from "./services/HooksSettingsService.js";
import type { HooksSettings } from "../shared/contracts.js";
import {
  HookBridgeService,
  type HookBusLike,
  type HookRedactionLike,
  type HookSessionsLike,
  type HookSessionEventTypesLike,
  type HookToolsLike,
} from "./services/HookBridgeService.js";
import { HookTrustStore } from "./services/HookTrustStore.js";
import { HookStore } from "./services/HookStore.js";
import { HookTrustRecord } from "./models/HookTrustRecord.js";
import { UserHookRecord } from "./models/UserHookRecord.js";
import { HooksController } from "./http/HooksController.js";
import type { HookSubprocessLike } from "./runner/run-hook.js";

interface HooksBundleContext {
  config?: Readonly<Record<string, unknown>>;
  onConfigChange?: (
    handler: (
      config: Readonly<Record<string, unknown>>,
      changedKeys: ReadonlyArray<string>
    ) => void
  ) => () => void;
  bus: HookBusLike;
  sessions: HookSessionsLike;
  tools: HookToolsLike & {
    configure(config: Record<string, unknown>, ...args: any[]): void;
  };
  registerModel(model: unknown): () => void;
  registerController?(controller: unknown, options?: { always?: boolean }): () => void;
  resolve?<T>(key: string): T;
  require?<T>(key: string): T;
  sessionEventTypes?: HookSessionEventTypesLike;
  effect(disposer: () => void | Promise<void>, options?: any): void;
  context: unknown;
  commandEnvironment?: {
    readonly childEnvironment?: import("./runner/env.js").HookEnvironmentBuilder;
    readonly isolatedEnvironment?: import("./runner/env.js").HookIsolatedEnvironmentBuilder;
    readonly refreshFilter?: () => Promise<void>;
  };
}

function resolveService<T>(ctx: HooksBundleContext, key: string): T {
  for (const fn of [ctx.require, ctx.resolve]) {
    if (typeof fn === "function") {
      try {
        const value = fn.call(ctx, key);
        if (value !== undefined && value !== null) return value as T;
      } catch {
        // Try the next resolver.
      }
    }
  }
  return Service.get(key as any) as unknown as T;
}

/**
 * @description Hooks harness bundle
 * @summary Registers the lifecycle bridge and its service dependencies. The
 * REST surface is contributed by the same bundle when the host supports
 * controllers.
 * @const hooksBundle
 * @category Plugins
 */
export const hooksBundle = defineBundle({
  name: "hooks",
  async register(context: PluginContext): Promise<void> {
    const ctx = context as unknown as HooksBundleContext;
    ctx.effect(ctx.registerModel(HooksSettingsRecord));
    const settings = Service.get<HooksSettingsService>("harness-hooks-settings");
    await settings.configure(ctx.config, ctx.context as any);
    const getSettings = (): HooksSettings => settings.snapshot();
    if (typeof ctx.onConfigChange === "function") {
      ctx.effect(ctx.onConfigChange((config) => settings.configureSeed(config)));
    }
    // Binds the models to the adapter; their `@expose` keeps them off REST.
    ctx.effect(ctx.registerModel(UserHookRecord));
    ctx.effect(ctx.registerModel(HookTrustRecord));
    const trustStore = Service.get<HookTrustStore>("harness-hooks-trust");
    const bridge = Service.get<HookBridgeService>("harness-hooks-bridge");
    const store = Service.get<HookStore>("harness-hooks-store");
    const subprocess = resolveService<HookSubprocessLike>(
      ctx,
      "harness-subprocess"
    );
    const redaction = resolveService<HookRedactionLike>(
      ctx,
      "harness-redaction"
    );
    const contextArgs = ctx.context === undefined ? [] : [ctx.context];
    const disposeBridge = await bridge.initialize(
      {
        bus: ctx.bus,
        sessions: ctx.sessions,
        tools: ctx.tools,
        subprocess,
        redaction,
        trustStore,
        sessionEventTypes: ctx.sessionEventTypes,
        userSources: (...args) => store.userSources(...args),
        getSettings,
        workspaceRoot: () => {
          const configured = ctx.tools.settings(...contextArgs)?.workspaceRoot;
          return typeof configured === "string" && configured.length > 0
            ? configured
            : process.cwd();
        },
        workspaceRegistry: () => {
          try {
            return Service.get<any>("harness-workspace-registry");
          } catch {
            return undefined;
          }
        },
        context: ctx.context,
        ...(ctx.commandEnvironment?.childEnvironment
          ? { childEnvironment: ctx.commandEnvironment.childEnvironment }
          : {}),
        ...(ctx.commandEnvironment?.isolatedEnvironment
          ? { isolatedEnvironment: ctx.commandEnvironment.isolatedEnvironment }
          : {}),
        ...(ctx.commandEnvironment?.refreshFilter
          ? { refreshFilter: ctx.commandEnvironment.refreshFilter }
          : {}),
      },
      ctx.context as any
    );
    ctx.effect(disposeBridge);
    // The guard listener is registered first and ends the bail channel on
    // `auto` allow; re-registering it after our handler lets PreToolUse hooks
    // run before the guard in every guard mode.
    ctx.tools.configure({}, ctx.context);
    if (typeof ctx.registerController === "function") {
      ctx.effect(ctx.registerController(HooksController));
    }
  },
});

export default hooksBundle;
