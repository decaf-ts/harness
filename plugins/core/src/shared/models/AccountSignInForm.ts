/**
 * @module harness-core/shared/models/AccountSignInForm
 * @description Sign-in form model of the local account: user name and password.
 * @summary The login screen of the application renders this model through the library form; the
 * labels and the submit text belong to the application catalogue under `login`.
 */
import "reflect-metadata";
import { Model, type ModelArg, model, required } from "@decaf-ts/decorator-validation";
import { prop } from "@decaf-ts/decoration";
import { uielement, uimodel } from "@decaf-ts/ui-decorators";

/**
 * @description User name and password of the account door
 * @summary Required fields; the server decides the bounds and answers one message for a wrong user
 * name or password.
 * @class AccountSignInForm
 * @extends Model
 */
@uimodel("ngx-decaf-crud-form", { locale: "login", buttons: {
    clear: false,
    submit: { label: "submit" },
    secondary: { event: "token", text: "login.tokenButton", color: "default", fill: "clear" },
  },
})
@model()
export class AccountSignInForm extends Model {
  constructor(data?: ModelArg<AccountSignInForm>) {
    super(data);
  }

  /** User name of the account. */
  @required()
  @prop()
  @uielement("ngx-decaf-crud-field", {
    label: "login.username",
    type: "text",
    autocomplete: "username",
  })
  username!: string;

  /** Password of the account. */
  @required()
  @prop()
  @uielement("ngx-decaf-password-field", {
    label: "login.password",
    autocomplete: "current-password",
  })
  password!: string;
}
