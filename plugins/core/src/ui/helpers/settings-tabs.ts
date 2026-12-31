/**
 * @module harness-core/ui/helpers/settings-tabs
 * @description The General section of the settings: its two tabs and the groups of fields of each one, with their
 * load and save. Every group draws other fields of {@link GeneralSettings} in a card of its own.
 */
import type { Type } from "@angular/core";
import { GeneralSettings } from "../../shared/models/GeneralSettings";
import {
  DEFAULT_GENERAL_SETTINGS,
  commandEnvFilterText,
  generalSettingsPatch,
  type GeneralSettingsField,
  type GeneralSettingsValues,
} from "../../shared/settings";
import { HarnessThemeSettingsComponent } from "../components/settings/palette/palette.component";
import { DcfHarnessAccountComponent } from "../components/account/account.component";
import { DcfHarnessHomeRowComponent } from "../components/home-row/home-row.component";
import { isDesktopApplication } from "./desktop";

/** Reads the settings from the server (`GET /general-settings`). */
export interface GeneralSettingsApi {
  generalSettings(): Promise<GeneralSettingsValues>;
}

/** Store of the application that saves some fields and updates every open screen. */
export interface GeneralSettingsStore {
  saveGeneral(values: Partial<GeneralSettingsValues>): Promise<unknown>;
}

/** One group of fields of a tab, drawn as a card. */
export interface GeneralSettingsGroup {
  readonly key: string;
  /** Translation key of the title over the card. */
  readonly heading: string;
  readonly model: typeof GeneralSettings;
  /** Each change is saved on its own. */
  readonly autosave: true;
  /** Component drawn over the form, in the same card. */
  readonly above?: Type<unknown>;
  /** Fields of the model the group draws; the upload rows are not values. */
  readonly fields: readonly (GeneralSettingsField | "logo" | "favicon")[];
  /** Form values: an empty mode or language shows its named option. */
  readonly load: (api: GeneralSettingsApi) => Promise<Record<string, unknown>>;
  /** Saves the changed fields of the group, or all of them when `changed` is absent. */
  readonly save: (
    api: unknown,
    values: Record<string, unknown>,
    store: GeneralSettingsStore,
    changed?: readonly string[]
  ) => Promise<void>;
}

/** One tab of the settings page: its first group, and the others under it. */
export interface GeneralSettingsTab extends GeneralSettingsGroup {
  /** Name of the tab in the address (`/settings/general#<key>`). */
  readonly key: string;
  /** Translation key of the title of the tab. */
  readonly label: string;
  readonly blocks: readonly GeneralSettingsGroup[];
}

async function load(api: GeneralSettingsApi): Promise<Record<string, unknown>> {
  const values = await api.generalSettings();
  return {
    ...values,
    sessionPermission: values.sessionPermission || DEFAULT_GENERAL_SETTINGS.sessionPermission,
    language: values.language || DEFAULT_GENERAL_SETTINGS.language,
    commandEnvFilter: commandEnvFilterText(values.commandEnvFilter),
  };
}

function saver(fields: GeneralSettingsGroup["fields"]): GeneralSettingsGroup["save"] {
  return async (_api, values, store, changed) => {
    const patch = generalSettingsPatch(
      Object.fromEntries(
        fields
          .filter((field) => !changed || changed.includes(field))
          .map((field) => [field, values[field]])
      )
    );
    if (Object.keys(patch).length) await store.saveGeneral(patch);
  };
}

/** A group whose title is `settings.general.sections.<name>`. */
const group = (
  key: string,
  name: string,
  fields: GeneralSettingsGroup["fields"],
  above?: Type<unknown>
): GeneralSettingsGroup => ({
  key,
  heading: `settings.general.sections.${name}`,
  model: GeneralSettings,
  autosave: true,
  above,
  fields,
  load,
  save: saver(fields),
});

/** The group of the desktop application's own choices. */
export const DESKTOP_GROUP: GeneralSettingsGroup = group("desktop", "desktop", [
  "closeToTray",
  "startWithComputer",
  "videoAcceleration",
]);

/** The account block and how long a login lasts; drawn in the first tab on every installation. */
export const ACCOUNT_GROUP: GeneralSettingsGroup = group(
  "account",
  "account",
  ["sessionDays"],
  DcfHarnessAccountComponent
);

/**
 * @description The tabs of the General section
 * @summary The Desktop app group sits in the first tab only when the page is the local page of
 * the desktop application (`HARNESS_DESKTOP` true); the application run from the source and a
 * remote-control device never see it.
 * @param {boolean} [desktop] - whether the page is the desktop app's local page; read from the global by default.
 * @return {readonly GeneralSettingsTab[]} the Generals and Theme tabs.
 * @function generalSettingsTabs
 */
export function generalSettingsTabs(
  desktop: boolean = isDesktopApplication()
): readonly GeneralSettingsTab[] {
  return [
    {
      ...group(
        "general",
        "preferences",
        [
          "sessionPermission",
          "language",
          "sideMenu",
          "workDetail",
          "busySend",
          "connection",
          "commandEnvFilter",
          "onboarding",
        ],
        DcfHarnessHomeRowComponent
      ),
      label: "settings.general.tabs.general",
      blocks: [ACCOUNT_GROUP, ...(desktop ? [DESKTOP_GROUP] : [])],
    },
    {
      ...group("theme", "appearance", ["fontSize", "wideFontSize"], HarnessThemeSettingsComponent),
      label: "settings.general.tabs.theme",
      blocks: [
        group("branding", "branding", ["harnessName", "logo", "favicon"]),
        group("texts", "texts", ["heroHeadline", "heroBadge", "appTitle"]),
      ],
    },
  ];
}

/**
 * The General section of the settings menu, always there: the core plugin cannot be turned off. The application adds
 * the groups of other plugins to its first tab.
 */
export const GENERAL_SECTION: {
  readonly key: string;
  readonly label: string;
  readonly icon: string;
  readonly tabs: readonly GeneralSettingsTab[];
} = {
  key: "general",
  label: "settings.menu.general",
  icon: "ti-settings",
  tabs: generalSettingsTabs(),
};
