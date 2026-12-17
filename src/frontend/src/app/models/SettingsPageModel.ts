/**
 * @module app/models/SettingsPageModel
 * @description Route model of the Settings page.
 * @summary Rendered by the default lazy page through the route's `model` loader; the page header renders the route title; content comes later.
 */
import { model, Model, type ModelArg } from '@decaf-ts/decorator-validation';
import { uilayout } from '@decaf-ts/ui-decorators';

@uilayout('ngx-decaf-section', true, 1)
@model()
export class SettingsPageModel extends Model {
  constructor(args: ModelArg<SettingsPageModel> = {}) {
    super(args);
  }
}
