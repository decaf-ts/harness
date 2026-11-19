import "reflect-metadata";
import { pk, table } from "@decaf-ts/core";
import {
  Model,
  type ModelArg,
  list,
  model,
} from "@decaf-ts/decorator-validation";
import { prop } from "@decaf-ts/decoration";
import type { WorkflowRoute } from "../roles/route.js";

/**
 * @description Persisted role route configuration
 * @summary Replaces the upstream `$DSH_HOME/pstack-models.json` file with one
 * decaf model row per role. `role` is the normalized role key, the primary key
 * of the row; `routes` holds the structured provider/model entries the role
 * service validates before writing.
 * @param {ModelArg<WorkflowRoleConfiguration>} [data] - optional initial values.
 * @class WorkflowRoleConfiguration
 * @extends Model
 * @category Plugins
 * @memberOf module:harness-workflow
 * @example
 * ```typescript
 * const row = new WorkflowRoleConfiguration({
 *   role: "bug-fix",
 *   routes: [{ provider: "deepseek", model: "deepseek-chat" }],
 *   updatedAt: Date.now(),
 * });
 * ```
 */
@table("harness_workflow_roles")
@model()
export class WorkflowRoleConfiguration extends Model {
  constructor(data?: ModelArg<WorkflowRoleConfiguration>) {
    super(data);
  }

  /** Normalized workflow role key. */
  @pk()
  role!: string;

  /** Configured model routes for the role. */
  @prop()
  @list(() => Object)
  routes!: WorkflowRoute[];

  /** Last update timestamp in epoch milliseconds. */
  @prop()
  updatedAt!: number;
}
