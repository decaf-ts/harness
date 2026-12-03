/**
 * @module harness-memory/ui
 * @description Client-facing contribution surface for the memory plugin.
 * @summary The Angular widgets remain in `@decaf-ts/for-angular`; this entry
 * exposes the shared decorated models so the harness client contribution plane
 * can resolve the memory plugin by its manifest id without importing the
 * backend services.
 */
export { MemoryEntry } from "../shared/models/memory-entry.model.js";
export { MEMORY_SETTINGS_PANEL_ID, MemorySettings } from "../shared/models/memory-settings.model.js";
