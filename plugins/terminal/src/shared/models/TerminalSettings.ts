import "reflect-metadata";
import { pk, table } from "@decaf-ts/core";
import { TERMINAL_SETTINGS_TABLE } from "../constants";
import { Model, type ModelArg, model } from "@decaf-ts/decorator-validation";
import { prop } from "@decaf-ts/decoration";
import { uielement, uimodel } from "@decaf-ts/ui-decorators";
import { panel } from "@decaf-ts/ui-decorators/plugin";
import { TerminalEnvironment } from "../config";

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

  @prop()
  @uielement("ngx-decaf-checkbox", {
    label: "Questions enabled",
    switcher: true,
  })
  questionsEnabled: boolean = TerminalEnvironment.terminal.questions.enabled;

  @prop()
  @uielement("ngx-decaf-crud-field", {
    label: "Question timeout (ms)",
    type: "number",
  })
  questionTimeoutMs: number = TerminalEnvironment.terminal.questions.timeoutMs;

  @prop()
  @uielement("ngx-decaf-checkbox", {
    label: "Approval enabled",
    switcher: true,
  })
  approvalEnabled: boolean = TerminalEnvironment.terminal.approval.enabled;

  @prop()
  @uielement("ngx-decaf-crud-field", {
    label: "Approval timeout (ms)",
    type: "number",
  })
  approvalTimeoutMs: number = TerminalEnvironment.terminal.approval.timeoutMs;

  @prop()
  @uielement("ngx-decaf-checkbox", {
    label: "Surface enabled",
    switcher: true,
  })
  surfaceEnabled: boolean = TerminalEnvironment.terminal.surface.enabled;
}
