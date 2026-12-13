/**
 * @module harness-sandbox-bwrap
 * @description Bubblewrap OS sandbox runner for the decaf harness
 * @summary v2 plugin package. `shared/` holds the pure contracts, Bubblewrap
 * profile/classification helpers and the `BaseError` hierarchy; `backend/`
 * holds the {@link BwrapSandboxProvider} and the `{ name, register }` bundle
 * the loader v2 scans. The runner is fail-closed on Linux and reports itself
 * unavailable elsewhere; when the plugin is disabled the core policy stays
 * logical-only.
 * @category Plugins
 */
export * from "./shared/index";
export * from "./backend/index";
export { default } from "./backend/index";
