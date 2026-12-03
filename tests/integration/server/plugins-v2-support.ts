import { PLUGIN_FIXTURES_ROOT } from "./server-support";
import { libService } from "./terminal-server-support";

export { PLUGIN_FIXTURES_ROOT };

/** The six first-party plugin packages exercised by the loader v2 baseline. */
export const EXISTING_PLUGINS = [
  "@decaf-ts/harness-files",
  "@decaf-ts/harness-genui",
  "@decaf-ts/harness-memory",
  "@decaf-ts/harness-modlens",
  "@decaf-ts/harness-terminal",
  "@decaf-ts/harness-workflow",
];

/**
 * The remaining first-party plugin that still activates through a legacy
 * bundle. `@decaf-ts/harness-files` moved to plugin API v2 in phase 5a
 * (SAA-2210), `@decaf-ts/harness-genui` moved in phase 5b (SAA-2223),
 * `@decaf-ts/harness-memory` moved in phase 5c (SAA-2224),
 * `@decaf-ts/harness-modlens` moved in phase 5d (SAA-2225), and
 * `@decaf-ts/harness-terminal` moved in phase 5e (SAA-2226); those five are
 * asserted separately.
 */
export const LEGACY_BUNDLE_PLUGINS = ["@decaf-ts/harness-workflow"];

/** The files plugin package now on plugin API v2 (phase 5a of SAA-2210). */
export const FILES_PLUGIN = "@decaf-ts/harness-files";

/** The gen-ui plugin package now on plugin API v2 (phase 5b of SAA-2223). */
export const GENUI_PLUGIN = "@decaf-ts/harness-genui";

/** The memory plugin package now on plugin API v2 (phase 5c of SAA-2224). */
export const MEMORY_PLUGIN = "@decaf-ts/harness-memory";

/** The modlens plugin package now on plugin API v2 (phase 5d of SAA-2225). */
export const MODLENS_PLUGIN = "@decaf-ts/harness-modlens";

/** The terminal plugin package now on plugin API v2 (phase 5e of SAA-2226). */
export const TERMINAL_PLUGIN = "@decaf-ts/harness-terminal";

/** v2 decorator + definePlugin fixture (no legacy `bundles` field). */
export const CATALOG_FIXTURE = "harness-catalog-fixture";

/** v2 fixture that re-registers `fixture-panel` to force an `updated` event. */
export const CATALOG_UPDATE_FIXTURE = "harness-catalog-update-fixture";

/** v2 fixture with a catalog panel, a bus listener, and a live timer. */
export const EFFECT_FIXTURE = "harness-effect-fixture";

/** v2 fixture that registers effects and then throws during setup. */
export const FAILING_FIXTURE = "harness-failing-fixture";

export interface CatalogBody {
  catalogRevision: number;
  panels: Array<Record<string, any>>;
  pages: Array<Record<string, any>>;
  flow: Array<Record<string, any>>;
  theme: Array<Record<string, any>>;
  locales: Array<Record<string, any>>;
}

export interface ContributionChange {
  id: string;
  rev: number;
  ids: { added: string[]; updated: string[]; removed: string[] };
  ts: number;
}

/** The live EventBus from the same ESM `@decaf-ts/core` instance as the boot. */
export interface LibEventBus {
  handlerCount(event: string): number;
  dispatch(event: string, payload: unknown): Promise<unknown>;
}

export function libEventBus(): Promise<LibEventBus> {
  return libService<LibEventBus>("harness-event-bus");
}
