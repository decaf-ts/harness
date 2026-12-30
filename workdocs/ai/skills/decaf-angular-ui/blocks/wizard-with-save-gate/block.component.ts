import { ChangeDetectionStrategy, Component } from '@angular/core';
import { OperationKeys } from '@decaf-ts/db-decorators';
import { ComponentEventNames } from '@decaf-ts/ui-decorators';
import {
  CRUD_WIZARD_PAGE_CHANGE_HANDLER,
  DcfButtonComponent,
  DcfRendererComponent,
  getNgxToast,
  type ICrudFormEvent,
  type ICrudWizardPageEvent,
  type KeyValue,
} from '@decaf-ts/for-angular';
import { SupplierForm } from './supplier.form';

/**
 * Host that type-checks the `wizard-with-save-gate` template fragment against the library source.
 * Copy `template.html`, the fields and methods below, and `supplier.form.ts`; `savePage()` and
 * `finish()` are where your service calls go.
 */
@Component({
  selector: 'ui-block-wizard-with-save-gate',
  standalone: true,
  imports: [DcfButtonComponent, DcfRendererComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './template.html',
})
export class WizardWithSaveGateBlockComponent {
  readonly form = new SupplierForm({});
  readonly operation = OperationKeys.CREATE;

  /** Plain arrows, so `this` is this host. */
  readonly handlers = {
    [CRUD_WIZARD_PAGE_CHANGE_HANDLER]: (event: ICrudWizardPageEvent) => this.confirmPage(event),
    [ComponentEventNames.Submit]: (event: ICrudFormEvent) => this.finish(event.data as KeyValue),
  };

  /** Page gate: `false` keeps the page and what was typed. */
  async confirmPage(event: ICrudWizardPageEvent): Promise<boolean> {
    try {
      await this.savePage(event.page, event.data);
      return true;
    } catch {
      void getNgxToast().error('supplier.save_failed'); // not awaited: the wizard stays busy until this method returns
      return false;
    }
  }

  async savePage(_page: number, _data: KeyValue): Promise<void> {
    // persist one step here; it runs again when the user goes back and forward, so make it an upsert
  }

  async finish(_data: KeyValue): Promise<void> {
    // every step was accepted: persist or navigate here
  }

  saveDraft(): void {
    // extra action, between Back and Next on every step
  }
}
