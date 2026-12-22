/**
 * @module harness-settings/ui/helpers/settings-tabs
 * @description The two tabs of the settings page: their fields of {@link GeneralSettings}, load and save.
 */
import type { Type } from "@angular/core";
import { DCF_LANG_STORAGE_KEY, NgxStorage } from "@decaf-ts/for-angular";
import {
  generalSettingsPatch,
  type GeneralSettingsField,
  type GeneralSettingsValues,
} from "../../shared/settings";
import { HarnessThemeSettingsComponent } from "../components/palette/palette.component";

/** Reads the settings from the server (`GET /general-settings`). */
export interface GeneralSettingsApi {
  generalSettings(): Promise<GeneralSettingsValues>;
}

/** Store of the application that saves some fields and updates every open screen. */
export interface GeneralSettingsStore {
  saveGeneral(values: Partial<GeneralSettingsValues>): Promise<unknown>;
}

/** One tab of the settings page. */
export interface GeneralSettingsTab {
  /** Name of the tab in the address (`/settings/general#<key>`). */
  readonly key: string;
  /** Translation key of the title. */
  readonly label: string;
  /** Translation key of the title over the rows, when they are a group among others. */
  readonly heading?: string;
  /** Component drawn over the form. */
  readonly above?: Type<unknown>;
  /** Fields of the model the tab draws; the upload rows are not values. */
  readonly fields: readonly (GeneralSettingsField | "logo" | "favicon")[];
  /** Form values: an empty mode or language shows what applies instead. */
  readonly load: (api: GeneralSettingsApi) => Promise<Record<string, unknown>>;
  /** Saves the changed fields of the tab, or all of them when `changed` is absent. */
  readonly save: (
    api: unknown,
    values: Record<string, unknown>,
    store: GeneralSettingsStore,
    changed?: readonly string[]
  ) => Promise<void>;
}

async function load(api: GeneralSettingsApi): Promise<Record<string, unknown>> {
  const values = await api.generalSettings();
  return {
    ...values,
    sessionPermission: values.sessionPermission || "server",
    language: values.language || (await NgxStorage.get(DCF_LANG_STORAGE_KEY)) || "en",
  };
}

function saver(fields: GeneralSettingsTab["fields"]): GeneralSettingsTab["save"] {
  return async (_api, values, store, changed) => {
    const patch = generalSettingsPatch(
      Object.fromEntries(
        fields
          .filter((field) => !changed || changed.includes(field))
          .map((field) => [
            field,
            field === "sessionPermission" && values[field] === "server" ? "" : values[field],
          ])
      )
    );
    if (Object.keys(patch).length) await store.saveGeneral(patch);
  };
}

const GENERAL_FIELDS = ["sessionPermission", "language", "workDetail", "busySend"] as const;
const THEME_FIELDS = [
  "fontSize",
  "heroHeadline",
  "heroBadge",
  "harnessName",
  "appTitle",
  "logo",
  "favicon",
] as const;

/** Tabs of the settings page, in order. */
export const SETTINGS_TABS: readonly GeneralSettingsTab[] = [
  {
    key: "general",
    label: "settings.general.tabs.general",
    heading: "settings.general.sections.preferences",
    fields: GENERAL_FIELDS,
    load,
    save: saver(GENERAL_FIELDS),
  },
  {
    key: "theme",
    label: "settings.general.tabs.theme",
    above: HarnessThemeSettingsComponent,
    fields: THEME_FIELDS,
    load,
    save: saver(THEME_FIELDS),
  },
];
