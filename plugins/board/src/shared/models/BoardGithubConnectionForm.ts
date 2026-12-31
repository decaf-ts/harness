/**
 * @module harness-board/shared/models/BoardGithubConnectionForm
 * @description The fields of the connection of a GitHub board source.
 */
import { Model, type ModelArg, model } from "@decaf-ts/decorator-validation";
import { uielement, uimodel } from "@decaf-ts/ui-decorators";

/**
 * @description Fields of the connection of a GitHub source as a person fills them
 * @summary No row: the server keeps the binding. The address is `baseUrl`, the same field of the config the GitHub provider reads.
 * @class BoardGithubConnectionForm
 * @extends Model
 */
@uimodel("ngx-decaf-crud-form")
@model()
export class BoardGithubConnectionForm extends Model {
  constructor(data?: ModelArg<BoardGithubConnectionForm>) {
    super(data);
  }

  @uielement("ngx-decaf-crud-field", {
    label: "harness.board.sources.owner",
    type: "text",
    autocomplete: "off",
  })
  owner?: string;

  @uielement("ngx-decaf-crud-field", {
    label: "harness.board.sources.repo",
    type: "text",
    autocomplete: "off",
  })
  repo?: string;

  @uielement("ngx-decaf-crud-field", {
    label: "harness.board.sources.githubBaseUrl",
    type: "text",
    autocomplete: "off",
  })
  baseUrl?: string;

  @uielement("ngx-decaf-crud-field", {
    label: "harness.board.sources.network",
    helperText: "harness.board.sources.networkHelp",
    type: "checkbox",
    switcher: true,
    readonly: false,
  })
  network?: boolean;
}
