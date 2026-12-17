/**
 * @module app/pages/home/HomePageModel
 * @description Route model of the Home page.
 * @summary Rendered by the default lazy page through the route's `model` loader; hosts the library workspaces page.
 */
import { model, Model, type ModelArg } from '@decaf-ts/decorator-validation';
import { uielement, uilayout, uilayoutprop } from '@decaf-ts/ui-decorators';
import { HarnessWorkspacesPage } from '@decaf-ts/for-angular/harness-ui';

@uilayout('ngx-decaf-section', true, 1)
@model()
export class HomePageModel extends Model {
  static ngxProviders = [HarnessWorkspacesPage];

  constructor(args: ModelArg<HomePageModel> = {}) {
    super(args);
  }

  @uielement('ngx-decaf-harness-workspaces-page', {})
  @uilayoutprop('full')
  workspaces!: string;
}
