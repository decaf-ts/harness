/**
 * @module harness-board/shared/models/BoardZendeskConnectionForm
 * @description The fields of the connection of a Zendesk board source.
 */
import { Model, type ModelArg, model } from "@decaf-ts/decorator-validation";
import { uielement, uimodel } from "@decaf-ts/ui-decorators";

/**
 * @description Fields of the connection of a Zendesk source as a person fills them
 * @summary No row: the server keeps the binding. Zendesk has no network switch: `baseUrl` is the site and `username` the account e-mail.
 * @class BoardZendeskConnectionForm
 * @extends Model
 */
@uimodel("ngx-decaf-crud-form")
@model()
export class BoardZendeskConnectionForm extends Model {
  constructor(data?: ModelArg<BoardZendeskConnectionForm>) {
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
}
