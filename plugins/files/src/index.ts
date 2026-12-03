/**
 * @module harness-files
 * @description Codex-style `@path` workspace references for the decaf harness
 * @summary v2 layout: `shared/` holds the decorated models and pure contracts,
 * `backend/` holds the services, walker, mention rewrite, controller, and
 * bundle registration, and `ui/` holds the client-facing contribution surface.
 * The package entry exports the shared and backend surfaces; the loader v2
 * scans it for the `@panel`-decorated {@link FilesSettings} model and the
 * `filesBundle` registration.
 */
export * from "./shared/index.js";
export * from "./backend/index.js";
