/**
 * @module harness
 * @description Client-server AI harness built on decaf-ts
 * @summary Public package entrypoint. The root exports the pure `shared`
 * contracts (errors, session models, projections, and the `llmProvider`
 * decoration surface) plus the plugin context types. Runtime domains, the
 * server surface, and the Angular frontend are not part of the root API; the
 * frontend lives in `src/frontend/` and consumes `@decaf-ts/harness/shared`.
 */
export * from "./shared";
export type {
  BundleContext,
  HarnessBundle,
  HarnessPluginManifest,
  PluginStatus,
} from "./backend/plugins/types";
