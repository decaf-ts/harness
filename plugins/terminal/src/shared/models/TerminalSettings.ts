import "reflect-metadata";
import { pk, table } from "@decaf-ts/core";
import { TERMINAL_SETTINGS_TABLE } from "../constants/tables";
import { DEFAULT_TERMINAL_SETTINGS } from "../settings";
import { SELECT_DEFAULT_VALUE, parseSelectOptions, type SelectOption } from "@decaf-ts/harness-plugin-sdk/utils";
import { Model, type ModelArg, model, required } from "@decaf-ts/decorator-validation";
import { prop } from "@decaf-ts/decoration";
import { hidden, uielement, uimodel } from "@decaf-ts/ui-decorators";
import { panel } from "@decaf-ts/ui-decorators/plugin";

export const TERMINAL_SETTINGS_PANEL_ID = "terminal.settings";

/**
 * @description Value of the font select that stands for the default, stored as an empty `fontFamily`
 * @const TERMINAL_FONT_DEFAULT
 * @type {string}
 * @category Plugins
 */
export const TERMINAL_FONT_DEFAULT: string = SELECT_DEFAULT_VALUE;

let fontOptions: SelectOption[] = [{ value: TERMINAL_FONT_DEFAULT, text: "Default" }];

/**
 * @description Replaces the options of the font select
 * @summary Built by the browser when the settings section loads.
 * @param {readonly string[]} fonts - installed fonts of the system.
 * @param {string} defaultText - translated text of the default entry, which comes first.
 * @param {string} stored - stored font; kept as an option when it is not in the list.
 * @return {void}
 * @function setTerminalFontOptions
 */
export function setTerminalFontOptions(fonts: readonly string[], defaultText: string, stored: string): void {
  fontOptions = parseSelectOptions(fonts, { defaultText, stored });
}

/**
 * @description Reads the options of the font select
 * @return {SelectOption[]} the cached options.
 * @function getTerminalFontOptions
 */
export function getTerminalFontOptions(): SelectOption[] {
  return fontOptions;
}

/**
 * @description Primary key of the terminal settings singleton row
 * @const TERMINAL_SETTINGS_ID
 * @type {string}
 * @category Plugins
 */
export const TERMINAL_SETTINGS_ID = DEFAULT_TERMINAL_SETTINGS.id;

// This `@panel` feeds the catalogue the server publishes (`GET /plugins/ui-contributions`), where the settings page
// reads the title and the order of the section. `decaf.plugin.settings` of package.json repeats its texts and order for
// when the plugin is off.
@table(TERMINAL_SETTINGS_TABLE)
@panel({
  id: TERMINAL_SETTINGS_PANEL_ID,
  slot: "sidebar",
  title: "Terminal",
  description: "Configure terminal interaction and approval behavior.",
  order: 60,
  weight: 1,
  width: "md",
  collapsible: true,
  props: { modelId: "terminal" },
})
@uimodel("ngx-decaf-crud-form", { class: "dcfh-terminal-settings-model" })
@model()
export class TerminalSettings extends Model {
  /** Shown in the plugin catalogue. */
  static readonly description =
    "Terminal settings of the harness.";

  constructor(data?: ModelArg<TerminalSettings>) {
    super(data);
    // `Model` ignores what `super` gets: after this constructor, `@model()` writes the given `data`
    // over the defaults and skips what is `undefined`.
    Object.assign(this, DEFAULT_TERMINAL_SETTINGS);
  }

  /** Fixed singleton id; always {@link TERMINAL_SETTINGS_ID}. */
  @pk()
  @hidden()
  @uielement("ngx-decaf-harness-settings-item", { label: "settings.terminal.id.label" })
  id!: string;

  /** Whether the terminal plugin is enabled; drives the switch of the settings page. */
  @required()
  @prop()
  @uielement("ngx-decaf-harness-settings-item", {
    label: "settings.terminal.enabled.label",
    switcher: true,
  })
  enabled!: boolean;

  @required()
  @prop()
  @uielement("ngx-decaf-harness-settings-item", {
    label: "settings.terminal.questionsEnabled.label",
    switcher: true,
  })
  questionsEnabled!: boolean;

  @required()
  @prop()
  @uielement("ngx-decaf-harness-settings-item", {
    label: "settings.terminal.questionTimeoutMs.label",
    type: "number",
  })
  questionTimeoutMs!: number;

  @required()
  @prop()
  @uielement("ngx-decaf-harness-settings-item", {
    label: "settings.terminal.approvalEnabled.label",
    switcher: true,
  })
  approvalEnabled!: boolean;

  @required()
  @prop()
  @uielement("ngx-decaf-harness-settings-item", {
    label: "settings.terminal.approvalTimeoutMs.label",
    type: "number",
  })
  approvalTimeoutMs!: number;

  /**
   * Surface switch kept in the stored row; it has no form control because the server mounts the
   * surface from `TERMINAL__SURFACE__ENABLED`, not from this value.
   */
  @required()
  @prop()
  surfaceEnabled!: boolean;

  /** Whether the eight agent terminal tools are registered. */
  @required()
  @prop()
  @uielement("ngx-decaf-harness-settings-item", {
    label: "settings.terminal.agentTools.label",
    switcher: true,
  })
  agentTools!: boolean;

  /** Shell executable for terminals opened after the change; empty uses the platform default. */
  @prop()
  @uielement("ngx-decaf-harness-settings-item", {
    label: "settings.terminal.shell.label",
    type: "text",
  })
  shell!: string;

  /** Shell arguments string for terminals opened after the change; empty uses the login flag. */
  @prop()
  @uielement("ngx-decaf-harness-settings-item", {
    label: "settings.terminal.shellArgs.label",
    type: "text",
  })
  shellArgs!: string;

  /** Font of open terminals, chosen among the installed ones; empty uses the application code font. */
  @prop()
  @uielement("ngx-decaf-harness-settings-item", {
    label: "settings.terminal.fontFamily.label",
    type: "select",
    startEmpty: false,
    translatable: false,
    options: () => getTerminalFontOptions(),
  })
  fontFamily!: string;

  /** Font size in pixels for open terminals; 10 to 20, default 12. */
  @required()
  @prop()
  @uielement("ngx-decaf-harness-settings-item", {
    label: "settings.terminal.fontSize.label",
    type: "number",
  })
  fontSize!: number;
}
