/**
 * @module harness-modlens/shared/models/ModlensSettings
 * @description The one model of the modlens settings: what is stored and what the settings screen draws.
 */
import "reflect-metadata";
import { pk, table } from "@decaf-ts/core";
import { prop } from "@decaf-ts/decoration";
import { Model, type ModelArg, model, required } from "@decaf-ts/decorator-validation";
import { hidden, uielement, uimodel } from "@decaf-ts/ui-decorators";
import { panel } from "@decaf-ts/ui-decorators/plugin";
import { parseSelectOptions, type SelectOption } from "@decaf-ts/harness-plugin-sdk/utils";
import {
  DEFAULT_PROVIDER_ORDER,
  DEFAULT_TIMEOUT_MS,
  DEFAULT_TOOL_NAME,
  MAX_IMAGE_BYTES,
} from "../defaults";
import { MODLENS_SETTINGS_TABLE } from "../constants";

let providerOptions: SelectOption[] = parseSelectOptions(DEFAULT_PROVIDER_ORDER, { defaultText: "Default" });

/**
 * @description Replaces the options of the preferred-provider select
 * @param {string} defaultText - translated text of the entry that means "use the order".
 * @param {string} stored - stored value; kept as an option when it is an alias.
 * @return {void}
 * @function setModlensProviderOptions
 */
export function setModlensProviderOptions(defaultText: string, stored: string): void {
  providerOptions = parseSelectOptions(DEFAULT_PROVIDER_ORDER, { defaultText, stored });
}

/**
 * @description Reads the options of the preferred-provider select
 * @return {SelectOption[]} the cached options.
 * @function getModlensProviderOptions
 */
export function getModlensProviderOptions(): SelectOption[] {
  return providerOptions;
}

/** Id of the `@panel` of the settings section. */
export const MODLENS_SETTINGS_PANEL_ID = "modlens.settings";

/** Values of the settings, as stored and as the routes answer them. */
export interface ModlensSettingsData {
  id: string;
  allowRemoteImages: boolean;
  provider: string;
  model: string;
  timeoutMs: number;
  maxImageBytes: number;
  providerOrder: string;
  geminiApiEnabled: boolean;
  openaiEnabled: boolean;
  anthropicEnabled: boolean;
  antigravityEnabled: boolean;
  claudeCliEnabled: boolean;
  toolName: string;
  requiresApproval: boolean;
  promptsEnabled: boolean;
  skillsEnabled: boolean;
}

/** Primary key of the settings singleton row. */
export const MODLENS_SETTINGS_ID = "modlens";

/** What the form shows before the server answers. */
export const DEFAULT_MODLENS_SETTINGS: ModlensSettingsData = {
  id: MODLENS_SETTINGS_ID,
  allowRemoteImages: true,
  provider: "",
  model: "",
  timeoutMs: DEFAULT_TIMEOUT_MS,
  maxImageBytes: MAX_IMAGE_BYTES,
  providerOrder: DEFAULT_PROVIDER_ORDER.join(", "),
  geminiApiEnabled: true,
  openaiEnabled: true,
  anthropicEnabled: true,
  antigravityEnabled: true,
  claudeCliEnabled: true,
  toolName: DEFAULT_TOOL_NAME,
  requiresApproval: false,
  promptsEnabled: true,
  skillsEnabled: true,
};

/**
 * @description Persisted modlens settings (one singleton row)
 * @summary The environment is in force until a row is saved. Provider API keys are deliberately absent: they stay in the
 * environment and are never stored, sent to a browser or logged.
 * @param {ModelArg<ModlensSettings>} [data] - optional initial values.
 * @class ModlensSettings
 * @extends Model
 * @category Plugins
 */
// The `@panel` feeds the catalogue of the server, where the settings page reads the title and the order of the section.
// `decaf.plugin.settings` of package.json repeats them for when the plugin is off.
@table(MODLENS_SETTINGS_TABLE)
@panel({ id: MODLENS_SETTINGS_PANEL_ID, pluginId: "modlens", slot: "sidebar.settings", title: "Modlens", description: "Configure image understanding providers and failover.", order: 80 })
@uimodel("ngx-decaf-crud-form", { class: "dcf-modlens-settings-model" })
@model()
export class ModlensSettings extends Model {
  static readonly description = "Persisted modlens plugin settings.";

  constructor(data?: ModelArg<ModlensSettings>) {
    super(data);
    // `Model` ignores what `super` gets: after this constructor, `@model()` writes the given `data`
    // over the defaults and skips what is `undefined`.
    Object.assign(this, DEFAULT_MODLENS_SETTINGS);
  }

  /** Fixed singleton id; always {@link MODLENS_SETTINGS_ID}. */
  @pk()
  @hidden()
  @uielement("ngx-decaf-harness-settings-item", { label: "settings.modlens.id.label" })
  id!: string;

  /** The switch of the plugin in the settings page; never stored. */
  @uielement("ngx-decaf-harness-settings-item", { label: "settings.modlens.enabled.label", switcher: true })
  @prop()
  enabled?: boolean;

  @prop()
  @uielement("ngx-decaf-harness-settings-item", {
    label: "settings.modlens.allowRemoteImages.label",
    switcher: true,
  })
  allowRemoteImages!: boolean;

  @prop()
  @uielement("ngx-decaf-harness-settings-item", {
    label: "settings.modlens.provider.label",
    helperText: "settings.modlens.provider.description",
    type: "select",
    startEmpty: false,
    translatable: false,
    options: () => getModlensProviderOptions(),
  })
  provider!: string;

  @prop()
  @uielement("ngx-decaf-harness-settings-item", {
    label: "settings.modlens.model.label",
    helperText: "settings.modlens.model.description",
    type: "text",
  })
  model!: string;

  @required()
  @prop()
  @uielement("ngx-decaf-harness-settings-item", {
    label: "settings.modlens.timeoutMs.label",
    type: "number",
  })
  timeoutMs!: number;

  @required()
  @prop()
  @uielement("ngx-decaf-harness-settings-item", {
    label: "settings.modlens.maxImageBytes.label",
    type: "number",
  })
  maxImageBytes!: number;

  @prop()
  @uielement("ngx-decaf-harness-settings-item", {
    label: "settings.modlens.providerOrder.label",
    helperText: "settings.modlens.providerOrder.description",
    type: "text",
  })
  providerOrder!: string;

  @prop()
  @uielement("ngx-decaf-harness-settings-item", {
    label: "settings.modlens.geminiApiEnabled.label",
    helperText: "settings.modlens.geminiApiEnabled.description",
    switcher: true,
  })
  geminiApiEnabled!: boolean;

  @prop()
  @uielement("ngx-decaf-harness-settings-item", {
    label: "settings.modlens.openaiEnabled.label",
    helperText: "settings.modlens.openaiEnabled.description",
    switcher: true,
  })
  openaiEnabled!: boolean;

  @prop()
  @uielement("ngx-decaf-harness-settings-item", {
    label: "settings.modlens.anthropicEnabled.label",
    helperText: "settings.modlens.anthropicEnabled.description",
    switcher: true,
  })
  anthropicEnabled!: boolean;

  @prop()
  @uielement("ngx-decaf-harness-settings-item", {
    label: "settings.modlens.antigravityEnabled.label",
    switcher: true,
  })
  antigravityEnabled!: boolean;

  @prop()
  @uielement("ngx-decaf-harness-settings-item", {
    label: "settings.modlens.claudeCliEnabled.label",
    switcher: true,
  })
  claudeCliEnabled!: boolean;

  @prop()
  @uielement("ngx-decaf-harness-settings-item", {
    label: "settings.modlens.toolName.label",
    helperText: "settings.modlens.toolName.description",
    type: "text",
  })
  toolName!: string;

  @prop()
  @uielement("ngx-decaf-harness-settings-item", {
    label: "settings.modlens.requiresApproval.label",
    switcher: true,
  })
  requiresApproval!: boolean;

  @prop()
  @uielement("ngx-decaf-harness-settings-item", {
    label: "settings.modlens.promptsEnabled.label",
    switcher: true,
  })
  promptsEnabled!: boolean;

  @prop()
  @uielement("ngx-decaf-harness-settings-item", {
    label: "settings.modlens.skillsEnabled.label",
    switcher: true,
  })
  skillsEnabled!: boolean;
}
