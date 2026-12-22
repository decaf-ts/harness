import "reflect-metadata";
import { pk, table } from "@decaf-ts/core";
import { TERMINAL_DEFAULTS, TERMINAL_SETTINGS_TABLE } from "../constants";
import { Model, type ModelArg, model } from "@decaf-ts/decorator-validation";
import { prop } from "@decaf-ts/decoration";
import { uielement, uimodel } from "@decaf-ts/ui-decorators";
import { panel } from "@decaf-ts/ui-decorators/plugin";

export const TERMINAL_SETTINGS_PANEL_ID = "terminal.settings";

/**
 * @description Primary key of the terminal settings singleton row
 * @const TERMINAL_SETTINGS_ID
 * @type {string}
 * @category Plugins
 */
export const TERMINAL_SETTINGS_ID = "terminal";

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
  }

  /** Fixed singleton id; always {@link TERMINAL_SETTINGS_ID}. */
  @pk()
  @uielement("ngx-decaf-crud-field", {
    label: "Id",
    hidden: ["create", "update", "read", "delete"],
  })
  id: string = TERMINAL_SETTINGS_ID;

  /** Whether the terminal plugin is enabled; drives the switch of the settings page. */
  @prop()
  @uielement("ngx-decaf-checkbox", {
    label: "settings.terminal.enabled.label",
    switcher: true,
  })
  enabled: boolean = true;

  @prop()
  @uielement("ngx-decaf-checkbox", {
    label: "settings.terminal.questionsEnabled.label",
    switcher: true,
  })
  questionsEnabled: boolean = TERMINAL_DEFAULTS.questions.enabled;

  @prop()
  @uielement("ngx-decaf-crud-field", {
    label: "settings.terminal.questionTimeoutMs.label",
    type: "number",
  })
  questionTimeoutMs: number = TERMINAL_DEFAULTS.questions.timeoutMs;

  @prop()
  @uielement("ngx-decaf-checkbox", {
    label: "settings.terminal.approvalEnabled.label",
    switcher: true,
  })
  approvalEnabled: boolean = TERMINAL_DEFAULTS.approval.enabled;

  @prop()
  @uielement("ngx-decaf-crud-field", {
    label: "settings.terminal.approvalTimeoutMs.label",
    type: "number",
  })
  approvalTimeoutMs: number = TERMINAL_DEFAULTS.approval.timeoutMs;

  /**
   * Surface switch kept in the stored row; it has no form control because turning
   * the surface off would remove the settings route that renders this form.
   */
  @prop()
  surfaceEnabled: boolean = TERMINAL_DEFAULTS.surface.enabled;

  /** Whether the eight agent terminal tools are registered. */
  @prop()
  @uielement("ngx-decaf-checkbox", {
    label: "settings.terminal.agentTools.label",
    switcher: true,
  })
  agentTools: boolean = false;

  /** Shell executable for terminals opened after the change; empty uses the platform default. */
  @prop()
  @uielement("ngx-decaf-crud-field", {
    label: "settings.terminal.shell.label",
    type: "string",
  })
  shell: string = "";

  /** Shell arguments string for terminals opened after the change; empty uses the login flag. */
  @prop()
  @uielement("ngx-decaf-crud-field", {
    label: "settings.terminal.shellArgs.label",
    type: "string",
  })
  shellArgs: string = "";

  /** Font family for open terminals; empty uses the application code font. */
  @prop()
  @uielement("ngx-decaf-crud-field", {
    label: "settings.terminal.fontFamily.label",
    type: "string",
  })
  fontFamily: string = "";

  /** Font size in pixels for open terminals; 10 to 20, default 12. */
  @prop()
  @uielement("ngx-decaf-crud-field", {
    label: "settings.terminal.fontSize.label",
    type: "number",
  })
  fontSize: number = TERMINAL_DEFAULTS.live.fontSize.default;
}
