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
import { BrowserSettings } from "@decaf-ts/harness-browser/ui";
import { GenuiSettings } from "@decaf-ts/harness-genui/ui";
import { DcfHarnessHooksSettingsComponent } from "@decaf-ts/harness-hooks/ui";
import { DcfHarnessWebhookSettingsComponent } from "@decaf-ts/harness-webhook/ui";
import { MemorySettings } from "@decaf-ts/harness-memory/ui";
import { ModlensSettings } from "@decaf-ts/harness-modlens/ui";
import { TerminalSettings } from "@decaf-ts/harness-terminal/ui";
import { WorkflowPreferences } from "@decaf-ts/harness-workflow/ui";
import {
  normalizeIgnoreFiles,
  normalizeWorkspaceIgnoreFiles,
  type WorkspaceIgnoreFiles,
} from "@decaf-ts/harness-files/shared";
import {
  normalizeBrandingSettings,
  normalizeSkillPreferences,
  normalizeWorkspacePreferences,
  type SkillPreferences,
} from "@decaf-ts/harness/shared";
import type { HarnessPreferencesService } from "@harness/ui";
import { HarnessThemeSettingsComponent } from "@harness/ui";
import type { WorkspacePreferences } from "@decaf-ts/harness/shared";
import type { HarnessApiClient } from "../../services/harness-api.client";
import { resolveHarnessApiToken } from "../../services/harness-api.client";
import { FilesSettings } from "../../models/FilesSettings";
import { BrandingSettings } from "../../models/BrandingSettings";
import { ProvidersSettingsComponent } from "./providers-settings.component";
import {
  SkillPreferencesSettings,
  parseSkillListText,
  skillListToText,
} from "../../models/SkillPreferencesSettings";
import {
  WorkspacePreferencesSettings,
  decodeProviderModel,
  encodeProviderModel,
  setEditorOptionsFromApps,
  setProviderModelOptions,
  workspacePreferencesFromValues,
} from "../../models/WorkspacePreferencesSettings";
import {
  parseIgnoreRulesText,
  parseWorkspaceIgnoreRulesText,
  rulesToText,
  workspaceRulesToText,
} from "../../models/ignore-rules";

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
  /** Decorated settings model rendered by the library renderer (model-backed entries). */
  readonly model?: PluginSettingsModel;
  /**
   * Component rendered through `NgComponentOutlet` by `MainComponent` instead of a model. The
   * values returned by {@link PluginSettingsEntry.load} become its inputs.
   */
  readonly component?: Type<unknown>;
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
    preferences?: HarnessPreferencesService
  ) => Promise<void>;
}

/** Plugins with a settings screen, sorted by label. */
export const PLUGIN_SETTINGS: readonly PluginSettingsEntry[] = [
  {
    key: "hooks",
    label: "settings.menu.hooks",
    component: DcfHarnessHooksSettingsComponent,
    load: async (api) => ({
      apiBaseUrl: api.baseUrl,
      apiToken: resolveHarnessApiToken(),
    }),
  },
  {
    key: "webhooks",
    label: "settings.menu.webhooks",
    component: DcfHarnessWebhookSettingsComponent,
    load: async (api) => ({
      apiBaseUrl: api.baseUrl,
      apiToken: resolveHarnessApiToken(),
    }),
  },
  {
    key: "appearance",
    label: "settings.menu.appearance",
    component: HarnessThemeSettingsComponent,
    // Component inputs: without `load` the page would pass an `id` input.
    load: async () => ({}),
  },
  {
    key: "workspace",
    label: "settings.menu.workspace",
    model: WorkspacePreferencesSettings as unknown as PluginSettingsModel,
    load: async (api) => {
      const document = await api.settings();
      const workspace = normalizeWorkspacePreferences(
        document.values?.["workspace"]
      );
      const providers = await api.aiProviders().catch(() => []);
      const selected = await api.providerDefault().catch(() => null);
      const options: Array<{ value: string; text: string }> = [];
      for (const provider of Array.isArray(providers) ? providers : []) {
        for (const model of provider.models ?? []) {
          options.push({
            value: encodeProviderModel(provider.id, model),
            text: `${provider.label ?? provider.id} / ${model}`,
          });
        }
      }
      if (selected) {
        const value = encodeProviderModel(selected.provider, selected.model);
        if (!options.some((option) => option.value === value)) {
          options.push({
            value,
            text: `${selected.provider} / ${selected.model}`,
          });
        }
      }
      setProviderModelOptions(options);
      const openWith = await api
        .openWithApps({ quiet: true })
        .catch(() => ({ apps: [] as Array<{ id: string; name: string; kind: string; icon: string | null }> }));
      setEditorOptionsFromApps(
        Array.isArray(openWith?.apps) ? openWith.apps : []
      );
      return {
        defaultModel: selected
          ? encodeProviderModel(selected.provider, selected.model)
          : "",
        defaultEditor: workspace.defaultEditor ?? "",
        sidebarCollapse: workspace.sidebarCollapse,
        sidebarActions: workspace.sidebarActions,
        workFolder: workspace.workFolder,
        turnRailThreshold: workspace.turnRailThreshold,
      };
    },
    save: async (api, values, preferences) => {
      const workspace: WorkspacePreferences =
        workspacePreferencesFromValues(values);
      if (preferences) {
        await preferences.saveWorkspace(workspace);
      } else {
        await api.updateSettings({ workspace });
      }
      const selected = decodeProviderModel(values["defaultModel"]);
      if (selected) {
        if (preferences) {
          await preferences.saveDefaultProvider(
            selected.provider,
            selected.model
          );
        } else {
          await api.setProviderDefault(selected.provider, selected.model);
        }
      }
    },
  },
  {
    key: "branding",
    label: "settings.menu.branding",
    model: BrandingSettings as unknown as PluginSettingsModel,
    load: async (api) => {
      const document = await api.settings();
      const branding = normalizeBrandingSettings(document.values?.["branding"]);
      return {
        heroHeadline: branding.heroHeadline,
        heroBadge: branding.heroBadge,
        harnessName: branding.harnessName,
        appTitle: branding.appTitle,
      };
    },
    save: async (api, values, preferences) => {
      const branding = {
        heroHeadline: String(values["heroHeadline"] ?? ""),
        heroBadge: String(values["heroBadge"] ?? ""),
        harnessName: String(values["harnessName"] ?? ""),
        appTitle: String(values["appTitle"] ?? ""),
      };
      if (preferences) {
        await preferences.saveBranding(branding);
      } else {
        await api.updateSettings({ branding });
      }
    },
  },
  {
    key: "skills",
    label: "settings.menu.skills",
    model: SkillPreferencesSettings as unknown as PluginSettingsModel,
    load: async (api) => {
      const document = await api.settings();
      const skills = normalizeSkillPreferences(document.values?.["skills"]);
      return {
        catalogDescriptionMaxLength: skills.catalogDescriptionMaxLength,
        excludedSkills: skillListToText(skills.excludedSkills),
        customRoots: skillListToText(skills.customRoots),
        watch: skills.watch,
      };
    },
    save: async (api, values) => {
      const skills: SkillPreferences = normalizeSkillPreferences({
        catalogDescriptionMaxLength: values["catalogDescriptionMaxLength"],
        excludedSkills: parseSkillListText(values["excludedSkills"]),
        customRoots: parseSkillListText(values["customRoots"]),
        watch: values["watch"] === true,
      });
      await api.updateSettings({ skills });
    },
  },
  {
    key: "providers",
    label: "settings.menu.providers",
    component: ProvidersSettingsComponent,
    load: async (api) => ({
      modelProviders: await api.aiProviders().catch(() => []),
      providerManagement: false,
      editableProviderIds: (
        await api.listCustomProviders().catch(() => [])
      ).map((provider) => provider.id),
    }),
  },
  {
    key: "browser",
    label: "Browser",
    model: BrowserSettings as unknown as PluginSettingsModel,
  },
  {
    key: "files",
    label: "Files",
    model: FilesSettings as unknown as PluginSettingsModel,
    load: async (api) => {
      const files = await api.filesSettings();
      return {
        id: "files",
        enabled: files.enabled,
        ignoreFiles: rulesToText(files.ignoreFiles),
        ignoreFilesConfigured: files.ignoreFilesConfigured === true,
        workspaceIgnoreFiles: workspaceRulesToText(files.workspaceIgnoreFiles),
        ignorePastedMentions: files.ignorePastedMentions !== false,
      };
    },
    save: async (api, values) => {
      const current = await api.filesSettings();
      const ignoreFiles = parseIgnoreRulesText(values["ignoreFiles"]);
      const workspaceIgnoreFiles = parseWorkspaceIgnoreRulesText(
        values["workspaceIgnoreFiles"]
      );
      const ignorePastedMentions = values["ignorePastedMentions"] === true;
      if (
        JSON.stringify(normalizeIgnoreFiles(ignoreFiles)) !==
        JSON.stringify(normalizeIgnoreFiles(current.ignoreFiles ?? []))
      ) {
        await api.saveFilesSetting("ignoreFiles", ignoreFiles);
      }
      if (
        JSON.stringify(normalizeWorkspaceIgnoreFiles(workspaceIgnoreFiles)) !==
        JSON.stringify(
          normalizeWorkspaceIgnoreFiles(
            (current.workspaceIgnoreFiles ?? []) as WorkspaceIgnoreFiles[]
          )
        )
      ) {
        await api.saveFilesSetting("workspaceIgnoreFiles", workspaceIgnoreFiles);
      }
      if (ignorePastedMentions !== (current.ignorePastedMentions !== false)) {
        await api.saveFilesSetting("ignorePastedMentions", ignorePastedMentions);
      }
    },
  },
  {
    key: "genui",
    label: "Gen UI",
    model: GenuiSettings as unknown as PluginSettingsModel,
  },
  {
    key: "memory",
    label: "Memory",
    model: MemorySettings as unknown as PluginSettingsModel,
  },
  {
    key: "modlens",
    label: "Modlens",
    model: ModlensSettings as unknown as PluginSettingsModel,
  },
  {
    key: "terminal",
    label: "Terminal",
    model: TerminalSettings as unknown as PluginSettingsModel,
  },
  {
    key: "workflow",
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
