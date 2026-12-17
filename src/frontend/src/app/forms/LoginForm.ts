/**
 * @module app/forms/LoginForm
 * @description Login form model of the harness client.
 * @summary The harness server authenticates with a Bearer token, so the form asks for that token.
 * The submit handler comes with the login flow.
 */
import { model, Model, type ModelArg, password, required } from '@decaf-ts/decorator-validation';
import { uielement, uimodel } from '@decaf-ts/ui-decorators';

@uimodel('ngx-decaf-crud-form', { locale: 'login', buttons: { clear: false, submit: { label: 'submit' } } })
@model()
export class LoginForm extends Model {
  constructor(args: ModelArg<LoginForm> = {}) {
    super(args);
  }

  @password()
  @required()
  @uielement('ngx-decaf-crud-field', { label: 'login.token', placeholder: 'login.token_placeholder' })
  token!: string;
}
