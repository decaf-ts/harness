import "reflect-metadata";
import { Model, type ModelArg, model } from "@decaf-ts/decorator-validation";
import { prop } from "@decaf-ts/decoration";
import { uielement, uimodel } from "@decaf-ts/ui-decorators";
import { panel } from "@decaf-ts/ui-decorators/plugin";
import { TerminalEnvironment } from "../config";

export const TERMINAL_SETTINGS_PANEL_ID = "terminal.settings";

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
@uimodel("ngx-decaf-crud-form", { class: "dsw-terminal-settings-model" })
@model()
export class TerminalSettings extends Model {
  constructor(data?: ModelArg<TerminalSettings>) {
    super(data);
  }

  @prop()
  @uielement("ngx-decaf-crud-field", {
    label: "Questions enabled",
    type: "boolean",
  })
  questionsEnabled: boolean = TerminalEnvironment.terminal.questions.enabled;

  @prop()
  @uielement("ngx-decaf-crud-field", {
    label: "Question timeout (ms)",
    type: "number",
  })
  questionTimeoutMs: number = TerminalEnvironment.terminal.questions.timeoutMs;

  @prop()
  @uielement("ngx-decaf-crud-field", {
    label: "Approval enabled",
    type: "boolean",
  })
  approvalEnabled: boolean = TerminalEnvironment.terminal.approval.enabled;

  @prop()
  @uielement("ngx-decaf-crud-field", {
    label: "Approval timeout (ms)",
    type: "number",
  })
  approvalTimeoutMs: number = TerminalEnvironment.terminal.approval.timeoutMs;

  @prop()
  @uielement("ngx-decaf-crud-field", {
    label: "Surface enabled",
    type: "boolean",
  })
  surfaceEnabled: boolean = TerminalEnvironment.terminal.surface.enabled;
}
