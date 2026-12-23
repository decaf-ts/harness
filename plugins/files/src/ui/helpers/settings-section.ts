/**
 * @module harness-files/ui/helpers/settings-section
 * @description The "File mentions" group of the settings page and the extras under it.
 */
import { HarnessError } from "@decaf-ts/harness/shared";
import { DcfHarnessFilesExtrasComponent } from "../components/extras/extras.component";
import type { AtFileSettings, AtFileSettingsUpdate } from "../../shared/contracts";
import { FilesSettings } from "../../shared/models/FilesSettings";
import { filesFormValues, filesSettingsUpdates } from "../../shared/settings-form";

/** What the group reads and writes on the server. */
export interface FilesSettingsApi {
  filesSettings(): Promise<AtFileSettings>;
  saveFilesSetting(field: AtFileSettingsUpdate["field"], value: AtFileSettingsUpdate["value"]): Promise<unknown>;
  pluginStatuses(): Promise<{ readonly id?: string; readonly name: string; readonly enabled?: boolean }[]>;
}

/** The settings as one form: reads them, and saves only what changed. */
export const FILES_FORM = {
  load: async (api: FilesSettingsApi): Promise<Record<string, unknown>> => filesFormValues(await api.filesSettings()),
  save: async (api: FilesSettingsApi, values: Record<string, unknown>): Promise<void> => {
    for (const update of filesSettingsUpdates(values, await api.filesSettings())) {
      await api.saveFilesSetting(update.field, update.value);
    }
  },
};

/** Values of the form while the plugin is off: none of its routes answers. */
const OFF_VALUES = filesFormValues({ enabled: false, ignoreFiles: [], workspaceIgnoreFiles: [], excludedPatterns: [] });

/** Whether the values of the form came from the server; the defaults are never saved. */
let loaded = false;

async function pluginOn(api: FilesSettingsApi): Promise<boolean> {
  const statuses = await api.pluginStatuses().catch(() => []);
  return statuses.find(({ id, name }) => id === "files" || name === "@decaf-ts/harness-files")?.enabled === true;
}

/**
 * The group, a card under the general settings; its switch turns the plugin on. The plugin class has no `settings`: that
 * would give it a section of its own too.
 */
export const FILES_SECTION = {
  key: "files",
  label: "settings.general.sections.files",
  heading: "settings.general.sections.files",
  model: FilesSettings,
  switches: "files",
  gate: "enabled",
  autosave: true,
  below: DcfHarnessFilesExtrasComponent,
  belowHeading: "harness.files.extras.title",
  load: async (api: FilesSettingsApi): Promise<Record<string, unknown>> => {
    if (!(await pluginOn(api))) return OFF_VALUES;
    const files = await FILES_FORM.load(api);
    loaded = true;
    return { ...files, enabled: true };
  },
  /**
   * @throws {HarnessError} `409` when the form was never filled by the server.
   */
  save: async (api: FilesSettingsApi, values: Record<string, unknown>): Promise<void> => {
    if (values["enabled"] === false || !(await pluginOn(api))) return;
    if (!loaded) {
      throw new HarnessError("The file settings were not loaded; open this page again before saving", "ConflictError", 409);
    }
    await FILES_FORM.save(api, values);
  },
} as const;
