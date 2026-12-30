import { ChangeDetectionStrategy, Component, EnvironmentInjector, inject } from '@angular/core';
import { ActionRoles, DcfButtonComponent, getNgxModalCrudComponent } from '@decaf-ts/for-angular';
import { ContactForm } from './contact.form';

/**
 * Host that type-checks the `form-in-modal` template fragment against the library source.
 * Copy `template.html`, `openForm()` and `contact.form.ts`; `save()` receives the submitted values.
 */
@Component({
  selector: 'ui-block-form-in-modal',
  standalone: true,
  imports: [DcfButtonComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './template.html',
})
export class FormInModalBlockComponent {
  private readonly injector = inject(EnvironmentInjector);

  async openForm(): Promise<void> {
    const modal = await getNgxModalCrudComponent(new ContactForm({}), { title: 'contact.title' }, {}, {}, this.injector);
    const { data, role } = await modal.onDidDismiss();
    if (role !== ActionRoles.confirm) return;
    await this.save(data);
  }

  async save(_values: unknown): Promise<void> {
    // persist the values here, then refresh the list
  }
}
