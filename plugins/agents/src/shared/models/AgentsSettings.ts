import "reflect-metadata";
import { pk, table } from "@decaf-ts/core";
import { prop } from "@decaf-ts/decoration";
import { Model, type ModelArg, model, required } from "@decaf-ts/decorator-validation";
import { uielement, uimodel } from "@decaf-ts/ui-decorators";
import { AGENTS_SETTINGS_TABLE } from "../constants/tables.js";
import { DEFAULT_AGENTS_SETTINGS } from "@decaf-ts/harness-plugin-sdk/shared/agents";

/**
 * @description The stored row of the agents plugin settings
 * @summary One row with the limits of a team run (`maxDepth`, `maxChildren`, `maxSteps`,
 * `maxTokens`, `maxOutputTokens`), of the test bench (`testCalls`, `testSpend`) and the
 * switch of the end-of-turn question card (`questionCardOnQuestion`). The service checks
 * every bound on its own; no generated route may write the row.
 * @class AgentsSettings
 * @extends Model
 * @category Plugins
 */
@table(AGENTS_SETTINGS_TABLE)
@uimodel("ngx-decaf-crud-form")
@model()
export class AgentsSettings extends Model {
  /** Shown in the plugin catalogue. */
  static readonly description = "Limits of agent team runs and of the agent test bench.";

  constructor(data?: ModelArg<AgentsSettings>) {
    super(data);
    Object.assign(this, DEFAULT_AGENTS_SETTINGS);
  }

  /** Fixed id of the only row; always `agents`. */
  @pk()
  id!: string;

  /** How many levels a team run may delegate below its root. */
  @required()
  @prop()
  @uielement("ngx-decaf-harness-settings-item", {
    label: "agents.settings.maxDepth.label",
    helperText: "agents.settings.maxDepth.help",
    type: "number",
    theme: { required: "hidden" },
  })
  maxDepth!: number;

  /** How many children one agent may call in a team run. */
  @required()
  @prop()
  @uielement("ngx-decaf-harness-settings-item", {
    label: "agents.settings.maxChildren.label",
    helperText: "agents.settings.maxChildren.help",
    type: "number",
    theme: { required: "hidden" },
  })
  maxChildren!: number;

  /** How many turns one agent of a team run may take. */
  @required()
  @prop()
  @uielement("ngx-decaf-harness-settings-item", {
    label: "agents.settings.maxSteps.label",
    helperText: "agents.settings.maxSteps.help",
    type: "number",
    theme: { required: "hidden" },
  })
  maxSteps!: number;

  /** Tokens a team run may spend in total. */
  @required()
  @prop()
  @uielement("ngx-decaf-harness-settings-item", {
    label: "agents.settings.maxTokens.label",
    helperText: "agents.settings.maxTokens.help",
    type: "number",
    theme: { required: "hidden" },
  })
  maxTokens!: number;

  /** Output tokens a call gets when the agent sets none. */
  @required()
  @prop()
  @uielement("ngx-decaf-harness-settings-item", {
    label: "agents.settings.maxOutputTokens.label",
    helperText: "agents.settings.maxOutputTokens.help",
    type: "number",
    theme: { required: "hidden" },
  })
  maxOutputTokens!: number;

  /** Calls of the test bench each minute for an agent. */
  @required()
  @prop()
  @uielement("ngx-decaf-harness-settings-item", {
    label: "agents.settings.testCalls.label",
    helperText: "agents.settings.testCalls.help",
    type: "number",
    theme: { required: "hidden" },
  })
  testCalls!: number;

  /** Cost of the test bench each minute for an agent. */
  @required()
  @prop()
  @uielement("ngx-decaf-harness-settings-item", {
    label: "agents.settings.testSpend.label",
    helperText: "agents.settings.testSpend.help",
    type: "number",
    theme: { required: "hidden" },
  })
  testSpend!: number;

  /** Whether an answer that ends with a question opens the question card. */
  @required()
  @prop()
  @uielement("ngx-decaf-harness-settings-item", {
    label: "agents.settings.questionCardOnQuestion.label",
    helperText: "agents.settings.questionCardOnQuestion.help",
    switcher: true,
    theme: { required: "hidden" },
  })
  questionCardOnQuestion!: boolean;
}
