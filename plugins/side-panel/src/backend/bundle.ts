/**
 * @module harness-side-panel/backend/bundle
 * @description The server side of the side panel plugin: its settings row and routes.
 */
import "reflect-metadata";
import { defineBundle } from "@decaf-ts/integrations/plugins/sdk";
import { expose } from "@decaf-ts/for-nest";
import type { PluginContext } from "@decaf-ts/ui-decorators/plugin";
import { SidePanelSettings } from "../shared/models/SidePanelSettings.js";
import { SidePanelSettingsController } from "./settings.controller.js";

// Only the service checks the values, so no generated route may write the row. Applied here, as `shared/`
// cannot import for-nest.
expose("never")(SidePanelSettings);

interface ControllerCapableContext extends PluginContext {
  registerController?(controller: unknown, options?: { always?: boolean }): () => void;
}

interface ModelCapableContext extends PluginContext {
  registerModel?(model: unknown, options?: { always?: boolean }): () => void;
}

/** Server side of the plugin: the settings model and its routes. The plugin is never off, so there is no `registerAlways`. */
export const sidePanelBundle = defineBundle({
  name: "side-panel",
  register(context: PluginContext): void {
    const ctx = context as ControllerCapableContext & ModelCapableContext;
    if (typeof ctx.registerModel === "function") {
      ctx.effect(ctx.registerModel(SidePanelSettings));
    }
    if (typeof ctx.registerController === "function") {
      ctx.effect(ctx.registerController(SidePanelSettingsController));
    }
  },
});
export default sidePanelBundle;
