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
import {
  WebhookSettingsClient,
  WebhookSettingsForm,
  webhookFormValues,
  webhookSettingsFromValues,
} from "@decaf-ts/harness-webhook/ui";
import { MemorySettings } from "@decaf-ts/harness-memory/ui";
import { ModlensSettings } from "@decaf-ts/harness-modlens/ui";
import {
  TerminalPtyClient,
  TerminalSettings,
  terminalSettingsFromValues,
} from "@decaf-ts/harness-terminal/ui";
import { WorkflowPreferences } from "@decaf-ts/harness-workflow/ui";
import {
  GIT_COMMIT_MODEL_DEFAULT,
  GitSettings,
  normalizeGitSettings,
  setGitCommitModelOptions,
  type GitCommitModelOption,
} from "@decaf-ts/harness-git/ui";
import {
  normalizeIgnoreFiles,
  normalizeWorkspaceIgnoreFiles,
  type WorkspaceIgnoreFiles,
} from "@decaf-ts/harness-files/shared";
import { DcfHarnessFilesExtrasComponent } from "@decaf-ts/harness-files/ui";
import {
  GeneralPreferences,
  HarnessError,
  SkillSettings,
  generalPreferencesFromValues,
  normalizeBrandingSettings,
  normalizeGeneralPreferences,
  normalizeWorkspacePreferences,
  skillPreferencesFromValues,
  skillSettingsValues,
} from "@decaf-ts/harness/shared";
import { DCF_LANG_STORAGE_KEY, NgxStorage } from "@decaf-ts/for-angular";
import type { HarnessPreferencesService } from "@harness/ui";
import {
  CustomCommandsClient,
  DcfHarnessCommandsSettingsComponent,
  DcfHarnessSkillsSettingsComponent,
  HarnessThemeSettingsComponent,
} from "@harness/ui";
import type { WorkspacePreferences } from "@decaf-ts/harness/shared";
import type { HarnessApiClient } from "../../services/harness-api.client";
import { resolveHarnessApiToken } from "../../services/harness-api.client";
import { FilesSettings } from "../../models/FilesSettings";
import { GeneralSettings } from "../../models/GeneralSettings";
import { BrandingSettings } from "../../models/BrandingSettings";
import { ProvidersSettingsComponent } from "./providers-settings.component";
import {
  WorkspacePreferencesSettings,
  decodeProviderModel,
  encodeProviderModel,
  setEditorOptionsFromApps,
  setProviderModelOptions,
  workspacePreferencesFromValues,
} from "../../models/WorkspacePreferencesSettings";
import {
  idsToText,
  parseIdsText,
  parseIgnoreRulesText,
  parsePatternsText,
  parseWorkspaceIgnoreRulesText,
  patternsToText,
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
    /** Paths of the fields that changed (`model.field`), given by the sections with `autosave`. */
    changed?: readonly string[]
  ) => Promise<void>;
  /** Whether each change is saved on its own; without it the form has an Update button. */
  readonly autosave?: boolean;
}

/** Terminal settings the form was filled with; a save sends only what differs. */
let loadedTerminalSettings:
  | Awaited<ReturnType<TerminalPtyClient["getSettings"]>>
  | undefined;

/** Workspace part of the General tab. */
const WORKSPACE_SETTINGS = {
  key: "workspace",
  label: "settings.general.sections.workspace",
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
} satisfies PluginSettingsEntry;

/** Files plugin part of the General tab. */
export const FILES_SETTINGS = {
  key: "files",
  plugin: "files",
  label: "settings.general.sections.files",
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
      excludedPatterns: patternsToText(
        files.excludedPatterns ?? [".DS_Store", "Thumbs.db"]
      ),
      compactFolders: files.compactFolders === true,
      gitGutter: files.gitGutter !== false,
      pinnedApps: idsToText(files.pinnedApps ?? []),
      openInPlace: files.openInPlace === true,
      askUnsaved: files.askUnsaved === true,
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
    const excludedPatterns = parsePatternsText(values["excludedPatterns"]);
    const excludedCurrent = current.excludedPatterns ?? [".DS_Store", "Thumbs.db"];
    if (JSON.stringify(excludedPatterns) !== JSON.stringify(excludedCurrent)) {
      await api.saveFilesSetting("excludedPatterns", excludedPatterns);
    }
    const compactFolders = values["compactFolders"] === true;
    if (compactFolders !== (current.compactFolders === true)) {
      await api.saveFilesSetting("compactFolders", compactFolders);
    }
    const gitGutter = values["gitGutter"] !== false;
    if (gitGutter !== (current.gitGutter !== false)) {
      await api.saveFilesSetting("gitGutter", gitGutter);
    }
    const pinnedApps = parseIdsText(values["pinnedApps"]);
    if (JSON.stringify(pinnedApps) !== JSON.stringify(current.pinnedApps ?? [])) {
      await api.saveFilesSetting("pinnedApps", pinnedApps);
    }
    const openInPlace = values["openInPlace"] === true;
    if (openInPlace !== (current.openInPlace === true)) {
      await api.saveFilesSetting("openInPlace", openInPlace);
    }
    const askUnsaved = values["askUnsaved"] === true;
    if (askUnsaved !== (current.askUnsaved === true)) {
      await api.saveFilesSetting("askUnsaved", askUnsaved);
    }
  },
} satisfies PluginSettingsEntry;

/** Values of the Files form while its plugin is off: none of its routes answers. */
const FILES_OFF_VALUES = {
  id: "files",
  enabled: false,
  ignoreFiles: "",
  ignoreFilesConfigured: false,
  workspaceIgnoreFiles: "",
  ignorePastedMentions: true,
  excludedPatterns: "",
  compactFolders: false,
  gitGutter: true,
  pinnedApps: "",
  openInPlace: false,
  askUnsaved: false,
};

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

/** General tab: globals, workspace and Files in one form, each saved where it always was. */
const GENERAL_TAB: PluginSettingsEntry = {
  key: "general",
  label: "settings.general.tabs.general",
  model: GeneralSettings as unknown as PluginSettingsModel,
  switches: "files",
  autosave: true,
  below: DcfHarnessFilesExtrasComponent,
  load: async (api) => {
    const document = await api.settings();
    const preferences = normalizeGeneralPreferences(
      document.values?.["preferences"]
    );
    const workspace = await WORKSPACE_SETTINGS.load(api);
    const filesOn = await filesPluginOn(api);
    const files = filesOn
      ? { ...(await FILES_SETTINGS.load(api)), enabled: true }
      : FILES_OFF_VALUES;
    if (filesOn) filesLoaded = true;
    return {
      preferences: Object.assign(new GeneralPreferences(), preferences, {
        sessionPermission: preferences.sessionPermission || "server",
        language:
          preferences.language ||
          (await NgxStorage.get(DCF_LANG_STORAGE_KEY)) ||
          "en",
      }),
      workspace: Object.assign(new WorkspacePreferencesSettings(), workspace),
      files: Object.assign(new FilesSettings(), files),
    };
  },
  save: async (api, values, preferences, changed) => {
    const part = (key: string) => (values[key] ?? {}) as Record<string, unknown>;
    const touched = (path: string): boolean =>
      !changed || changed.some((field) => field === path || field.startsWith(`${path}.`));
    const saveFiles =
      touched("files") &&
      part("files")["enabled"] !== false &&
      (await filesPluginOn(api));
    if (saveFiles && !filesLoaded) {
      throw new HarnessError(
        "The file settings were not loaded; open this page again before saving",
        "ConflictError",
        409
      );
    }
    if (touched("preferences")) {
      // Only what changed: the language button of the sidebar writes the same group.
      const general = Object.fromEntries(
        Object.entries(generalPreferencesFromValues(part("preferences"))).filter(
          // The Theme tab saves the font size.
          ([field]) => field !== "fontSize" && touched(`preferences.${field}`)
        )
      );
      if (preferences) await preferences.saveGeneral(general);
      else await api.updateSettings({ preferences: general });
    }
    if (touched("workspace"))
      await WORKSPACE_SETTINGS.save(api, part("workspace"), preferences);
    if (saveFiles) await FILES_SETTINGS.save(api, part("files"));
  },
};

/** Theme tab: palette and mode, then the form with the font size and the branding. */
const THEME_TAB: PluginSettingsEntry = {
  key: "theme",
  label: "settings.general.tabs.theme",
  above: HarnessThemeSettingsComponent,
  autosave: true,
  model: BrandingSettings as unknown as PluginSettingsModel,
  load: async (api) => {
    const document = await api.settings();
    const branding = normalizeBrandingSettings(document.values?.["branding"]);
    return {
      fontSize: normalizeGeneralPreferences(document.values?.["preferences"])
        .fontSize,
      heroHeadline: branding.heroHeadline,
      heroBadge: branding.heroBadge,
      harnessName: branding.harnessName,
      appTitle: branding.appTitle,
    };
  },
  save: async (api, values, preferences, changed) => {
    if (!changed || changed.includes("fontSize")) {
      const { fontSize } = normalizeGeneralPreferences({
        fontSize: values["fontSize"],
      });
      if (preferences) await preferences.saveGeneral({ fontSize });
      else await api.updateSettings({ preferences: { fontSize } });
    }
    if (changed?.every((field) => field === "fontSize")) return;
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
};

/** Tab of the General section that holds what an older section showed: its links still work. */
export const SETTINGS_ALIASES: Readonly<Record<string, string>> = {
  workspace: GENERAL_TAB.key,
  files: GENERAL_TAB.key,
  appearance: THEME_TAB.key,
  branding: THEME_TAB.key,
};

/** Sections of the settings menu: General first, then the others. */
export const PLUGIN_SETTINGS: readonly PluginSettingsEntry[] = [
  {
    key: "general",
    label: "settings.menu.general",
    icon: "ti-settings",
    tabs: [GENERAL_TAB, THEME_TAB],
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
  {
    key: "git",
    plugin: "git",
    label: "Git",
    model: GitSettings as unknown as PluginSettingsModel,
    load: async (api) => {
      const statuses = await api.pluginStatuses().catch(() => []);
      const status = statuses.find(
        (row) => row.id === "git" || row.name === "@decaf-ts/harness-git"
      ) as
        | { enabled?: boolean; config?: { current?: Record<string, unknown> } }
        | undefined;
      const current = status?.config?.current ?? {};
      const providers = await api.aiProviders().catch(() => []);
      const options: GitCommitModelOption[] = [
        {
          value: GIT_COMMIT_MODEL_DEFAULT,
          text: "harness.git.settings.commitModel.options.default",
        },
      ];
      const seen = new Set<string>([GIT_COMMIT_MODEL_DEFAULT]);
      for (const provider of Array.isArray(providers) ? providers : []) {
        for (const model of provider.models ?? []) {
          const value = `${provider.id}/${model}`;
          if (seen.has(value)) continue;
          seen.add(value);
          options.push({
            value,
            text: `${provider.label ?? provider.id} / ${model}`,
          });
        }
      }
      const settings = normalizeGitSettings(current);
      // A stored pick the catalogue no longer lists stays visible and selectable.
      if (settings.commitModel !== "" && !seen.has(settings.commitModel)) {
        options.push({
          value: settings.commitModel,
          text: settings.commitModel,
        });
      }
      setGitCommitModelOptions(options);
      return {
        id: "git",
        enabled: status?.enabled !== false,
        ...settings,
        commitModel: settings.commitModel || GIT_COMMIT_MODEL_DEFAULT,
      };
    },
    save: async (api, values) => {
      const config = normalizeGitSettings({
        autoIsolate: values["autoIsolate"],
        autoBaseline: values["autoBaseline"],
        worktreesPath: values["worktreesPath"],
        agentTool: values["agentTool"],
        commitAiEnabled: values["commitAiEnabled"],
        commitModel:
          values["commitModel"] === GIT_COMMIT_MODEL_DEFAULT ? "" : values["commitModel"],
      });
      // Normalizing would replace a refused folder by the default and report success: the server
      // gets the typed text and refuses it.
      if (typeof values["worktreesPath"] === "string") {
        config.worktreesPath = values["worktreesPath"];
      }
      const token = resolveHarnessApiToken();
      const response = await fetch(`${api.baseUrl}/plugins/git/config`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ config, merge: true }),
      });
      if (response.ok) return;
      let message = `Could not save the Git settings (${response.status})`;
      try {
        const body = (await response.json()) as { message?: unknown; error?: unknown };
        const reason = body?.message ?? body?.error;
        if (typeof reason === "string" && reason.length > 0) {
          message = reason;
        }
      } catch {
        // Keep the status message when the body is not JSON.
      }
      throw new HarnessError(message, "ValidationError", response.status);
    },
  },
  {
    key: "terminal",
    plugin: "terminal",
    label: "Terminal",
    model: TerminalSettings as unknown as PluginSettingsModel,
    load: async (api) => {
      loadedTerminalSettings = await new TerminalPtyClient(api.baseUrl, {
        token: resolveHarnessApiToken(),
      }).getSettings();
      return { ...loadedTerminalSettings, id: "terminal" };
    },
    save: async (api, values) => {
      loadedTerminalSettings = await new TerminalPtyClient(api.baseUrl, {
        token: resolveHarnessApiToken(),
      }).saveSettings(
        terminalSettingsFromValues(values, loadedTerminalSettings)
      );
    },
  },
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
