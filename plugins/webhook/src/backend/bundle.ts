/**
 * @module harness-webhook/backend/bundle
 * @description Bundle registration of the webhook plugin.
 * @summary Scaffold placeholder; the runtime, ingress and settings route are
 * registered by the webhook slice.
 */
import { defineBundle } from "@decaf-ts/integrations/plugins/sdk";
import type { PluginContext } from "@decaf-ts/ui-decorators/plugin";

/**
 * @description Webhook harness bundle
 * @const webhookBundle
 * @category Plugins
 */
export const webhookBundle = defineBundle({
  name: "webhook",
  register(_ctx: PluginContext): void {
    // Registrations are added by the webhook slice.
  },
});

export default webhookBundle;
