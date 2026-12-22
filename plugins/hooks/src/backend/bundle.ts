/**
 * @module harness-hooks/backend/bundle
 * @description Bundle registration of the hooks plugin.
 * @summary Scaffold placeholder; the runner, trust store, bridge and controller
 * are registered by the following slices.
 */
import { defineBundle } from "@decaf-ts/integrations/plugins/sdk";
import type { PluginContext } from "@decaf-ts/ui-decorators/plugin";

/**
 * @description Hooks harness bundle
 * @const hooksBundle
 * @category Plugins
 */
export const hooksBundle = defineBundle({
  name: "hooks",
  register(_ctx: PluginContext): void {
    // Registrations are added by the runner and bridge slices.
  },
});

export default hooksBundle;
