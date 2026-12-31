/**
 * @module harness-core/shared/models/AccountTokenForm
 * @description Sign-in form model of the server token.
 * @summary The modal of the login screen renders this model through the library form; its label
 * and submit text belong to the application catalogue under `login`.
 */
import "reflect-metadata";
import { Model, type ModelArg, model, required } from "@decaf-ts/decorator-validation";
import { prop } from "@decaf-ts/decoration";
import { uielement, uimodel } from "@decaf-ts/ui-decorators";

/**
 * @description Access token typed at the login screen
 * @summary Required field; the handler checks it with `GET /auth/session` before keeping it.
 * @class AccountTokenForm
 * @extends Model
 */
@uimodel("ngx-decaf-crud-form", { locale: "login", buttons: { clear: false, submit: { label: "submit" } } })
@model()
export class AccountTokenForm extends Model {
  constructor(data?: ModelArg<AccountTokenForm>) {
    super(data);
  }

  /** Token sent as the bearer credential. */
  @required()
  @prop()
  @uielement("ngx-decaf-crud-field", {
    label: "login.token",
    placeholder: "login.token_placeholder",
  })
  token!: string;
}
