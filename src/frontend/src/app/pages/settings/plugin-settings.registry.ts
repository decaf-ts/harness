/**
 * @module app/pages/settings/plugin-settings.registry
 * @description Static registry of the plugins that have a settings screen.
 * @summary Every plugin settings model is imported up front (no runtime injection), so the settings
 * menu and the settings card always show every plugin, whether or not the plugin is enabled on the
 * server. Each entry names the plugin route key, the label, the decorated model, the parser that
 * turns the server response into model values and, when writable, the function that persists the
 * submitted values.
 */
import type { Model } from "@decaf-ts/decorator-validation";
import { BrowserSettings } from "@decaf-ts/harness-browser/ui";
import { GenuiSettings } from "@decaf-ts/harness-genui/ui";
import { MemorySettings } from "@decaf-ts/harness-memory/ui";
import { ModlensSettings } from "@decaf-ts/harness-modlens/ui";
import { TerminalSettings } from "@decaf-ts/harness-terminal/ui";
import { WorkflowPreferences } from "@decaf-ts/harness-workflow/ui";
import {
  normalizeIgnoreFiles,
  normalizeWorkspaceIgnoreFiles,
  type WorkspaceIgnoreFiles,
} from "@decaf-ts/harness-files/shared";
import type { HarnessApiClient } from "../../services/harness-api.client";
import { FilesSettings } from "../../models/FilesSettings";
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

/** One plugin with a settings screen. */
export interface PluginSettingsEntry {
  /** Plugin manifest id, used in the route `/settings/<key>`. */
  readonly key: string;
  /** Label shown in the menu and as the card title. */
  readonly label: string;
  /** Decorated settings model rendered by the library renderer. */
  readonly model: PluginSettingsModel;
  /**
   * Reads the plugin settings and returns the values handed to the model constructor. Absent when the
   * plugin has no REST route for its settings yet: the model then renders with its defaults.
   */
  readonly load?: (api: HarnessApiClient) => Promise<Record<string, unknown>>;
  /**
   * Persists the submitted form values. Absent when the plugin settings screen is read-only.
   */
  readonly save?: (api: HarnessApiClient, values: Record<string, unknown>) => Promise<void>;
}

/** Plugins with a settings screen, sorted by label. */
export const PLUGIN_SETTINGS: readonly PluginSettingsEntry[] = [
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
        updatedAt: workflow.updatedAt,
      };
    },
  },
];

/** Finds the registry entry of a plugin key. */
export function findPluginSettings(
  key: string | null
): PluginSettingsEntry | undefined {
  return key ? PLUGIN_SETTINGS.find((entry) => entry.key === key) : undefined;
}
