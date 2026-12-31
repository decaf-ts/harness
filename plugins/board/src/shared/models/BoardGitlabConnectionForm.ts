/**
 * @module harness-board/shared/models/BoardGitlabConnectionForm
 * @description The fields of the connection of a GitLab board source.
 */
import { Model, type ModelArg, model } from "@decaf-ts/decorator-validation";
import { uielement, uimodel } from "@decaf-ts/ui-decorators";

/**
 * @description Fields of the connection of a GitLab source as a person fills them
 * @summary No row: the server keeps the binding. The project path is `projectPath`, the address is
 * `baseUrl` and `network` lets a server inside the person's own network pass the address guard.
 * @class BoardGitlabConnectionForm
 * @extends Model
 */
@uimodel("ngx-decaf-crud-form")
@model()
export class BoardGitlabConnectionForm extends Model {
  constructor(data?: ModelArg<BoardGitlabConnectionForm>) {
    super(data);
  }

  @uielement("ngx-decaf-crud-field", {
    label: "harness.board.sources.projectPath",
    type: "text",
    autocomplete: "off",
  })
  projectPath?: string;

  @uielement("ngx-decaf-crud-field", {
    label: "harness.board.sources.gitlabBaseUrl",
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
