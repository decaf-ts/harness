import { ChangeDetectionStrategy, Component, EnvironmentInjector, inject } from '@angular/core';
import { OperationKeys } from '@decaf-ts/db-decorators';
import { ActionRoles, DcfButtonComponent, presentModalConfirm } from '@decaf-ts/for-angular';

/**
 * Host that type-checks the `confirm-destructive-action` template fragment against the library source.
 * Copy `template.html` and `confirmDelete()`; `deleteRecord()` is where your delete goes.
 */
@Component({
  selector: 'ui-block-confirm-destructive-action',
  standalone: true,
  imports: [DcfButtonComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './template.html',
})
export class ConfirmDestructiveActionBlockComponent {
  private readonly injector = inject(EnvironmentInjector);

  /** The record to delete; `item` is the display name shown in the message. */
  readonly record = { uid: '1', item: 'Record name', pk: 'id' };

  async confirmDelete(): Promise<void> {
    const modal = await presentModalConfirm(
      { role: OperationKeys.DELETE, data: this.record },
      ActionRoles.confirm,
      this.injector
    );
    const { role } = await modal.onDidDismiss();
    if (role !== ActionRoles.confirm) return;
    await this.deleteRecord(this.record.uid);
  }

  async deleteRecord(_uid: string): Promise<void> {
    // call the repository delete here, then refresh the list
  }
}
