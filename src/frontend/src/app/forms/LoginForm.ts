/**
 * @module app/forms/LoginForm
 * @description Login form model of the harness client.
 * @summary The harness server authenticates with a Bearer token, so the form asks for that token.
 * The submit handler stores it and opens the home page; any non-empty token is accepted because the
 * server defines its format.
 */
import { model, Model, type ModelArg, required } from '@decaf-ts/decorator-validation';
import { ComponentEventNames, uielement, uihandlers, uimodel } from '@decaf-ts/ui-decorators';
import { LoginHandler } from '../handlers/LoginHandler';

@uimodel('ngx-decaf-crud-form', { locale: 'login', buttons: { clear: false, submit: { label: 'submit' } } })
@uihandlers({ [ComponentEventNames.Submit]: LoginHandler })
@model()
export class LoginForm extends Model {
  constructor(args: ModelArg<LoginForm> = {}) {
    super(args);
  }

  @required()
  @uielement('ngx-decaf-crud-field', { label: 'login.token', placeholder: 'login.token_placeholder' })
  token!: string;
}
