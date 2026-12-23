/**
 * @module app/pages/settings/plugin-settings.registry
 * @description Static registry of the settings sections (plugin screens and built-in sections).
 * @summary Every settings model and component is imported up front (no runtime injection), so the
 * settings menu and the settings card always show every section, whether or not its plugin is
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
import { GeneralSettings, SETTINGS_TABS } from "@decaf-ts/harness-core/ui";
import { WORKSPACE_SECTION, WorkspaceSettings } from "@decaf-ts/harness-workspaces/ui";
import type { HarnessPreferencesService } from "@harness/ui";
import {
  CustomCommandsClient,
  DcfHarnessCommandsSettingsComponent,
  DcfHarnessSkillsSettingsComponent,
} from "@harness/ui";
import type { HarnessApiClient } from "../../services/harness-api.client";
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
   * Files plugin). It receives no inputs; it reaches the server through its own transport.
   */
  readonly below?: Type<unknown>;
  /** Component rendered over the form of a model-backed section, with no inputs. */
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
  /** Title over the rows of a section that is one group among others. */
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
  model: WorkspaceSettings as unknown as PluginSettingsModel,
  heading: WORKSPACE_SECTION.label,
  autosave: true,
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
 * Sections of the plugins of the generated list, sorted by the order of their `@panel`: the one of the settings
 * model, which gives a form, or the one of the plugin class, which gives its layout.
 */
const PLUGIN_ENTRIES: readonly PluginSettingsEntry[] = HARNESS_PLUGINS.flatMap((plugin) => {
  const { settings: model, layout } = plugin;
  const declaring = layout ? plugin.constructor : model;
  if (!declaring) return [];
  const panel = getPluginContributions(declaring, "panel")[0] as PanelContribution | undefined;
  const target = (api: HarnessApiClient) => ({ baseUrl: api.baseUrl, token: resolveHarnessApiToken() });
  const entry: PluginSettingsEntry = {
    key: plugin.id,
    plugin: plugin.id,
    label: panel?.title ?? plugin.id,
    ...(layout
      ? // A layout is drawn by the renderer, outside the form of the settings models.
        { component: DcfRendererComponent, load: async () => ({ model: new (await layout())() }) }
      : {
          model: model as unknown as PluginSettingsModel,
          load: (api) => plugin.loadSettings(target(api)),
          save: async (api, values) => void (await plugin.saveSettings(target(api), values)),
        }),
  };
  return [{ entry, order: panel?.order ?? 0 }];
})
  .sort((left, right) => left.order - right.order)
  .map(({ entry }) => entry);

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

/**
 * Tabs of the core plugin; Workspace and Files are drawn under the general settings. The core and
 * workspaces plugins cannot be turned off, so their groups name no plugin and never show a switch.
 */
const GENERAL_TABS: readonly PluginSettingsEntry[] = SETTINGS_TABS.map((tab) => ({
  ...tab,
  model: GeneralSettings as unknown as PluginSettingsModel,
  autosave: true,
  save: (api, values, preferences, changed) =>
    tab.save(
      api,
      values,
      preferences ?? { saveGeneral: (patch) => api.saveGeneralSettings(patch) },
      changed
    ),
  ...(tab.key === "general" && {
    blocks: [WORKSPACE_BLOCK, FILES_BLOCK],
  }),
}));

/** Tab of the General section that holds what an older section showed: its links still work. */
export const SETTINGS_ALIASES: Readonly<Record<string, string>> = {
  workspace: "general",
  files: "general",
  appearance: "theme",
  branding: "theme",
};

/** Sections of the settings menu: General first, then the others. */
export const PLUGIN_SETTINGS: readonly PluginSettingsEntry[] = [
  {
    key: "general",
    label: "settings.menu.general",
    icon: "ti-settings",
    tabs: GENERAL_TABS,
  },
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
  {
    key: "commands",
    label: "settings.menu.commands",
    component: DcfHarnessCommandsSettingsComponent,
    load: async (api) => ({
      transport: new CustomCommandsClient(
        api.baseUrl,
        resolveHarnessApiToken()
      ),
    }),
  },
  // Layout sections come before the hand-written plugin sections, forms after them.
  ...PLUGIN_ENTRIES.filter((entry) => entry.component),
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
  ...PLUGIN_ENTRIES.filter((entry) => entry.model),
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

/** Finds the registry entry of a plugin key. */
export function findPluginSettings(
  key: string | null
): PluginSettingsEntry | undefined {
  return key ? PLUGIN_SETTINGS.find((entry) => entry.key === key) : undefined;
}
