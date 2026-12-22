/**
 * @module agent/components/harness-feedback-dialog/harness-feedback-dialog.component
 * @description Session feedback dialog opened by the bare `/feedback` command.
 * @summary Offers the seven fixed feedback categories as toggleable chips and
 * an optional free-text description; every field is optional. The dialog is
 * purely presentational: the host posts the draft through the feedback route,
 * shows the toast and closes it on success.
 */
import { CommonModule } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  effect,
  input,
  model,
  output,
  signal,
  untracked,
} from '@angular/core';
import {
  DcfButtonComponent,
  DcfTextAreaComponent,
  DcfTranslatePipe,
  Dynamic,
  generateRandomValue,
} from '@decaf-ts/for-angular';
import type { IDecafComponent } from '@decaf-ts/for-angular';
import { FEEDBACK_CATEGORIES } from '@decaf-ts/harness/shared';
import type { FeedbackCategory } from '@decaf-ts/harness/shared';
import { DcfHarnessModalComponent } from '../../../harness/modal/harness-modal/harness-modal.component';
import { harnessFeedbackDialogTheme } from './theme';
import type { IHarnessFeedbackDialogTheme } from './theme';

/** Draft emitted when the user submits the feedback dialog. */
export interface HarnessFeedbackDraft {
  /** Selected category, when one was picked. */
  readonly category?: FeedbackCategory;
  /** Trimmed description, when one was typed. */
  readonly description?: string;
}

/**
 * @description Session feedback dialog (`ngx-decaf-harness-feedback-dialog`)
 * @summary Built on the shared {@link DcfHarnessModalComponent} frame. Renders
 * the fixed category taxonomy as toggleable chips (`aria-pressed`) and an
 * optional description field; emits `submit` with the optional draft.
 * @class DcfHarnessFeedbackDialogComponent
 * @category Agent
 */
@Dynamic()
@Component({
  selector: 'ngx-decaf-harness-feedback-dialog',
  standalone: true,
  imports: [
    CommonModule,
    DcfButtonComponent,
    DcfHarnessModalComponent,
    DcfTextAreaComponent,
    DcfTranslatePipe,
  ],
  templateUrl: './harness-feedback-dialog.component.html',
  styleUrl: './harness-feedback-dialog.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DcfHarnessFeedbackDialogComponent implements IDecafComponent {
  /** Whether the dialog is open (two-way). */
  readonly open = model(false);
  /** Disables the controls while the host posts the feedback. */
  readonly busy = input(false);
  /** Caller-provided classes appended to the dialog frame. */
  readonly className = input('');
  /** Per-instance identifier for the shared component contract. */
  readonly uid = input(
    `dcf-harness-feedback-dialog-${generateRandomValue()}`
  );
  /** Current locale model for the shared component contract. */
  readonly locale = model('');
  /** Refreshing model for the shared component contract. */
  readonly refreshing = model(false);
  /** Whether the component follows the media service's dark palette. */
  readonly enableDarkMode = input(true);

  /** Emits the optional draft the user submitted. */
  readonly submit = output<HarnessFeedbackDraft>();

  /** Tailwind class slots of the component. */
  readonly theme: IHarnessFeedbackDialogTheme = harnessFeedbackDialogTheme;
  /** Categories in presentation order. */
  protected readonly categories = FEEDBACK_CATEGORIES;
  /** Currently selected category, or `null`. */
  protected readonly category = signal<FeedbackCategory | null>(null);
  /** Free-text description draft. */
  protected readonly description = signal('');

  constructor() {
    effect(() => {
      if (!this.open()) return;
      untracked(() => {
        this.category.set(null);
        this.description.set('');
      });
    });
  }

  /** Toggles one category chip; every field is optional. */
  protected toggleCategory(category: FeedbackCategory): void {
    if (this.busy()) return;
    this.category.update((current) =>
      current === category ? null : category
    );
  }

  /** Keeps the description draft in sync with the textarea. */
  protected handleDescription(value: string | null | undefined): void {
    this.description.set(value ?? '');
  }

  /** Emits the optional draft; empty fields are omitted. */
  protected handleSubmit(): void {
    if (this.busy()) return;
    const category = this.category();
    const description = this.description().trim();
    this.submit.emit({
      ...(category !== null ? { category } : {}),
      ...(description.length > 0 ? { description } : {}),
    });
  }

  /** Closes the dialog when the modal frame requests it. */
  protected handleClosed(): void {
    this.open.set(false);
  }
}
