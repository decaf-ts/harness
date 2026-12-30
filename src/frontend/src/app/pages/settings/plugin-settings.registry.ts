/**
 * @module app/pages/settings/plugin-settings.registry
 * @description Registry of the settings sections (plugin screens and built-in sections).
 * @summary Every settings model and component is imported up front (no runtime injection). The
 * section of a plugin with a settings model exists because the catalogue of the server lists it
 * ({@link settingsEntries}); the others are static and always show, whether or not their plugin is
 * enabled on the server. Each entry names the route key, the label, the decorated model or
 * component-backed section, the loader that turns the server response into model values or
 * component inputs and, when writable, the function that persists the submitted values.
 */
import type { Type } from "@angular/core";
import type { Model } from "@decaf-ts/decorator-validation";
import { getPluginContributions, type PanelContribution } from "@decaf-ts/ui-decorators/plugin";
import { DcfRendererComponent } from "@decaf-ts/for-angular";
import { WEBHOOK_SECTION } from "@decaf-ts/harness-webhook/ui";
import { ProvidersClient, providersApiOf } from "@decaf-ts/harness-providers/ui/shell";
import { FILES_SECTION } from "@decaf-ts/harness-files/ui";
import { DcfHarnessGenuiEnginesComponent } from "@decaf-ts/harness-genui/ui";
import { GENERAL_SECTION, type GeneralSettingsGroup } from "@decaf-ts/harness-core/ui";
import { DcfHarnessWorkspacesApprovalPinComponent } from "@decaf-ts/harness-workspaces/ui";
import { WORKSPACE_SECTION } from "@decaf-ts/harness-workspaces/ui";
import type { HarnessPreferencesService } from "@decaf-ts/harness-core/ui/common";
import type {
  HarnessApiClient,
  HarnessSettingsSection,
} from "../../services/harness-api.client";
import { resolveHarnessApiToken } from "../../services/harness-api.client";
import type { SettingsGroup } from "@decaf-ts/harness-core/ui/shell";
import { HARNESS_PLUGINS } from "../../plugins/plugins.generated";
/** Constructor of a decorated settings model. */
export type PluginSettingsModel = new (
  props?: Record<string, unknown>
) => Model;

/** One settings section: a plugin screen or a built-in section. */
export interface PluginSettingsEntry {
  /** Section key, used in the route `/settings/<key>` (the plugin manifest id for plugin entries). */
  readonly key: string;
  /** Label shown in the menu and as the card title. */
  readonly label: string;
  /** Card title of a section of the catalogue; the one of the model's `@panel` by default. */
  readonly title?: string;
  /** What the section is for, from the catalogue. */
  readonly description?: string;
  /**
   * Manifest id of the plugin that serves the section; absent for the sections of the product core.
   * While that plugin is off the section shows its switch and nothing is read.
   */
  readonly plugin?: string;
  /** Decorated settings model rendered by the library renderer (model-backed entries). */
  readonly model?: PluginSettingsModel;
  /**
   * Component rendered through `NgComponentOutlet` by `MainComponent` instead of a model. The
   * values returned by {@link PluginSettingsEntry.load} become its inputs.
   */
  readonly component?: Type<unknown>;
  /**
   * Component rendered under the form of a model-backed section (for example the extras of the
   * Files plugin), in a card of its own. It receives no inputs; it reaches the server through its own transport.
   */
  readonly below?: Type<unknown>;
  /** Title over a card of {@link PluginSettingsEntry.below}; without it, `below` is drawn in the card of the form. */
  readonly belowHeading?: string;
  /** Component rendered over the form of a model-backed section, in the same card and with no inputs. */
  readonly above?: Type<unknown>;
  /** Order of a section of the catalogue, inside its group. */
  readonly order?: number;
  /** Group of the settings menu; a section with no plugin goes to `tools`. */
  readonly group?: SettingsGroup;
  /** Menu icon; the one of the plugin by default. */
  readonly icon?: string;
  /** Tabs of the section, each one with its own model, load and save. */
  readonly tabs?: readonly PluginSettingsEntry[];
  /**
   * Manifest id of the plugin that the `enabled` switch of the model turns on and off. Unlike
   * {@link PluginSettingsEntry.plugin}, the section opens while that plugin is off.
   */
  readonly switches?: string;
  /**
   * Reads the plugin settings and returns the values handed to the model constructor (or the
   * component inputs for component-backed entries). Absent when the plugin has no REST route for
   * its settings yet: the model then renders with its defaults.
   */
  readonly load?: (api: HarnessApiClient) => Promise<Record<string, unknown>>;
  /**
   * Persists the submitted form values. Absent when the plugin settings screen is read-only.
   */
  readonly save?: (
    api: HarnessApiClient,
    values: Record<string, unknown>,
    preferences?: HarnessPreferencesService,
    /** Names of the fields that changed, given by the sections with `autosave`. */
    changed?: readonly string[]
  ) => Promise<void>;
  /** Fields of the model to draw; all of them when absent. */
  readonly fields?: readonly string[];
  /** Title over the card of a section that is one group among others. */
  readonly heading?: string;
  /** Switch field that opens the form: while it is off only its row shows. */
  readonly gate?: string;
  /** Sections drawn under this one in the same tab, each with its own model, load and save. */
  readonly blocks?: readonly PluginSettingsEntry[];
  /** Whether each change is saved on its own; without it the form has an Update button. */
  readonly autosave?: boolean;
}

/**
 * Place in the settings menu of the sections whose plugin does not declare its group or order.
 * `remote` and `terminal` are kept out of this change while another session edits those plugins.
 */
const MENU_PLACEMENT: Readonly<Record<string, { group: SettingsGroup; order: number }>> = {
  remote: { group: "basics", order: 40 },
  terminal: { group: "tools", order: 20 },
};

/** Group and order of a section, overridden by {@link MENU_PLACEMENT}; a section with no group goes to `tools`. */
const groupOf = (key: string, declared: SettingsGroup | undefined): SettingsGroup =>
  MENU_PLACEMENT[key]?.group ?? declared ?? "tools";
const orderOf = (key: string, declared: number | undefined): number | undefined =>
  MENU_PLACEMENT[key]?.order ?? declared;

/** What the sections ask the providers plugin, on the address and token of the application. */
function providersOf(api: HarnessApiClient) {
  return providersApiOf(
    new ProvidersClient(api.baseUrl, { token: resolveHarnessApiToken(), reads: api.reads })
  );
}

/** Workspace group under the general settings. */
const WORKSPACE_BLOCK: PluginSettingsEntry = {
  ...WORKSPACE_SECTION,
  model: WORKSPACE_SECTION.model as unknown as PluginSettingsModel,
  // The PIN of approvals has rows of its own in the card: turning it off asks the PIN, so autosave cannot do it.
  below: DcfHarnessWorkspacesApprovalPinComponent,
  load: (api) => {
    const providers = providersOf(api);
    return WORKSPACE_SECTION.load({
      ...apiTarget(api),
      reads: api.reads,
      workspaceSettings: () => api.workspaceSettings(),
      aiProviders: providers.aiProviders,
      providerDefault: providers.providerDefault,
    });
  },
  save: (api, values, preferences) =>
    WORKSPACE_SECTION.save(
      api,
      values,
      preferences ?? {
        saveWorkspace: (patch) => api.saveWorkspaceSettings(patch),
        saveDefaultProvider: async (provider, model) => {
          await providersOf(api).setProviderDefault(provider, model);
        },
      }
    ),
};

/** What a plugin class or tab needs to call its routes. */
const apiTarget = (api: HarnessApiClient) => ({
  baseUrl: api.baseUrl,
  token: resolveHarnessApiToken(),
  reads: api.reads,
  pluginStatuses: () => api.pluginStatuses(),
});

/** Tabs that a plugin adds to the page of another, by the key of that page. */
const ADDED_TABS: Readonly<Record<string, readonly PluginSettingsEntry[]>> = {
  [WEBHOOK_SECTION.page]: [
    {
      ...WEBHOOK_SECTION,
      model: WEBHOOK_SECTION.model as unknown as PluginSettingsModel,
      load: (api) => WEBHOOK_SECTION.load(apiTarget(api)),
      save: (api, values) => WEBHOOK_SECTION.save(apiTarget(api), values),
      autosave: true,
    },
  ],
};

/** The section with the tabs other plugins add to it; its own form is the first one. */
const withAddedTabs = (entry: PluginSettingsEntry): PluginSettingsEntry =>
  ADDED_TABS[entry.key] ? { ...entry, tabs: [entry, ...ADDED_TABS[entry.key]] } : entry;

/**
 * Sections of the plugins that draw a layout, sorted by the order of the `@panel` of the plugin class. The
 * server does not know these layouts, so they still come from the generated list.
 */
const LAYOUT_ENTRIES: readonly PluginSettingsEntry[] = HARNESS_PLUGINS.flatMap((plugin) => {
  const { id, layout, constructor } = plugin;
  const panel = getPluginContributions(constructor, "panel")[0] as PanelContribution | undefined;
  const entries: { entry: PluginSettingsEntry; order: number }[] = [];
  if (layout) {
    const order = orderOf(id, panel?.order ?? 0)!;
    entries.push({
      order,
      entry: {
        key: id,
        plugin: id,
        label: panel?.title ?? id,
        order,
        group: groupOf(id, plugin.settingsGroup),
        // A layout is drawn by the renderer, outside the form of the settings models.
        component: DcfRendererComponent,
        load: async () => ({ model: new (await layout())() }),
      },
    });
  }
  for (const section of plugin.sections ?? []) {
    const order = orderOf(section.key, section.order ?? 0)!;
    entries.push({
      order,
      entry: {
        key: section.key,
        plugin: id,
        label: section.title,
        title: section.title,
        icon: section.icon,
        order,
        group: section.group ?? plugin.settingsGroup ?? "tools",
        component: DcfRendererComponent,
        load: async () => ({ model: new (await section.layout())() }),
      },
    });
  }
  return entries;
})
  .sort((left, right) => left.order - right.order)
  .map(({ entry }) => entry);

/**
 * Sections the catalogue of the server lists, in its order. The catalogue says what exists; the class of the plugin
 * with the same id gives the form, its load and its save. A section with no such class is left out.
 */
function publishedEntries(sections: readonly HarnessSettingsSection[]): PluginSettingsEntry[] {
  return sections.flatMap(({ pluginId, title, description, order }): PluginSettingsEntry[] => {
    const plugin = HARNESS_PLUGINS.find(({ id }) => id === pluginId);
    if (!plugin?.settings || plugin.layout) return [];
    return [
      withAddedTabs({
        key: pluginId,
        plugin: pluginId,
        order: orderOf(pluginId, order),
        group: groupOf(pluginId, plugin.settingsGroup),
        label: title,
        title,
        description,
        model: plugin.settings as unknown as PluginSettingsModel,
        load: (api) => plugin.loadSettings(apiTarget(api)),
        save: async (api, values) => void (await plugin.saveSettings(apiTarget(api), values)),
        autosave: true,
        ...(pluginId === "genui"
          ? { below: DcfHarnessGenuiEnginesComponent, belowHeading: "settings.genui.engines.title" }
          : {}),
      }),
    ];
  });
}

/** Files group under the general settings. */
const FILES_BLOCK: PluginSettingsEntry = {
  ...FILES_SECTION,
  model: FILES_SECTION.model as unknown as PluginSettingsModel,
};

/** A group of the core plugin, saved through the store of the application. */
const generalGroup = (group: GeneralSettingsGroup): PluginSettingsEntry => ({
  label: group.heading,
  ...group,
  model: group.model as unknown as PluginSettingsModel,
  save: (api, values, preferences, changed) =>
    group.save(
      api,
      values,
      preferences ?? { saveGeneral: (patch) => api.saveGeneralSettings(patch) },
      changed
    ),
});

/**
 * The General section of the core plugin, with the Workspace and Files groups in its first tab. The core and
 * workspaces plugins cannot be turned off, so their groups name no plugin and never show a switch.
 */
const GENERAL_ENTRY: PluginSettingsEntry = {
  ...GENERAL_SECTION,
  group: "basics",
  order: 0,
  tabs: GENERAL_SECTION.tabs.map((tab) => ({
    ...generalGroup(tab),
    blocks: [
      ...tab.blocks.map(generalGroup),
      ...(tab.key === "general" ? [WORKSPACE_BLOCK, FILES_BLOCK] : []),
    ],
  })),
};

/** Section and tab that hold what an older section showed: its links still work. */
export const SETTINGS_ALIASES: Readonly<Record<string, string>> = {
  workspace: "general#general",
  files: "general#general",
  appearance: "general#theme",
  branding: "general#theme",
  webhooks: "git#webhooks",
};

/** Static sections of the settings menu: General first, then the others. {@link settingsEntries} adds the published ones. */
export const PLUGIN_SETTINGS: readonly PluginSettingsEntry[] = [
  GENERAL_ENTRY,
  // Layout sections come before the hand-written plugin sections, forms after them.
  ...LAYOUT_ENTRIES,
];

/**
 * @description Every section of the settings menu
 * @param {ReadonlyArray<HarnessSettingsSection>} sections - sections listed by the catalogue of the server.
 * @returns {PluginSettingsEntry[]} the static sections, then the published ones, in the catalogue order.
 */
const GROUP_ORDER: readonly SettingsGroup[] = ["basics", "agents", "tools", "data"];

export function settingsEntries(sections: readonly HarnessSettingsSection[]): PluginSettingsEntry[] {
  return [...PLUGIN_SETTINGS, ...publishedEntries(sections)].sort(
    (left, right) =>
      GROUP_ORDER.indexOf(left.group ?? "tools") - GROUP_ORDER.indexOf(right.group ?? "tools") ||
      (left.order ?? 0) - (right.order ?? 0) ||
      left.label.localeCompare(right.label)
  );
}

/** Finds the entry of a section key, among the static ones by default. */
export function findPluginSettings(
  key: string | null,
  entries: readonly PluginSettingsEntry[] = PLUGIN_SETTINGS
): PluginSettingsEntry | undefined {
  return key ? entries.find((entry) => entry.key === key) : undefined;
}
