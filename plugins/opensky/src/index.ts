/**
 * @description Package entrypoint for the OpenSky dependent harness plugin.
 * @summary Re-exports the OpenSky desktop contracts plus the backend gates,
 * runner, approval guard, surface registration and bundle as the plugin's
 * single public import surface. The {@link openSkyBundle} bundle is also
 * exported as the default export for plugin discovery.
 * @module harness-opensky
 */
export * from "./shared/index.js";
export * from "./backend/index.js";
export { openSkyBundle as default } from "./backend/index.js";
