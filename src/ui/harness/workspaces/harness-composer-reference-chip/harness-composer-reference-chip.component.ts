/**
 * @module harness-ui/workspaces/harness-composer-reference-chip/harness-composer-reference-chip.component
 * @description The chip of what a panel attached to the next message, with its list.
 * @summary Pointing at, focusing or clicking the chip lists every row; a row can be dropped, and
 * Backspace or Delete on the chip removes it whole, as deleting the chip from a draft does.
 */
import { ChangeDetectionStrategy, Component, ElementRef, inject, input, output, signal } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { DcfButtonComponent, DcfIconComponent, Dynamic } from '@decaf-ts/for-angular';
import type { ComposerReference } from '../composer-insert.service';
import { harnessComposerReferenceChipTheme } from './theme';
import type { IHarnessComposerReferenceChipTheme } from './theme';

/**
 * @description Composer chip listing the references of the next message.
 * @class DcfHarnessComposerReferenceChipComponent
 */
@Dynamic()
@Component({
  selector: 'ngx-decaf-harness-composer-reference-chip',
  standalone: true,
  imports: [DcfButtonComponent, DcfIconComponent, TranslatePipe],
  templateUrl: './harness-composer-reference-chip.component.html',
  styleUrl: './harness-composer-reference-chip.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DcfHarnessComposerReferenceChipComponent {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  /** Chip label. */
  readonly label = input('');
  /** Rows of the list. */
  readonly rows = input<ComposerReference['rows']>([]);

  /** Sprite icon of the chip. */
  readonly icon = input('pointer');

  /** Emits when the chip itself is clicked. */
  readonly openEvent = output<void>();
  /** Emits the zero-based row to drop. */
  readonly removeRowEvent = output<number>();
  /** Emits when the whole chip is removed. */
  readonly removeEvent = output<void>();

  /** Tailwind class slots of the component. */
  readonly theme: IHarnessComposerReferenceChipTheme = harnessComposerReferenceChipTheme;
  /** Whether the list is shown. */
  protected readonly open = signal(false);

  /** Closes the list when the focus leaves the chip and its list. */
  protected handleFocusOut(event: FocusEvent): void {
    const next = event.relatedTarget as Node | null;
    if (!next || !this.host.nativeElement.contains(next)) this.open.set(false);
  }
}
