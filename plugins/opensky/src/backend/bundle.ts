import { defineBundle } from "@decaf-ts/integrations/plugins/sdk";
import { controlError } from "@decaf-ts/integrations/control";
import { assertSafeOpenSkyConfig } from "./gates.js";
import { registerOpenSkySurface } from "./surface.js";
import { createPlatformDesktopRunner } from "./native.js";
import { OPENSKY_PLUGIN_ID } from "../shared/contracts.js";

/**
 * @description Harness bundle definition for the OpenSky dependent plugin.
 * @summary On registration validates the `control` surface seam and unsafe
 * configuration, then registers the desktop surface with the configured
 * deployment and environment. The surface disposer is forwarded to
 * `context.effect` so disabling the plugin unwinds cleanly.
 * @constant
 * @type {object}
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export const openSkyBundle = defineBundle({
  name: OPENSKY_PLUGIN_ID,
  register(context: any): void {
    const control = context?.control;
    if (!control || typeof control.registerSurface !== "function") {
      throw controlError(
        "CAPABILITY_UNAVAILABLE",
        "control surface seam is unavailable",
        { plugin: OPENSKY_PLUGIN_ID, required: "control" }
      );
    }
    const config =
      context?.config && typeof context.config === "object"
        ? context.config
        : {};
    assertSafeOpenSkyConfig(config);
    const childEnvironment = context?.commandEnvironment?.childEnvironment;
    const dispose = registerOpenSkySurface(control, {
      ...(typeof config.deployment === "string"
        ? { deployment: config.deployment }
        : {}),
      environment: process.env,
      runner: createPlatformDesktopRunner({
        environment: process.env,
        ...(typeof childEnvironment === "function"
          ? { childEnvironment }
          : {}),
      }),
      extended: true,
    });
    if (typeof context.effect === "function") {
      context.effect(dispose);
    }
  },
});

/**
 * @description Bundle list exported for plugin discovery.
 * @constant
 * @type {Array<object>}
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export const bundles = [openSkyBundle];

/**
 * @description Default export of the OpenSky bundle for plugin discovery.
 */
export default openSkyBundle;
