import { email, Model, model, type ModelArg, required } from '@decaf-ts/decorator-validation';
import { HTML5InputTypes, uielement, uipageprop, uisteppedmodel } from '@decaf-ts/ui-decorators';

/** Stepped form model: one entry per step, `@uipageprop(n)` places each field. Replace the fields with your own. */
@uisteppedmodel(
  'ngx-decaf-crud-wizard',
  [
    { title: 'supplier.step1.title', description: 'supplier.step1.description' },
    { title: 'supplier.step2.title', description: 'supplier.step2.description' },
  ],
  true
)
@model()
export class SupplierForm extends Model {
  @required()
  @uielement('ngx-decaf-crud-field', { label: 'supplier.name.label' })
  @uipageprop(1)
  name!: string;

  @required()
  @email()
  @uielement('ngx-decaf-crud-field', { label: 'supplier.email.label', type: HTML5InputTypes.EMAIL })
  @uipageprop(2)
  email!: string;

  constructor(args: ModelArg<SupplierForm> = {}) {
    super(args);
  }
}
