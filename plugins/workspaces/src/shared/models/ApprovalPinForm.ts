/**
 * @module harness-workspaces/shared/models/ApprovalPinForm
 * @description Forms of the approval PIN: create, change and remove.
 * @summary No row: the server keeps only a hash of the PIN. One model per action, each drawn by the
 * settings form with the PIN field of the library.
 */
import "reflect-metadata";
import { Model, model, type ModelArg } from "@decaf-ts/decorator-validation";
import { uielement, uimodel } from "@decaf-ts/ui-decorators";

/** Boxes of the PIN field; the server asks for 4 characters or more. */
export const APPROVAL_PIN_BOXES = 6;

/** Props of every PIN field. The settings row draws the label, so the title of the field is hidden. */
const pinField = (label: string) => ({
  label: `settings.workspace.approvalPin.${label}`,
  introText: `settings.workspace.approvalPin.${label}`,
  length: APPROVAL_PIN_BOXES,
  initialFocusField: -1,
  theme: { title: "hidden" },
});

/** Form that creates a PIN. */
@uimodel("ngx-decaf-harness-settings-form")
@model()
export class ApprovalPinCreateForm extends Model {
  constructor(data?: ModelArg<ApprovalPinCreateForm>) {
    super(data);
  }

  @uielement("ngx-decaf-pin", pinField("next"))
  pin!: string;

  @uielement("ngx-decaf-pin", pinField("repeat"))
  repeat!: string;
}

/** Form that changes the PIN. */
@uimodel("ngx-decaf-harness-settings-form")
@model()
export class ApprovalPinChangeForm extends Model {
  constructor(data?: ModelArg<ApprovalPinChangeForm>) {
    super(data);
  }

  @uielement("ngx-decaf-pin", pinField("current"))
  currentPin!: string;

  @uielement("ngx-decaf-pin", pinField("next"))
  pin!: string;

  @uielement("ngx-decaf-pin", pinField("repeat"))
  repeat!: string;
}

/** Form that removes the PIN. */
@uimodel("ngx-decaf-harness-settings-form")
@model()
export class ApprovalPinRemoveForm extends Model {
  constructor(data?: ModelArg<ApprovalPinRemoveForm>) {
    super(data);
  }

  @uielement("ngx-decaf-pin", pinField("current"))
  currentPin!: string;
}
