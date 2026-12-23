/**
 * @module harness-dummy/ui/components/delete-dialog
 * @description The question asked before a record is deleted.
 */
import { ChangeDetectionStrategy, Component, ElementRef, computed, inject, input, model, output } from "@angular/core";
import {
  DcfButtonComponent,
  DcfSpinnerComponent,
  DcfTranslatePipe,
  Dynamic,
  generateRandomValue,
  mergeTheme,
} from "@decaf-ts/for-angular";
import type { IDecafComponent } from "@decaf-ts/for-angular";
import { DcfHarnessModalComponent, DcfHarnessModalSectionComponent } from "@harness/ui";
import type { IDummyDeleteDialogTheme } from "./theme";
import { dummyDeleteDialogTheme } from "./theme";

/**
 * @description Question before a delete (`ngx-decaf-harness-dummy-delete-dialog`), in the modal of the harness
 * @summary Shows what is deleted; Cancel has the first focus. It only asks: the list deletes on `confirmEvent` and closes it.
 * @class DcfHarnessDummyDeleteDialogComponent
 * @category Harness UI
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-dummy-delete-dialog",
  standalone: true,
  imports: [
    DcfButtonComponent,
    DcfHarnessModalComponent,
    DcfHarnessModalSectionComponent,
    DcfSpinnerComponent,
    DcfTranslatePipe,
  ],
  templateUrl: "./delete-dialog.component.html",
  styleUrl: "./delete-dialog.component.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DcfHarnessDummyDeleteDialogComponent implements IDecafComponent {
  /** Whether the question is open (two-way); every way of closing it writes `false`. */
  readonly open = model(false);
  /** Whether the delete runs; disables both actions and keeps the window open. */
  readonly busy = input(false);
  /** Text of what is deleted. */
  readonly text = input("");
  /** Consumer theme override. */
  readonly theme = input<Partial<IDummyDeleteDialogTheme>>();
  protected readonly resolvedTheme = computed(() => mergeTheme<IDummyDeleteDialogTheme>(dummyDeleteDialogTheme, this.theme()));
  /** Caller-provided classes, on the dialog frame. */
  readonly className = input("");
  /** Unique component instance id. */
  readonly uid = input(`dcf-harness-dummy-delete-dialog-${generateRandomValue()}`);
  /** Application locale. */
  readonly locale = model("");
  /** Whether the component is refreshing. */
  readonly refreshing = model(false);
  /** Shared contract; the modal follows the palette of the media service. */
  readonly enableDarkMode = input(true);

  /** The user confirmed; never emitted while `busy`. */
  readonly confirmEvent = output<void>();

  constructor() {
    // The modal closes on its button and on the mask whatever the caller says: while the delete runs no click reaches it, so the
    // window does not go away as if it had been cancelled.
    inject<ElementRef<HTMLElement>>(ElementRef).nativeElement.addEventListener(
      "click",
      (event) => {
        if (this.busy()) event.stopPropagation();
      },
      { capture: true }
    );
  }

  /** Emits the answer once: nothing while the delete already runs. */
  protected handleConfirm(): void {
    if (!this.busy()) this.confirmEvent.emit();
  }
}
