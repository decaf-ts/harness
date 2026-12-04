/**
 * @module harness-creator-full
 * @description Full creator-mode plugin for the decaf harness.
 * @summary Ships the five first-party creator skills plus an optional
 * materialized snapshot of the decaf-ts reference skills. This is the only
 * creator package with a `@decaf-ts/with-ai` provenance edge, and that edge is a
 * build-time devDependency used only to materialize `skills/decaf`. The package
 * entry exports the backend bundle surface and re-exports
 * {@link creatorFullBundle} as the default export the loader registers.
 * @category Plugins
 */
export * from "./backend/index.js";
export { creatorFullBundle as default } from "./backend/index.js";
