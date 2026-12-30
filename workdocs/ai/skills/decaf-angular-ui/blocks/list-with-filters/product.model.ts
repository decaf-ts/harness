import { index, pk } from '@decaf-ts/core';
import { Model, model, type ModelArg, required } from '@decaf-ts/decorator-validation';
import { uielement, uilistmodel, uilistprop } from '@decaf-ts/ui-decorators';

/** Listed model. `@index()` properties are the ones the filter offers. Replace with your own. */
@uilistmodel('ngx-decaf-list-item')
@model()
export class ProductModel extends Model {
  @pk({ type: Number })
  @uilistprop('uid')
  id!: number;

  @required()
  @index()
  @uilistprop('title')
  @uielement('ngx-decaf-crud-field', { label: 'product.name.label' })
  name!: string;

  constructor(args: ModelArg<ProductModel> = {}) {
    super(args);
  }
}
