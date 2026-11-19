import "reflect-metadata";
import { pk, table } from "@decaf-ts/core";
import { Model, type ModelArg, model } from "@decaf-ts/decorator-validation";
import { prop } from "@decaf-ts/decoration";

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
 * @summary Holds the global poteto default and the optional budget target the
 * upstream role file kept beside its routes. Poteto per-session overrides are
 * durable session events, not rows in this table.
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
@table("harness_workflow_preferences")
@model()
export class WorkflowPreferences extends Model {
  constructor(data?: ModelArg<WorkflowPreferences>) {
    super(data);
  }

  /** Singleton row id; always {@link WORKFLOW_PREFERENCES_ID}. */
  @pk()
  id!: string;

  /** Default poteto workflow state for sessions without an explicit switch. */
  @prop()
  potetoDefault!: boolean;

  /** Optional budget target carried over from the upstream role file. */
  @prop()
  budget?: string;

  /** Last update timestamp in epoch milliseconds. */
  @prop()
  updatedAt!: number;
}
