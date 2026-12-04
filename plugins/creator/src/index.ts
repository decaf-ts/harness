/**
 * @module harness-creator
 * @description Lean creator-mode plugin for the decaf harness.
 * @summary Ships the five first-party creator skills and the creator theme with
 * no `@decaf-ts/with-ai` dependency edge. The package entry exports the backend
 * bundle surface and re-exports {@link creatorBundle} as the default export the
 * harness plugin loader registers.
 * @category Plugins
 */
export * from "./backend/index.js";
export { creatorBundle as default } from "./backend/index.js";
