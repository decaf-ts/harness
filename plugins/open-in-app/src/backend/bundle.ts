/**
 * @module harness-open-in-app/backend/bundle
 * @description Bundle registration of the open-in-app plugin.
 * @summary Registers the {@link OpenInAppController} through the host plugin
 * context so disabling the plugin gates every `/open-in-app` route to `404`.
 */
import { defineBundle } from "@decaf-ts/integrations/plugins/sdk";
import type { PluginContext } from "@decaf-ts/ui-decorators/plugin";
import { OpenInAppController } from "./http/OpenInAppController.js";
import { OpenInAppService } from "./services/OpenInAppService.js";

interface ControllerCapableContext extends PluginContext {
  registerController?(controller: unknown): () => void;
}

void OpenInAppService;

/**
 * @description Open-in-app harness bundle
 * @summary Registers the open-in-app REST controller; every effect is pushed
 * through `ctx.effect` so plugin disable unwinds it.
 * @const openInAppBundle
 * @category Plugins
 */
export const openInAppBundle = defineBundle({
  name: "open-in-app",
  register(context: PluginContext): void {
    const ctx = context as PluginContext & ControllerCapableContext;
    if (typeof ctx.registerController === "function") {
      ctx.effect(ctx.registerController(OpenInAppController));
    }
  },
});

export default openInAppBundle;
