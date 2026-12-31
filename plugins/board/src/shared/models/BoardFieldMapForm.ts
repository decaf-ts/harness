/**
 * @module harness-board/shared/models/BoardFieldMapForm
 * @description The paths of the ticket fields a Jira source reads.
 */
import { Model, type ModelArg, model } from "@decaf-ts/decorator-validation";
import { uielement, uimodel } from "@decaf-ts/ui-decorators";

/**
 * @description Fields of the ticket a Jira source reads, as a person fills them
 * @summary No row: the mapping lives in the binding config.
 * @class BoardFieldMapForm
 * @extends Model
 */
@uimodel("ngx-decaf-crud-form")
@model()
export class BoardFieldMapForm extends Model {
  constructor(data?: ModelArg<BoardFieldMapForm>) {
    super(data);
  }

  @uielement("ngx-decaf-crud-field", {
    label: "harness.board.sources.field.title",
    type: "text",
    autocomplete: "off",
  })
  title?: string;

  @uielement("ngx-decaf-crud-field", {
    label: "harness.board.sources.field.description",
    type: "text",
    autocomplete: "off",
  })
  description?: string;

  @uielement("ngx-decaf-crud-field", {
    label: "harness.board.sources.field.priority",
    type: "text",
    autocomplete: "off",
  })
  priority?: string;

  @uielement("ngx-decaf-crud-field", {
    label: "harness.board.sources.field.labels",
    type: "text",
    autocomplete: "off",
  })
  labels?: string;

  @uielement("ngx-decaf-crud-field", {
    label: "harness.board.sources.field.sprint",
    type: "text",
    autocomplete: "off",
  })
  sprint?: string;
}
