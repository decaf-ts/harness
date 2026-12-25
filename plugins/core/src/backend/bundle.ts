/**
 * @module harness-core/backend/bundle
 * @description Bundle registration of the core plugin.
 */
import "reflect-metadata";
import { Service } from "@decaf-ts/core";
import { expose } from "@decaf-ts/for-nest";
import { defineBundle } from "@decaf-ts/integrations/plugins/sdk";
import type { PluginContext } from "@decaf-ts/ui-decorators/plugin";
import { GeneralSettings } from "../shared/models/GeneralSettings.js";
import { GeneralSettingsController } from "./http/GeneralSettingsController.js";
import type { GeneralSettingsService } from "./services/GeneralSettingsService.js";

// The service validates and merges every write: no generated route. Applied here, as `shared/`
// cannot import for-nest.
expose("never")(GeneralSettings);

interface CoreBundleContext {
  readonly context: any;
  readonly commandEnvironment?: {
    readonly configureFilter?: (filter: readonly string[] | undefined) => void;
  };
  registerModel(model: unknown): () => void;
  registerController(controller: unknown): () => void;
  effect(disposer: () => void | Promise<void>): void;
}

/**
 * @description Core harness bundle
 * @const coreBundle
 * @category Plugins
 */
export const coreBundle = defineBundle({
  name: "core",
  async register(context: PluginContext): Promise<void> {
    const ctx = context as unknown as CoreBundleContext;
    ctx.effect(ctx.registerModel(GeneralSettings));
    ctx.effect(ctx.registerController(GeneralSettingsController));
    const configure = ctx.commandEnvironment?.configureFilter;
    if (typeof configure === "function") {
      const settings = Service.get<GeneralSettingsService>("harness-general-settings");
      await settings.attachCommandEnvironmentFilter(configure, ctx.context);
      ctx.effect(() => {
        settings.detachCommandEnvironmentFilter();
        configure(undefined);
      });
    }
  },
});

export default coreBundle;
