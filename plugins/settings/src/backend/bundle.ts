/**
 * @module harness-settings/backend/bundle
 * @description Bundle registration of the settings plugin.
 */
import "reflect-metadata";
import { expose } from "@decaf-ts/for-nest";
import { defineBundle } from "@decaf-ts/integrations/plugins/sdk";
import type { PluginContext } from "@decaf-ts/ui-decorators/plugin";
import { GeneralSettings } from "../shared/models/GeneralSettings.js";
import { GeneralSettingsController } from "./http/GeneralSettingsController.js";

// The service validates and merges every write: no generated route. Applied here, as `shared/`
// cannot import for-nest.
expose("never")(GeneralSettings);

interface SettingsBundleContext {
  registerModel(model: unknown): () => void;
  registerController(controller: unknown): () => void;
  effect(disposer: () => void | Promise<void>): void;
}

/**
 * @description Settings harness bundle
 * @const settingsBundle
 * @category Plugins
 */
export const settingsBundle = defineBundle({
  name: "settings",
  register(context: PluginContext): void {
    const ctx = context as unknown as SettingsBundleContext;
    ctx.effect(ctx.registerModel(GeneralSettings));
    ctx.effect(ctx.registerController(GeneralSettingsController));
  },
});

export default settingsBundle;
