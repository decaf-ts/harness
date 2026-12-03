/**
 * @module harness-memory/shared
 * @description Shared surface for the memory plugin.
 * @summary Exports the pure contracts, defaults, errors and environment config
 * plus the decorated `MemoryEntry` and `MemorySettings` models. Imported by both
 * the backend registrations and the client contribution plane.
 */
export * from "./config.js";
export * from "./contracts.js";
export * from "./defaults.js";
export * from "./errors.js";
export * from "./models/memory-entry.model.js";
export * from "./models/memory-settings.model.js";
