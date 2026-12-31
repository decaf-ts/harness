/**
 * @module harness-board/shared/models/BoardLinearConnectionForm
 * @description The fields of the connection of a Linear board source.
 */
import { Model, type ModelArg, model } from "@decaf-ts/decorator-validation";
import { uielement, uimodel } from "@decaf-ts/ui-decorators";

/**
 * @description Fields of the connection of a Linear source as a person fills them
 * @summary No row: the server keeps the binding. Linear has no address; `teamKeys` is the list of team keys, separated by commas.
 * @class BoardLinearConnectionForm
 * @extends Model
 */
@uimodel("ngx-decaf-crud-form")
@model()
export class BoardLinearConnectionForm extends Model {
  constructor(data?: ModelArg<BoardLinearConnectionForm>) {
    super(data);
  }

  @uielement("ngx-decaf-crud-field", {
    label: "harness.board.sources.teamKeys",
    type: "text",
    autocomplete: "off",
  })
  teamKeys?: string;
}
