/**
 * @file Browser-safe default constants for the memory plugin.
 * @description The numeric/plain defaults that configure the memory layers,
 * View, snapshot and recall budgets. Kept in their own module (with no Node-only
 * imports) so the client `./ui` entry can import {@link MemoryEnvironment} and
 * render the `memory.settings` panel without pulling `node:crypto`.
 * @summary Every constant here is tagged `@memberOf module:harness-memory`, the
 * plugin's entrypoint module; this file carries no `@module` of its own.
 * @category Plugins
 */

/**
 * @description Default budgets used when composing and bounding a View
 * @summary Frozen defaults for the View budget: 64 KiB of projection, 16
 * routes, 16 actions, 16 evidence items and 16 KiB of evidence characters.
 * Override per environment under `MEMORY__VIEW__...`.
 * @const DEFAULT_MEMORY_VIEW_BUDGET
 * @type {Readonly<Record<string, number>>}
 * @category Plugins
 * @memberOf module:harness-memory
 */
export const DEFAULT_MEMORY_VIEW_BUDGET = Object.freeze({
  maxProjectionCharacters: 64 * 1024,
  maxRoutes: 16,
  maxActions: 16,
  maxEvidenceResults: 16,
  maxEvidenceCharacters: 16 * 1024,
});

/**
 * @description Default maximum entries held in the working layer per session
 * @const DEFAULT_MEMORY_WORKING_MAX_ENTRIES
 * @category Plugins
 * @memberOf module:harness-memory
 */
export const DEFAULT_MEMORY_WORKING_MAX_ENTRIES = 256;

/**
 * @description Default maximum characters projected from the working layer
 * @const DEFAULT_MEMORY_WORKING_MAX_CHARACTERS
 * @category Plugins
 * @memberOf module:harness-memory
 */
export const DEFAULT_MEMORY_WORKING_MAX_CHARACTERS = 32 * 1024;

/**
 * @description Default maximum characters rendered into the prompt snapshot
 * @const DEFAULT_MEMORY_SNAPSHOT_MAX_CHARACTERS
 * @category Plugins
 * @memberOf module:harness-memory
 */
export const DEFAULT_MEMORY_SNAPSHOT_MAX_CHARACTERS = 64 * 1024;

/**
 * @description Default result limit for recall calls
 * @const DEFAULT_MEMORY_RECALL_LIMIT
 * @category Plugins
 * @memberOf module:harness-memory
 */
export const DEFAULT_MEMORY_RECALL_LIMIT = 10;

/**
 * @description Table name of the {@link MemorySettings} model
 * @const MEMORY_SETTINGS_TABLE
 * @type {string}
 * @category Plugins
 * @memberOf module:harness-memory
 */
export const MEMORY_SETTINGS_TABLE = "harness_memory_settings";

/**
 * @description Table name of the {@link MemoryEntry} model
 * @const MEMORY_ENTRY_TABLE
 * @type {string}
 * @category Plugins
 * @memberOf module:harness-memory
 */
export const MEMORY_ENTRY_TABLE = "harness_memory_entries";

/**
 * @description Table name of the {@link MemorySkillVersion} model
 * @const MEMORY_SKILL_VERSION_TABLE
 * @type {string}
 * @category Plugins
 * @memberOf module:harness-memory
 */
export const MEMORY_SKILL_VERSION_TABLE = "harness_memory_skill_versions";

/**
 * @description Table name of the {@link MemorySkillAlias} model
 * @const MEMORY_SKILL_ALIAS_TABLE
 * @type {string}
 * @category Plugins
 * @memberOf module:harness-memory
 */
export const MEMORY_SKILL_ALIAS_TABLE = "harness_memory_skill_aliases";
