/**
 * @module harness-workspaces/shared/models/ApprovalPinForm
 * @description Forms of the approval PIN: create, change and confirm.
 * @summary No row: the server keeps only a hash of the PIN. One model per action, each drawn with the
 * PIN field of the library. The number of boxes follows the settings, see {@link sizePinField}.
 */
import "reflect-metadata";
import { Model, model, type ModelArg } from "@decaf-ts/decorator-validation";
import { uielement, uimodel } from "@decaf-ts/ui-decorators";
import { DEFAULT_WORKSPACE_SETTINGS } from "../settings.js";

/** Props of every PIN field: the title of the field is its label. */
const pinField = (label: string) => ({
  introText: `settings.workspace.approvalPin.${label}`,
  length: DEFAULT_WORKSPACE_SETTINGS.approvalPinLength,
  initialFocusField: -1,
});

/** Form that creates a PIN. */
@uimodel("ngx-decaf-crud-form")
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
@uimodel("ngx-decaf-crud-form")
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

/** Form that asks the saved PIN, to remove it or to turn it off. */
@uimodel("ngx-decaf-crud-form")
@model()
export class ApprovalPinConfirmForm extends Model {
  constructor(data?: ModelArg<ApprovalPinConfirmForm>) {
    super(data);
  }

  @uielement("ngx-decaf-pin", pinField("current"))
  currentPin!: string;
}

/**
 * @description Declare a PIN field again for the PIN it takes, before the form is drawn
 * @summary A length of `0` is a PIN of an earlier version, of unknown length and characters: it is typed
 * in a password field. The renderer reads a copy of the metadata, so the element is declared, not changed.
 * @param {Function} form - one of the PIN forms.
 * @param {string} field - its field.
 * @param {string} label - text key of the field.
 * @param {number} length - digits of the PIN.
 * @return {void}
 * @function sizePinField
 */
export function sizePinField(form: new () => Model, field: string, label: string, length: number): void {
  const props = pinField(label);
  const element = length
    ? uielement("ngx-decaf-pin", { ...props, length })
    : uielement("ngx-decaf-crud-field", { label: props.introText, type: "password" });
  element(form.prototype, field);
}
