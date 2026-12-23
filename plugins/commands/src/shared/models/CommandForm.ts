/**
 * @module harness-commands/shared/models/CommandForm
 * @description The form that creates or edits a custom command.
 */
import { Model, type ModelArg, model } from "@decaf-ts/decorator-validation";
import { OperationKeys } from "@decaf-ts/db-decorators";
import { hideOn, uielement, uimodel } from "@decaf-ts/ui-decorators";

/** Value of the scope selectors for the commands of the user; any other value is a workspace id. */
export const USER_SCOPE = "user";

/** One choice of a scope selector. */
export interface ScopeOption {
  readonly value: string;
  readonly text: string;
}

let scopes: readonly ScopeOption[] = [];

/** Gives the scopes the form offers: the workspaces are known only at run time. */
export function setScopeOptions(options: readonly ScopeOption[]): void {
  scopes = options;
}

/**
 * @description Fields of a custom command as a person fills them
 * @summary No row: the content of a command is its file. An `update` form leaves out the name and the scope,
 * which never change.
 * @class CommandForm
 * @extends Model
 */
@uimodel("ngx-decaf-crud-form")
@model()
export class CommandForm extends Model {
  constructor(data?: ModelArg<CommandForm>) {
    super(data);
  }

  @uielement("ngx-decaf-crud-field", {
    label: "settings.commands.fieldName",
    placeholder: "my-command",
    autocomplete: "off",
    type: "text",
  })
  @hideOn(OperationKeys.UPDATE)
  name!: string;

  @uielement("ngx-decaf-crud-field", {
    label: "settings.commands.fieldScope",
    type: "select",
    required: true,
    startEmpty: false,
    // The options are names, not translation keys.
    translatable: false,
    options: () => [...scopes],
  })
  @hideOn(OperationKeys.UPDATE)
  scope!: string;

  @uielement("ngx-decaf-crud-field", { label: "settings.commands.fieldDescription", type: "text" })
  description?: string;

  @uielement("ngx-decaf-crud-field", { label: "settings.commands.fieldArgumentHint", type: "text" })
  argumentHint?: string;

  @uielement("ngx-decaf-crud-field", { label: "settings.commands.fieldPrompt", type: "textarea", rows: 8 })
  prompt!: string;
}
