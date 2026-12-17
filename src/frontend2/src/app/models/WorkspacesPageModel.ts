/**
 * @module app/models/WorkspacesPageModel
 * @description Route model of the Workspaces page.
 * @summary Rendered by the default lazy page through the route's `model` loader; content comes later.
 */
import { model, Model, type ModelArg } from '@decaf-ts/decorator-validation';
import { uielement, uilayout, uilayoutprop } from '@decaf-ts/ui-decorators';

@uilayout('ngx-decaf-section', true, 1)
@model()
export class WorkspacesPageModel extends Model {
  constructor(args: ModelArg<WorkspacesPageModel> = {}) {
    super(args);
  }

  @uielement('ngx-decaf-card-title', { ariaLevel: '1', content: 'menu.workspaces', translatable: true })
  @uilayoutprop('full')
  title!: string;
}
