import "reflect-metadata";
import { pk, table } from "@decaf-ts/core";
import { Model, type ModelArg, model } from "@decaf-ts/decorator-validation";
import { prop } from "@decaf-ts/decoration";

/**
 * @description Durable per-session poteto workflow selection
 * @summary Replaces the live-only override cache with a durable sidecar row.
 * The row is keyed by the durable session id and survives a server restart, so
 * an explicit per-session switch is not re-seeded from the global default after
 * the process restarts. The durable `workflow/poteto/mode` session event is
 * still appended for audit.
 * @class WorkflowPotetoMode
 * @extends Model
 * @category Plugins
 */
@table("harness_workflow_poteto_modes")
@model()
export class WorkflowPotetoMode extends Model {
  static readonly description =
    "Durable per-session poteto workflow mode selection.";

  constructor(data?: ModelArg<WorkflowPotetoMode>) {
    super(data);
  }

  /** Durable session id. */
  @pk()
  id!: string;

  /** Whether the poteto workflow is enabled for the session. */
  @prop()
  enabled!: boolean;

  /** Last update timestamp in epoch milliseconds. */
  @prop()
  updatedAt!: number;
}
