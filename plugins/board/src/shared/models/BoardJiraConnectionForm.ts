/**
 * @module harness-board/shared/models/BoardJiraConnectionForm
 * @description The fields of the connection of a Jira board source.
 */
import { Model, type ModelArg, model } from "@decaf-ts/decorator-validation";
import { uielement, uimodel } from "@decaf-ts/ui-decorators";

/**
 * @description Fields of the connection of a Jira source as a person fills them
 * @summary No row: the server keeps the binding. The key is not here; the screen draws it.
 * `network` lets a server inside the person's own network pass the address guard.
 * @class BoardJiraConnectionForm
 * @extends Model
 */
@uimodel("ngx-decaf-crud-form")
@model()
export class BoardJiraConnectionForm extends Model {
  constructor(data?: ModelArg<BoardJiraConnectionForm>) {
    super(data);
  }

  @uielement("ngx-decaf-crud-field", {
    label: "harness.board.sources.baseUrl",
    type: "text",
    autocomplete: "off",
  })
  baseUrl?: string;

  @uielement("ngx-decaf-crud-field", {
    label: "harness.board.sources.username",
    type: "text",
    autocomplete: "off",
  })
  username?: string;

  @uielement("ngx-decaf-crud-field", {
    label: "harness.board.sources.network",
    helperText: "harness.board.sources.networkHelp",
    type: "checkbox",
    switcher: true,
    readonly: false,
  })
  network?: boolean;
}
