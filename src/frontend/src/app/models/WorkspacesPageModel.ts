/**
 * @module app/models/WorkspacesPageModel
 * @description Route model of the Workspaces page.
 * @summary Rendered by the default lazy page through the route's `model` loader; the page header renders the route title; content comes later.
 */
import { model, Model, type ModelArg } from '@decaf-ts/decorator-validation';
import { uilayout } from '@decaf-ts/ui-decorators';

@uilayout('ngx-decaf-section', true, 1)
@model()
export class WorkspacesPageModel extends Model {
  constructor(args: ModelArg<WorkspacesPageModel> = {}) {
    super(args);
  }
}
