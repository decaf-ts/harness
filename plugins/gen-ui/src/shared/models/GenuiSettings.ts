/**
 * @module harness-genui/shared/models/GenuiSettings
 * @description The one model of the genui settings: what is stored and what the settings screen draws.
 */
import "reflect-metadata";
import { pk, table } from "@decaf-ts/core";
import { prop } from "@decaf-ts/decoration";
import { Model, type ModelArg, model } from "@decaf-ts/decorator-validation";
import { hidden, uielement, uimodel } from "@decaf-ts/ui-decorators";
import { panel } from "@decaf-ts/ui-decorators/plugin";
import { parseSelectOptions } from "@decaf-ts/harness-plugin-sdk/utils";
import { GENUI_SETTINGS_TABLE } from "../constants";

/** Id of the `@panel` of the settings section. */
export const GENUI_SETTINGS_PANEL_ID = "genui.settings";

/** Values of the settings, as stored and as the routes answer them. */
export interface GenuiSettingsData {
  id: string;
  fenceSection: string;
  fenceFeedback: boolean;
  renderUi: boolean;
  validate: boolean;
  actions: boolean;
  assets: boolean;
  surface: boolean;
}

/** Primary key of the settings singleton row. */
export const GENUI_SETTINGS_ID = "genui";

/** What the form shows before the server answers. */
export const DEFAULT_GENUI_SETTINGS: GenuiSettingsData = {
  id: GENUI_SETTINGS_ID,
  fenceSection: "full",
  fenceFeedback: true,
  renderUi: true,
  validate: true,
  actions: true,
  assets: true,
  surface: true,
};

/**
 * @description Persisted genui settings (one singleton row)
 * @summary The environment is in force until a row is saved.
 * @param {ModelArg<GenuiSettings>} [data] - optional initial values.
 * @class GenuiSettings
 * @extends Model
 * @category Plugins
 */
// The `@panel` feeds the catalogue of the server, where the settings page reads the title and the order of the section.
// `decaf.plugin.settings` of package.json repeats them for when the plugin is off.
@table(GENUI_SETTINGS_TABLE)
@panel({ id: GENUI_SETTINGS_PANEL_ID, pluginId: "genui", slot: "sidebar.settings", title: "Gen UI", description: "Configure generative UI rendering and validation.", order: 40 })
@uimodel("ngx-decaf-crud-form", { class: "dcf-genui-settings-model" })
@model()
export class GenuiSettings extends Model {
  static readonly description = "Persisted genui plugin settings.";

  constructor(data?: ModelArg<GenuiSettings>) {
    super(data);
    // `Model` ignores what `super` gets: after this constructor, `@model()` writes the given `data`
    // over the defaults and skips what is `undefined`.
    Object.assign(this, DEFAULT_GENUI_SETTINGS);
  }

  /** Fixed singleton id; always {@link GENUI_SETTINGS_ID}. */
  @pk()
  @hidden()
  @uielement("ngx-decaf-harness-settings-item", { label: "settings.genui.id.label" })
  id!: string;

  /** The switch of the plugin in the settings page; never stored. */
  @uielement("ngx-decaf-harness-settings-item", { label: "settings.genui.enabled.label", switcher: true })
  @prop()
  enabled?: boolean;

  @prop()
  @uielement("ngx-decaf-harness-settings-item", {
    label: "settings.genui.fenceSection.label",
    helperText: "settings.genui.fenceSection.description",
    type: "select",
    startEmpty: false,
    options: parseSelectOptions(["full", "minimal", "off"], { label: "settings.genui.fenceSections" }),
  })
  fenceSection!: string;

  @prop()
  @uielement("ngx-decaf-harness-settings-item", {
    label: "settings.genui.fenceFeedback.label",
    helperText: "settings.genui.fenceFeedback.description",
    switcher: true,
  })
  fenceFeedback!: boolean;

  @prop()
  @uielement("ngx-decaf-harness-settings-item", {
    label: "settings.genui.renderUi.label",
    helperText: "settings.genui.renderUi.description",
    switcher: true,
  })
  renderUi!: boolean;

  @prop()
  @uielement("ngx-decaf-harness-settings-item", {
    label: "settings.genui.validate.label",
    helperText: "settings.genui.validate.description",
    switcher: true,
  })
  validate!: boolean;

  @prop()
  @uielement("ngx-decaf-harness-settings-item", {
    label: "settings.genui.actions.label",
    helperText: "settings.genui.actions.description",
    switcher: true,
  })
  actions!: boolean;

  @prop()
  @uielement("ngx-decaf-harness-settings-item", {
    label: "settings.genui.assets.label",
    helperText: "settings.genui.assets.description",
    switcher: true,
  })
  assets!: boolean;

  @prop()
  @uielement("ngx-decaf-harness-settings-item", {
    label: "settings.genui.surface.label",
    helperText: "settings.genui.surface.description",
    switcher: true,
  })
  surface!: boolean;
}
