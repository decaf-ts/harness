import { email, Model, model, type ModelArg, required } from '@decaf-ts/decorator-validation';
import { HTML5InputTypes, uielement, uimodel } from '@decaf-ts/ui-decorators';

/** Form model: no primary key. Replace the fields with your own. */
@uimodel('ngx-decaf-crud-form')
@model()
export class ContactForm extends Model {
  @required()
  @uielement('ngx-decaf-crud-field', { label: 'contact.name.label' })
  name!: string;

  @required()
  @email()
  @uielement('ngx-decaf-crud-field', { label: 'contact.email.label', type: HTML5InputTypes.EMAIL })
  email!: string;

  constructor(args: ModelArg<ContactForm> = {}) {
    super(args);
  }
}
