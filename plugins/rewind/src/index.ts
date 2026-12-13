/**
 * @module harness-rewind
 * @description Session rewind/retract backend for the decaf harness
 * @summary v2 plugin package. `shared/` holds the pure contracts and the
 * `BaseError` hierarchy, and `backend/` holds the `RewindService`, the
 * `RewindController`, and the bundle registration. The package entry exports
 * both surfaces; the loader v2 scans it for the `rewindBundle` registration.
 * @category Plugins
 */
export * from "./shared/index";
export * from "./backend/index";
