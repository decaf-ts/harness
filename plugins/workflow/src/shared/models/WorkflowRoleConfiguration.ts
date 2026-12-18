import "reflect-metadata";
import { pk, table } from "@decaf-ts/core";
import { WORKFLOW_ROLES_TABLE } from "../constants/tables";
import {
  Model,
  type ModelArg,
  list,
  model,
} from "@decaf-ts/decorator-validation";
import { prop } from "@decaf-ts/decoration";
import { uielement, uimodel } from "@decaf-ts/ui-decorators";
import type { WorkflowRoute } from "../roles/route";

/**
 * @description Persisted role route configuration
 * @summary Replaces the upstream `$DSH_HOME/pstack-models.json` file with one
 * decaf model row per role. `role` is the normalized role key, the primary key
 * of the row; `routes` holds the structured provider/model entries the role
 * service validates before writing. Additive `@uimodel`/`@uielement` metadata
 * lets the workflow surface render the row through the shared decaf model
 * renderer without changing persistence semantics.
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
@table(WORKFLOW_ROLES_TABLE)
@uimodel("ngx-decaf-crud-form", { class: "dcfh-workflow-role-model" })
@model()
export class WorkflowRoleConfiguration extends Model {
  static readonly description = "Persisted workflow role route configuration.";

  constructor(data?: ModelArg<WorkflowRoleConfiguration>) {
    super(data);
  }

  /** Normalized workflow role key. */
  @pk()
  @uielement("ngx-decaf-crud-field", {
    label: "harness.workflow.role.role.label",
    hidden: ["create", "update", "read", "delete"],
  })
  role!: string;

  /** Configured model routes for the role. */
  @prop()
  @list(() => Object)
  @uielement("ngx-decaf-crud-field", {
    label: "harness.workflow.role.routes.label",
  })
  routes!: WorkflowRoute[];

  /** Last update timestamp in epoch milliseconds. */
  @prop()
  @uielement("ngx-decaf-crud-field", {
    label: "harness.workflow.role.updatedAt.label",
    type: "number",
  })
  updatedAt!: number;
}
