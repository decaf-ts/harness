/**
 * @module harness-memory/shared
 * @description Shared surface for the memory plugin.
 * @summary Exports the pure contracts, defaults, errors and environment config
 * plus the decorated `MemoryEntry` and `MemorySettings` models. Imported by both
 * the backend registrations and the client contribution plane.
 */
export * from "./config";
export * from "./contracts";
export * from "./defaults";
export * from "./errors";
export * from "./models/MemoryEntry";
export * from "./models/MemorySettings";
export * from "./models/MemorySkillAlias";
export * from "./models/MemorySkillVersion";
