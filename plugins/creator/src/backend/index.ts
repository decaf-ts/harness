/**
 * @description Barrel for the creator plugin backend surface.
 * @summary Re-exports the bundle, skill, unlock, console, and HTTP modules and
 * re-exports {@link creatorBundle} as the default the harness loader registers.
 * It is a subpath barrel, not a package entrypoint, so it adds no `@module` of
 * its own.
 * @category Plugins
 */
export * from "./bundle.js";
export * from "./skill/index.js";
export * from "./unlock/index.js";
export * from "./console/index.js";
export * from "./http/index.js";
export { creatorBundle as default } from "./bundle.js";
