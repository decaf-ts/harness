import "reflect-metadata";
import { pk, table } from "@decaf-ts/core";
import { WORKFLOW_PREFERENCES_TABLE } from "../constants/tables";
import { Model, type ModelArg, model, required } from "@decaf-ts/decorator-validation";
import { prop } from "@decaf-ts/decoration";
import { hidden, uielement, uimodel } from "@decaf-ts/ui-decorators";
import { panel } from "@decaf-ts/ui-decorators/plugin";

/**
 * @description Singleton id of the persisted workflow preferences row
 * @const WORKFLOW_PREFERENCES_ID
 * @type {string}
 * @category Plugins
 * @memberOf module:harness-workflow
 */
export const WORKFLOW_PREFERENCES_ID = "workflow";

/**
 * @description Persisted workflow preferences
 * @summary Holds the global poteto default, the poteto checkpoint cadence, the
 * subagent model restriction and the optional budget target the upstream role
 * file kept beside its routes. Poteto per-session overrides are durable session
 * events, not rows in this table. Additive `@uimodel`/`@uielement` metadata lets
 * the workflow surface render the row through the shared decaf model renderer
 * without changing persistence semantics.
 * @param {ModelArg<WorkflowPreferences>} [data] - optional initial values.
 * @class WorkflowPreferences
 * @extends Model
 * @category Plugins
 * @memberOf module:harness-workflow
 * @example
 * ```typescript
 * const row = new WorkflowPreferences({
 *   id: WORKFLOW_PREFERENCES_ID,
 *   potetoDefault: false,
 *   updatedAt: Date.now(),
 * });
 * ```
 */
// The `@panel` feeds the catalogue of the server, where the settings page reads the title and the order of the section.
// `decaf.plugin.settings` of package.json repeats them for when the plugin is off. The order keeps the section last.
@table(WORKFLOW_PREFERENCES_TABLE)
@panel({ id: "workflow.preferences", pluginId: "workflow", slot: "sidebar.settings", title: "Workflow", description: "Configure workflow skills, roles, and subagents.", order: 100 })
@uimodel("ngx-decaf-crud-form", { class: "dcfh-workflow-preferences-model" })
@model()
export class WorkflowPreferences extends Model {
  static readonly description = "Persisted workflow preferences singleton.";

  constructor(data?: ModelArg<WorkflowPreferences>) {
    super(data);
  }

  /** Singleton row id; always {@link WORKFLOW_PREFERENCES_ID}. */
  @pk()
  @hidden()
  @uielement("ngx-decaf-harness-settings-item", { label: "harness.workflow.preferences.id.label" })
  id!: string;

  /** The switch of the plugin in the settings page; never stored. */
  @prop()
  @uielement("ngx-decaf-harness-settings-item", { label: "harness.workflow.preferences.enabled.label", switcher: true })
  enabled?: boolean;

  /** Default poteto workflow state for sessions without an explicit switch. */
  @prop()
  @uielement("ngx-decaf-harness-settings-item", {
    label: "harness.workflow.preferences.potetoDefault.label",
    switcher: true,
  })
  potetoDefault!: boolean;

  /** Optional budget target carried over from the upstream role file. */
  @prop()
  @uielement("ngx-decaf-harness-settings-item", {
    label: "harness.workflow.preferences.budget.label",
    type: "text",
  })
  budget?: string;

  /** Whether child delegation may only use routes configured in the role catalog. */
  @prop()
  @uielement("ngx-decaf-harness-settings-item", {
    label: "harness.workflow.preferences.restrictSubagentModels.label",
    switcher: true,
  })
  restrictSubagentModels?: boolean;

  /** Poteto checkpoint trigger threshold as a share of the context window. */
  @required()
  @prop()
  @uielement("ngx-decaf-harness-settings-item", {
    label: "harness.workflow.preferences.checkpointContextPercent.label",
    type: "number",
  })
  checkpointContextPercent?: number;

  /** User turns after which the first poteto checkpoint fires. */
  @required()
  @prop()
  @uielement("ngx-decaf-harness-settings-item", {
    label: "harness.workflow.preferences.checkpointTriggerTurns.label",
    type: "number",
  })
  checkpointTriggerTurns?: number;

  /** User turns between poteto checkpoint reminders after the first one. */
  @required()
  @prop()
  @uielement("ngx-decaf-harness-settings-item", {
    label: "harness.workflow.preferences.checkpointRepeatTurns.label",
    type: "number",
  })
  checkpointRepeatTurns?: number;

  /** Last update timestamp in epoch milliseconds. */
  @prop()
  @uielement("ngx-decaf-harness-settings-item", {
    label: "harness.workflow.preferences.updatedAt.label",
    type: "number",
  })
  updatedAt!: number;
}
