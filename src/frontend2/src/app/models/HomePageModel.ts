/**
 * @module app/models/HomePageModel
 * @description Route model of the Home page.
 * @summary Rendered by the default lazy page through the route's `model` loader; content comes later.
 */
import { model, Model, type ModelArg } from '@decaf-ts/decorator-validation';
import { uielement, uilayout, uilayoutprop } from '@decaf-ts/ui-decorators';

@uilayout('ngx-decaf-section', true, 1)
@model()
export class HomePageModel extends Model {
  constructor(args: ModelArg<HomePageModel> = {}) {
    super(args);
  }

  @uielement('ngx-decaf-card-title', { ariaLevel: '1', content: 'menu.home', translatable: true })
  @uilayoutprop('full')
  title!: string;
}
