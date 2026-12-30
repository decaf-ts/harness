/**
 * @module harness-chat/ui/components/rewind-dialog/rewind-dialog.component
 * @description The question the chat asks before it rolls a conversation back.
 */
import { ChangeDetectionStrategy, Component, ElementRef, computed, inject, input, model, output } from '@angular/core';
import {
  DcfButtonComponent,
  DcfSpinnerComponent,
  DcfTranslatePipe,
  Dynamic,
  generateRandomValue,
} from '@decaf-ts/for-angular';
import type { IDecafComponent } from '@decaf-ts/for-angular';
import { DcfHarnessModalComponent, DcfHarnessModalSectionComponent } from '@decaf-ts/harness-core/ui/common';
import { chatRewindDialogTheme } from './theme';
import type { IChatRewindDialogTheme } from './theme';

/** Longest piece of the reply quoted in the question. */
const PREVIEW_LENGTH = 200;

/**
 * @description Question asked before a rewind, in the modal of the harness
 * @summary Says what the rewind does: what is kept, the session that continues it, what happens to the current one,
 * and that files are not restored. The screen cannot tell which part of a stopped reply was saved, so one text covers
 * both cases; the start of the reply is quoted only to name the one the user chose. Cancel has the first focus.
 * It only asks: the chat runs the rewind on `confirmEvent` and closes the dialog.
 * @class DcfHarnessChatRewindDialogComponent
 */
@Dynamic()
@Component({
  selector: 'ngx-decaf-harness-chat-rewind-dialog',
  standalone: true,
  imports: [
    DcfButtonComponent,
    DcfSpinnerComponent,
    DcfTranslatePipe,
    DcfHarnessModalComponent,
    DcfHarnessModalSectionComponent,
  ],
  templateUrl: './rewind-dialog.component.html',
  styleUrl: './rewind-dialog.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DcfHarnessChatRewindDialogComponent implements IDecafComponent {
  /** Whether the question is open (two-way); every way of closing it writes `false`. */
  readonly open = model(false);
  /** Whether the rewind runs; disables both actions and keeps the window open. */
  readonly busy = input(false);
  /** Text of the reply the user chose. */
  readonly reply = input('');
  /** Caller-provided classes appended to the dialog frame. */
  readonly className = input('');
  /** Unique component instance id. */
  readonly uid = input(`dcf-harness-chat-rewind-dialog-${generateRandomValue()}`);
  /** Application locale. */
  readonly locale = model('');
  /** Whether the component is refreshing. */
  readonly refreshing = model(false);
  /** Shared contract; the modal follows the palette of the media service. */
  readonly enableDarkMode = input(true);

  /** Emits when the user confirms the rewind. */
  readonly confirmEvent = output<void>();

  /** Tailwind class slots of the component. */
  readonly theme: IChatRewindDialogTheme = chatRewindDialogTheme;
  /** What the question names, by translation key, in order. */
  protected readonly facts = ['forkAt', 'child', 'source', 'files'] as const;
  /** Start of the reply on one line; empty when it has no text. */
  protected readonly preview = computed(() => {
    const letters = Array.from(this.reply().replace(/\s+/g, ' ').trim());
    return letters.slice(0, PREVIEW_LENGTH).join('') + (letters.length > PREVIEW_LENGTH ? '…' : '');
  });

  constructor() {
    // The modal closes on its button and on the mask whatever the caller says: while the rewind runs no click
    // reaches it, so the window does not go away as if the rewind had been cancelled.
    inject<ElementRef<HTMLElement>>(ElementRef).nativeElement.addEventListener(
      'click',
      (event) => {
        if (this.busy()) event.stopPropagation();
      },
      { capture: true }
    );
  }

  /** Emits the answer once: nothing while the rewind already runs. */
  protected handleConfirm(): void {
    if (!this.busy()) this.confirmEvent.emit();
  }
}
