/**
 * @module harness-board/shared/models/BoardColumnForm
 * @description The form that creates or edits a column of a board.
 */
import { Model, type ModelArg, model } from "@decaf-ts/decorator-validation";
import { OperationKeys } from "@decaf-ts/db-decorators";
import { hideOn, uielement, uimodel } from "@decaf-ts/ui-decorators";

/** One choice of a select of the form. */
export interface BoardColumnOption {
  readonly value: string;
  readonly text: string;
}

let statuses: readonly BoardColumnOption[] = [];
let sources: readonly BoardColumnOption[] = [];

/** Gives the statuses the form offers, translated, when the window opens. */
export function setStatusOptions(options: readonly BoardColumnOption[]): void {
  statuses = options;
}

/** Gives the sources the form offers, translated, when the window opens. */
export function setSourceOptions(options: readonly BoardColumnOption[]): void {
  sources = options;
}

/**
 * @description Fields of a board column as a person fills them
 * @summary No row: the server owns the columns. An `update` form leaves out the status, which
 * never changes, so the status options are given only on create.
 * @class BoardColumnForm
 * @extends Model
 */
@uimodel("ngx-decaf-crud-form")
@model()
export class BoardColumnForm extends Model {
  constructor(data?: ModelArg<BoardColumnForm>) {
    super(data);
  }

  @uielement("ngx-decaf-crud-field", {
    label: "harness.board.settings.fieldTitle",
    type: "text",
    required: true,
    maxlength: 60,
    autocomplete: "off",
  })
  title!: string;

  @uielement("ngx-decaf-crud-field", {
    label: "harness.board.settings.fieldStatus",
    helperText: "harness.board.settings.fieldStatusHelp",
    type: "select",
    required: true,
    startEmpty: false,
    // The options are translated names, not translation keys.
    translatable: false,
    options: () => [...statuses],
  })
  @hideOn(OperationKeys.UPDATE)
  status!: string;

  @uielement("ngx-decaf-crud-field", {
    label: "harness.board.settings.fieldSource",
    type: "select",
    required: true,
    startEmpty: false,
    // The options are translated names, not translation keys.
    translatable: false,
    options: () => [...sources],
  })
  source?: string;
}
