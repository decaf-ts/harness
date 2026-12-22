/**
 * @module app/models/GeneralSettings
 * @description Form model of the General tab of the settings.
 * @summary Groups three settings models in one form. Each property keeps its own storage: the
 * registry saves `preferences` and `workspace` to their groups of the harness settings and `files`
 * to the Files plugin.
 */
import { GeneralPreferences } from "@decaf-ts/harness/shared";
import { Model, model, type ModelArg } from "@decaf-ts/decorator-validation";
import { prop } from "@decaf-ts/decoration";
import { uichild, uimodel } from "@decaf-ts/ui-decorators";
import { FilesSettings } from "./FilesSettings";
import { WorkspacePreferencesSettings } from "./WorkspacePreferencesSettings";

/** Tag of a group of settings rows inside the form. */
const SECTION = "ngx-decaf-harness-settings-section";

/**
 * @description Decorated model of the General tab
 * @class GeneralSettings
 * @memberOf module:app/models/GeneralSettings
 */
@uimodel("ngx-decaf-crud-form", { class: "dcf-general-settings-model" })
@model()
export class GeneralSettings extends Model {
  constructor(data?: ModelArg<GeneralSettings>) {
    super(data);
  }

  /** General preferences of the application. */
  @prop()
  @uichild(GeneralPreferences.name, SECTION, {
    label: "settings.general.sections.preferences",
  })
  preferences!: GeneralPreferences;

  /** Workspace preferences. */
  @prop()
  @uichild(WorkspacePreferencesSettings.name, SECTION, {
    label: "settings.general.sections.workspace",
  })
  workspace!: WorkspacePreferencesSettings;

  /** Settings of the Files plugin; while it is off only its switch shows. */
  @prop()
  @uichild(FilesSettings.name, SECTION, {
    label: "settings.general.sections.files",
    gate: "enabled",
  })
  files!: FilesSettings;
}
