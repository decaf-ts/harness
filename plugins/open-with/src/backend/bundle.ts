/**
 * @module harness-open-with/backend/bundle
 * @description Bundle registration of the open-with plugin.
 * @summary Registers the {@link OpenWithController} through the host plugin
 * context so disabling the plugin gates every `/open-with` route to `404`.
 */
import { defineBundle } from "@decaf-ts/integrations/plugins/sdk";
import type { PluginContext } from "@decaf-ts/ui-decorators/plugin";
import { OpenWithController } from "./http/OpenWithController.js";
import { OpenWithService } from "./services/OpenWithService.js";

interface ControllerCapableContext extends PluginContext {
  registerController?(controller: unknown): () => void;
}

void OpenWithService;

/**
 * @description Open-with harness bundle
 * @summary Registers the open-with REST controller; every effect is pushed
 * through `ctx.effect` so plugin disable unwinds it.
 * @const openWithBundle
 * @category Plugins
 */
export const openWithBundle = defineBundle({
  name: "open-with",
  register(context: PluginContext): void {
    const ctx = context as PluginContext & ControllerCapableContext;
    if (typeof ctx.registerController === "function") {
      ctx.effect(ctx.registerController(OpenWithController));
    }
  },
});

export default openWithBundle;
