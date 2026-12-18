import "reflect-metadata";
import { pk, table } from "@decaf-ts/core";
import { WORKFLOW_PREFERENCES_TABLE } from "../constants/tables";
import { Model, type ModelArg, model } from "@decaf-ts/decorator-validation";
import { prop } from "@decaf-ts/decoration";
import { uielement, uimodel } from "@decaf-ts/ui-decorators";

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
@table(WORKFLOW_PREFERENCES_TABLE)
@uimodel("ngx-decaf-crud-form", { class: "dcfh-workflow-preferences-model" })
@model()
export class WorkflowPreferences extends Model {
  static readonly description = "Persisted workflow preferences singleton.";

  constructor(data?: ModelArg<WorkflowPreferences>) {
    super(data);
  }

  /** Singleton row id; always {@link WORKFLOW_PREFERENCES_ID}. */
  @pk()
  @uielement("ngx-decaf-crud-field", {
    label: "harness.workflow.preferences.id.label",
    hidden: ["create", "update", "read", "delete"],
  })
  id!: string;

  /** Default poteto workflow state for sessions without an explicit switch. */
  @prop()
  @uielement("ngx-decaf-checkbox", {
    label: "harness.workflow.preferences.potetoDefault.label",
    switcher: true,
  })
  potetoDefault!: boolean;

  /** Optional budget target carried over from the upstream role file. */
  @prop()
  @uielement("ngx-decaf-crud-field", {
    label: "harness.workflow.preferences.budget.label",
    type: "text",
  })
  budget?: string;

  /** Whether child delegation may only use routes configured in the role catalog. */
  @prop()
  @uielement("ngx-decaf-checkbox", {
    label: "harness.workflow.preferences.restrictSubagentModels.label",
    switcher: true,
  })
  restrictSubagentModels?: boolean;

  /** Poteto checkpoint trigger threshold as a share of the context window. */
  @prop()
  @uielement("ngx-decaf-crud-field", {
    label: "harness.workflow.preferences.checkpointContextPercent.label",
    type: "number",
  })
  checkpointContextPercent?: number;

  /** User turns after which the first poteto checkpoint fires. */
  @prop()
  @uielement("ngx-decaf-crud-field", {
    label: "harness.workflow.preferences.checkpointTriggerTurns.label",
    type: "number",
  })
  checkpointTriggerTurns?: number;

  /** User turns between poteto checkpoint reminders after the first one. */
  @prop()
  @uielement("ngx-decaf-crud-field", {
    label: "harness.workflow.preferences.checkpointRepeatTurns.label",
    type: "number",
  })
  checkpointRepeatTurns?: number;

  /** Last update timestamp in epoch milliseconds. */
  @prop()
  @uielement("ngx-decaf-crud-field", {
    label: "harness.workflow.preferences.updatedAt.label",
    type: "number",
  })
  updatedAt!: number;
}
