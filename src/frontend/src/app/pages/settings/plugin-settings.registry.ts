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
import { BrowserSettings } from "@decaf-ts/harness-browser/ui";
import { GenuiSettings } from "@decaf-ts/harness-genui/ui";
import { DcfHarnessHooksSettingsComponent } from "@decaf-ts/harness-hooks/ui";
import {
  WebhookSettingsClient,
  WebhookSettingsForm,
  webhookFormValues,
  webhookSettingsFromValues,
} from "@decaf-ts/harness-webhook/ui";
import { MemorySettings } from "@decaf-ts/harness-memory/ui";
import { ProvidersClient, providersApiOf } from "@decaf-ts/harness-providers/ui/shell";
import { ModlensSettings } from "@decaf-ts/harness-modlens/ui";
import { WorkflowPreferences } from "@decaf-ts/harness-workflow/ui";
import { GitSettingsPanel } from "@decaf-ts/harness-git/ui/shell";
import {
  DcfHarnessFilesExtrasComponent,
  FilesSettings,
  filesFormValues,
  filesSettingsUpdates,
} from "@decaf-ts/harness-files/ui";
import {
  HarnessError,
  SkillSettings,
  skillPreferencesFromValues,
  skillSettingsValues,
} from "@decaf-ts/harness/shared";
import { GENERAL_SECTION, type GeneralSettingsGroup } from "@decaf-ts/harness-core/ui";
import { WORKSPACE_SECTION } from "@decaf-ts/harness-workspaces/ui";
import type { HarnessPreferencesService } from "@harness/ui";
import {
  DcfHarnessSkillsSettingsComponent,
} from "@harness/ui";
import type {
  HarnessApiClient,
  HarnessSettingsSection,
} from "../../services/harness-api.client";
import { resolveHarnessApiToken } from "../../services/harness-api.client";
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
  /** Title over the card of {@link PluginSettingsEntry.below}. */
  readonly belowHeading?: string;
  /** Component rendered over the form of a model-backed section, in the same card and with no inputs. */
  readonly above?: Type<unknown>;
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

/** What the sections ask the providers plugin, on the address and token of the application. */
function providersOf(api: HarnessApiClient) {
  return providersApiOf(
    new ProvidersClient(api.baseUrl, { token: resolveHarnessApiToken() })
  );
}

/** Workspace group under the general settings. */
const WORKSPACE_BLOCK: PluginSettingsEntry = {
  ...WORKSPACE_SECTION,
  model: WORKSPACE_SECTION.model as unknown as PluginSettingsModel,
  load: (api) => {
    const providers = providersOf(api);
    return WORKSPACE_SECTION.load({
      workspaceSettings: () => api.workspaceSettings(),
      openWithApps: (options) => api.openWithApps(options),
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

/** Git section, as the plugin declares it with `@panel`. */
const GIT_PANEL = getPluginContributions(GitSettingsPanel, "panel")[0];
const GIT_ENTRY: PluginSettingsEntry = {
  key: GIT_PANEL.pluginId!,
  plugin: GIT_PANEL.pluginId,
  label: GIT_PANEL.title!,
  model: GitSettingsPanel.model as unknown as PluginSettingsModel,
  load: (api) =>
    GitSettingsPanel.load({
      baseUrl: api.baseUrl,
      pluginStatuses: () => api.pluginStatuses(),
      aiProviders: providersOf(api).aiProviders,
    }),
  save: (api, values) =>
    GitSettingsPanel.save({ baseUrl: api.baseUrl, token: resolveHarnessApiToken() }, values),
};

/**
 * Sections of the plugins that draw a layout, sorted by the order of the `@panel` of the plugin class. The
 * server does not know these layouts, so they still come from the generated list.
 */
const LAYOUT_ENTRIES: readonly PluginSettingsEntry[] = HARNESS_PLUGINS.flatMap(({ id, layout, constructor }) => {
  if (!layout) return [];
  const panel = getPluginContributions(constructor, "panel")[0] as PanelContribution | undefined;
  const entry: PluginSettingsEntry = {
    key: id,
    plugin: id,
    label: panel?.title ?? id,
    // A layout is drawn by the renderer, outside the form of the settings models.
    component: DcfRendererComponent,
    load: async () => ({ model: new (await layout())() }),
  };
  return [{ entry, order: panel?.order ?? 0 }];
})
  .sort((left, right) => left.order - right.order)
  .map(({ entry }) => entry);

/**
 * Sections the catalogue of the server lists, in its order. The catalogue says what exists; the class of the plugin
 * with the same id gives the form, its load and its save. A section with no such class is left out.
 */
function publishedEntries(sections: readonly HarnessSettingsSection[]): PluginSettingsEntry[] {
  const target = (api: HarnessApiClient) => ({ baseUrl: api.baseUrl, token: resolveHarnessApiToken() });
  return sections.flatMap(({ pluginId, title, description }): PluginSettingsEntry[] => {
    const plugin = HARNESS_PLUGINS.find(({ id }) => id === pluginId);
    if (!plugin?.settings || plugin.layout) return [];
    return [
      {
        key: pluginId,
        plugin: pluginId,
        label: title,
        title,
        description,
        model: plugin.settings as unknown as PluginSettingsModel,
        load: (api) => plugin.loadSettings(target(api)),
        save: async (api, values) => void (await plugin.saveSettings(target(api), values)),
      },
    ];
  });
}

/** Settings of the Files plugin. */
export const FILES_SETTINGS = {
  key: "files",
  plugin: "files",
  label: "settings.general.sections.files",
  model: FilesSettings as unknown as PluginSettingsModel,
  load: async (api) => filesFormValues(await api.filesSettings()),
  save: async (api, values) => {
    for (const update of filesSettingsUpdates(values, await api.filesSettings())) {
      await api.saveFilesSetting(update.field, update.value);
    }
  },
} satisfies PluginSettingsEntry;

/** Values of the Files form while its plugin is off: none of its routes answers. */
const FILES_OFF_VALUES = filesFormValues({
  enabled: false,
  ignoreFiles: [],
  workspaceIgnoreFiles: [],
  excludedPatterns: [],
});

/** Whether the Files values of the form came from the server; the defaults are never saved. */
let filesLoaded = false;

async function filesPluginOn(api: HarnessApiClient): Promise<boolean> {
  const statuses = await api.pluginStatuses().catch(() => []);
  return (
    statuses.find(
      ({ id, name }) => id === "files" || name === "@decaf-ts/harness-files"
    )?.enabled === true
  );
}

/** Files group under the general settings; its switch turns the plugin on. */
const FILES_BLOCK: PluginSettingsEntry = {
  ...FILES_SETTINGS,
  plugin: undefined,
  switches: "files",
  heading: FILES_SETTINGS.label,
  gate: "enabled",
  autosave: true,
  below: DcfHarnessFilesExtrasComponent,
  belowHeading: "harness.files.extras.title",
  load: async (api) => {
    if (!(await filesPluginOn(api))) return FILES_OFF_VALUES;
    const files = await FILES_SETTINGS.load(api);
    filesLoaded = true;
    return { ...files, enabled: true };
  },
  save: async (api, values) => {
    if (values["enabled"] === false || !(await filesPluginOn(api))) return;
    if (!filesLoaded) {
      throw new HarnessError(
        "The file settings were not loaded; open this page again before saving",
        "ConflictError",
        409
      );
    }
    await FILES_SETTINGS.save(api, values);
  },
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
  tabs: GENERAL_SECTION.tabs.map((tab) => ({
    ...generalGroup(tab),
    blocks: [
      ...tab.blocks.map(generalGroup),
      ...(tab.key === "general" ? [WORKSPACE_BLOCK, FILES_BLOCK] : []),
    ],
  })),
};

/** Tab of the General section that holds what an older section showed: its links still work. */
export const SETTINGS_ALIASES: Readonly<Record<string, string>> = {
  workspace: "general",
  files: "general",
  appearance: "theme",
  branding: "theme",
};

/** Static sections of the settings menu: General first, then the others. {@link settingsEntries} adds the published ones. */
export const PLUGIN_SETTINGS: readonly PluginSettingsEntry[] = [
  GENERAL_ENTRY,
  {
    key: "hooks",
    plugin: "hooks",
    label: "settings.menu.hooks",
    component: DcfHarnessHooksSettingsComponent,
    load: async (api) => ({
      apiBaseUrl: api.baseUrl,
      apiToken: resolveHarnessApiToken(),
    }),
  },
  {
    key: "webhooks",
    plugin: "webhook",
    label: "settings.menu.webhooks",
    model: WebhookSettingsForm as unknown as PluginSettingsModel,
    load: async (api) =>
      webhookFormValues(
        await new WebhookSettingsClient(api.baseUrl, {
          token: resolveHarnessApiToken(),
        }).settings()
      ),
    save: async (api, values) => {
      await new WebhookSettingsClient(api.baseUrl, {
        token: resolveHarnessApiToken(),
      }).saveConfig(webhookSettingsFromValues(values));
    },
  },
  {
    key: "skills",
    label: "settings.menu.skills",
    model: SkillSettings as unknown as PluginSettingsModel,
    below: DcfHarnessSkillsSettingsComponent,
    load: async (api) => skillSettingsValues(await api.skillPreferences()),
    save: async (api, values) =>
      api.saveSkillPreferences(
        skillPreferencesFromValues(values, await api.skillPreferences())
      ),
  },
  // Layout sections come before the hand-written plugin sections, forms after them.
  ...LAYOUT_ENTRIES,
  {
    key: "browser",
    plugin: "browser",
    label: "Browser",
    model: BrowserSettings as unknown as PluginSettingsModel,
    load: async (api) => ({ chromePath: "", outputDir: "", ...(await api.browserSettings()), id: "browser" }),
    save: async (api, values) => {
      // The form gives text for every input; the server takes numbers as numbers.
      const numbers = new Set([
        "viewportWidth",
        "viewportHeight",
        "toolTimeoutMs",
        "maxWaitSeconds",
        "scriptMaxLines",
        "scriptMaxBytes",
        "maxContextDeltas",
      ]);
      await api.saveBrowserSettings(
        Object.fromEntries(
          Object.entries(values)
            .filter(([key, value]) => key !== "id" && value !== undefined && value !== null)
            .map(([key, value]) => [key, numbers.has(key) ? Number(value) : value]),
        ),
      );
    },
  },
  {
    key: "genui",
    plugin: "genui",
    label: "Gen UI",
    model: GenuiSettings as unknown as PluginSettingsModel,
  },
  {
    key: "memory",
    plugin: "memory",
    label: "Memory",
    model: MemorySettings as unknown as PluginSettingsModel,
  },
  {
    key: "modlens",
    plugin: "modlens",
    label: "Modlens",
    model: ModlensSettings as unknown as PluginSettingsModel,
  },
  GIT_ENTRY,
  {
    key: "workflow",
    plugin: "workflow",
    label: "Workflow",
    model: WorkflowPreferences as unknown as PluginSettingsModel,
    load: async (api) => {
      const workflow = await api.workflowPreferences();
      return {
        id: "workflow",
        potetoDefault: workflow.potetoDefault,
        budget: workflow.budget,
        restrictSubagentModels: workflow.restrictSubagentModels === true,
        checkpointContextPercent: workflow.checkpoint?.contextPercent,
        checkpointTriggerTurns: workflow.checkpoint?.triggerTurns,
        checkpointRepeatTurns: workflow.checkpoint?.repeatTurns,
        updatedAt: workflow.updatedAt,
      };
    },
    save: async (api, values) => {
      const rawBudget = values["budget"];
      const budget =
        typeof rawBudget === "string" ? rawBudget.trim() : "";
      await api.updateWorkflowPreferences({
        potetoDefault: values["potetoDefault"] === true,
        budget: budget ? budget : null,
        restrictSubagentModels: values["restrictSubagentModels"] === true,
        checkpoint: {
          contextPercent: Number(values["checkpointContextPercent"]),
          triggerTurns: Number(values["checkpointTriggerTurns"]),
          repeatTurns: Number(values["checkpointRepeatTurns"]),
        },
      });
    },
  },
];

/**
 * @description Every section of the settings menu
 * @param {ReadonlyArray<HarnessSettingsSection>} sections - sections listed by the catalogue of the server.
 * @returns {PluginSettingsEntry[]} the static sections, with the published ones after Git.
 */
export function settingsEntries(sections: readonly HarnessSettingsSection[]): PluginSettingsEntry[] {
  const entries = [...PLUGIN_SETTINGS];
  entries.splice(entries.indexOf(GIT_ENTRY) + 1, 0, ...publishedEntries(sections));
  return entries;
}

/** Finds the entry of a section key, among the static ones by default. */
export function findPluginSettings(
  key: string | null,
  entries: readonly PluginSettingsEntry[] = PLUGIN_SETTINGS
): PluginSettingsEntry | undefined {
  return key ? entries.find((entry) => entry.key === key) : undefined;
}
