import "reflect-metadata";
import { pk, table } from "@decaf-ts/core";
import { Model, type ModelArg, model } from "@decaf-ts/decorator-validation";
import { prop } from "@decaf-ts/decoration";
import type { TaskStatus } from "../task/types";

/**
 * @description Persisted row of the log of a board source.
 * @summary One row in `harness_board_syncs` for each thing a source talk did
 * or refused, kept 30 days. `text` says what was done or why not, up to 300
 * characters, masked.
 * @class BoardSyncRow
 * @extends Model
 * @category Board
 */
@table("harness_board_syncs")
@model()
export class BoardSyncRow extends Model {
  constructor(data?: ModelArg<BoardSyncRow>) {
    super(data);
  }

  @pk() id!: string;

  @prop() sourceId!: string;

  /** Binding it was done with; `""` for the settings of the environment. */
  @prop() bindingId!: string;

  @prop() direction!: "pull" | "push";

  @prop() outcome!: "created" | "updated" | "skipped" | "failed" | "pending" | "written";

  @prop() externalId?: string;

  @prop() taskId?: string;

  /** What was done or why not, up to 300 characters, masked. */
  @prop() text!: string;

  @prop() createdAt!: number;
}

/**
 * @description Persisted column of a person.
 * @summary One row in `harness_board_columns` for each column and scope, with
 * the id `<projectId or "all">:<columnId>`. The row of `all` applies to every
 * project and the row of a project wins over it field by field. A row with
 * `status` defines a column of a person (`own:<uuid>`); a row over a base or
 * plugin column holds only what the person changed. A field that is absent is
 * not changed by this row.
 * @class BoardColumnRow
 * @extends Model
 * @category Board
 */
@table("harness_board_columns")
@model()
export class BoardColumnRow extends Model {
  constructor(data?: ModelArg<BoardColumnRow>) {
    super(data);
  }

  /** `<projectId or "all">:<columnId>`. */
  @pk() id!: string;

  /** The column this row changes. */
  @prop() columnId!: string;

  /** Project this row belongs to; absent is the row of all projects. */
  @prop() projectId?: string;

  /** Title given to the column. */
  @prop() title?: string;

  /** Only in the row that makes a column of a person. */
  @prop() status?: TaskStatus;

  /** Position of the column in the board. */
  @prop() order?: number;

  /** Whether the column is hidden from the board. */
  @prop() hidden?: boolean;

  /** `""` takes the source of the column away. */
  @prop() sourceId?: string;

  /** Revision of this row, raised on each change. */
  @prop() revision!: number;

  /** When the row was first written. */
  @prop() createdAt!: number;

  /** When the row was last written. */
  @prop() updatedAt!: number;
}
