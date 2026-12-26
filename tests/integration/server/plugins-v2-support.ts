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
 * Plugins that still activate through a legacy `bundles` manifest field.
 * All six first-party plugins are now on plugin API v2: files moved in phase
 * 5a (SAA-2210), gen-ui in 5b (SAA-2223), memory in 5c (SAA-2224), modlens in
 * 5d (SAA-2225), terminal in 5e (SAA-2226), and workflow in 5f (SAA-2227).
 */
export const LEGACY_BUNDLE_PLUGINS: string[] = [];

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

/** The workflow plugin package now on plugin API v2 (phase 5f of SAA-2227). */
export const WORKFLOW_PLUGIN = "@decaf-ts/harness-workflow";

/** v2 decorator + definePlugin fixture (no legacy `bundles` field). */
export const CATALOG_FIXTURE = "harness-catalog-fixture";

/** v2 fixture that re-registers `fixture-panel` to force an `updated` event. */
export const CATALOG_UPDATE_FIXTURE = "harness-catalog-update-fixture";

/** v2 fixture with a catalog panel, a bus listener, and a live timer. */
export const EFFECT_FIXTURE = "harness-effect-fixture";

/** v2 fixture that registers effects and then throws during setup. */
export const FAILING_FIXTURE = "harness-failing-fixture";

/** v2 fixture whose entry exports an `@llmProvider`-decorated service. */
export const LLM_PROVIDER_FIXTURE = "harness-llm-provider-fixture";

/** Provider id contributed by the `@llmProvider` fixture. */
export const LLM_PROVIDER_FIXTURE_ID = "fixture-contributed";

/** The panel the locked chat plugin contributes to the catalog. */
export const CHAT_SKILL_SOURCE_PANEL = {
  id: "skill.source",
  pluginId: "chat",
  slot: "sidebar.right.pane.tab",
  title: "Skill source preview",
  description: "Shows the source of a skill opened from a skill chip in the chat.",
  order: 40,
  kind: "panel",
  component: "ChatSkillSourcePanel",
};

/** The settings panel the locked side-panel plugin contributes to the catalog. */
export const SIDE_PANEL_SETTINGS_PANEL = {
  id: "side-panel.settings",
  pluginId: "side-panel",
  slot: "sidebar",
  title: "sidePanel.settings.title",
  description: "sidePanel.settings.description",
  order: 55,
  kind: "panel",
  component: "SidePanelSettings",
};

export interface CatalogBody {
  catalogRevision: number;
  panels: Array<Record<string, any>>;
  pages: Array<Record<string, any>>;
  flow: Array<Record<string, any>>;
  theme: Array<Record<string, any>>;
  locales: Array<Record<string, any>>;
  llmProviders?: Array<Record<string, any>>;
  settings?: Array<Record<string, any>>;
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
