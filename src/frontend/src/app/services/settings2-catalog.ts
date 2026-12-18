/**
 * @module app/services/settings2-catalog
 * @description Pure catalog helpers shared by the settings2 page and its sidebar menu.
 * @summary A settings panel is a catalog `panel` contribution owned by a plugin whose id is
 * exactly `<pluginId>.settings`. Helpers filter, order and group those panels by plugin and
 * humanize the plugin id into a menu label.
 */
import type { PanelContribution } from '@decaf-ts/ui-decorators/plugin';
import type { HarnessContributionCatalog } from './harness-api.client';

/** Uniform sidebar icon for every plugin entry (Tabler sprite name used by the shell). */
export const SETTINGS2_PLUGIN_ICON = 'ti-puzzle';

/**
 * @description Tests whether a catalog panel is a plugin settings panel.
 * @summary Rule derived from the live catalog: `kind === 'panel'`, a non-empty `pluginId`,
 * and `id === '<pluginId>.settings'`.
 * @param {PanelContribution} panel - Catalog panel contribution.
 * @returns {boolean} True when the panel is the settings panel of its plugin.
 */
export function isSettingsPanel(panel: PanelContribution): boolean {
  const pluginId = panel.pluginId;
  return (
    panel.kind === 'panel' &&
    typeof pluginId === 'string' &&
    pluginId.length > 0 &&
    panel.id === `${pluginId}.settings`
  );
}

/**
 * @description Settings panels of a catalog ordered by `order`, `weight` then id.
 * @param {HarnessContributionCatalog | null | undefined} catalog - Contribution catalog.
 * @returns {PanelContribution[]} Ordered settings panels.
 */
export function settingsPanels(
  catalog: HarnessContributionCatalog | null | undefined,
): PanelContribution[] {
  if (!catalog || !Array.isArray(catalog.panels)) return [];
  return catalog.panels
    .filter(isSettingsPanel)
    .slice()
    .sort((left, right) => {
      const order = (left.order ?? 0) - (right.order ?? 0);
      if (order !== 0) return order;
      const weight = (left.weight ?? 0) - (right.weight ?? 0);
      if (weight !== 0) return weight;
      return left.id.localeCompare(right.id);
    });
}

/**
 * @description Settings panels owned by one plugin.
 * @param {HarnessContributionCatalog | null | undefined} catalog - Contribution catalog.
 * @param {string | null | undefined} pluginId - Plugin manifest id.
 * @returns {PanelContribution[]} Settings panels of that plugin.
 */
export function settingsPanelsForPlugin(
  catalog: HarnessContributionCatalog | null | undefined,
  pluginId: string | null | undefined,
): PanelContribution[] {
  if (!pluginId) return [];
  return settingsPanels(catalog).filter((panel) => panel.pluginId === pluginId);
}

/**
 * @description Distinct plugin ids that expose a settings panel, alphabetical by label.
 * @param {HarnessContributionCatalog | null | undefined} catalog - Contribution catalog.
 * @returns {Array<{ id: string; label: string }>} Plugin entries sorted by label.
 */
export function settingsPlugins(
  catalog: HarnessContributionCatalog | null | undefined,
): Array<{ id: string; label: string }> {
  const ids = new Set<string>();
  for (const panel of settingsPanels(catalog)) {
    if (panel.pluginId) ids.add(panel.pluginId);
  }
  return [...ids]
    .map((id) => ({ id, label: settingsPluginLabel(id) }))
    .sort((left, right) => left.label.localeCompare(right.label));
}

/**
 * @description Turns a plugin id into a human-readable label.
 * @summary Copied from `settings-menu.ts` (`pluginLabel`): tokens split on `-`/`_`/`.`/spaces
 * are title-cased with UI/AI/GitHub/Gen UI casing preserved.
 * @param {string} pluginId - Plugin manifest id.
 * @returns {string} Display label.
 */
export function settingsPluginLabel(pluginId: string): string {
  return pluginId
    .split(/[._\-\s]+/)
    .filter(Boolean)
    .map((token) => {
      const lower = token.toLowerCase();
      if (lower === 'ui' || lower === 'ai') return lower.toUpperCase();
      if (lower === 'github') return 'GitHub';
      if (lower === 'genui') return 'Gen UI';
      return token.charAt(0).toUpperCase() + token.slice(1);
    })
    .join(' ');
}
