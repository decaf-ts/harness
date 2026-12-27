/**
 * @module harness-workspaces/ui/components/rename-dialog
 * @description Rename question of one conversation.
 * @summary Closed while `renameDialog` of the list store is `null`. Open, it shows one library field
 * with the present title selected; Enter saves, Escape leaves, Cancel dismisses and the error of a
 * refusal shows beside the field. The title is sent as typed: the server cleans and cuts it at 120
 * bytes. The host element is `contents`.
 */
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  Injector,
  afterNextRender,
  effect,
  inject,
  signal,
  untracked,
} from "@angular/core";
import {
  DcfButtonComponent,
  DcfInputFieldComponent,
  DcfLabelComponent,
  DcfSpinnerComponent,
  DcfTranslatePipe,
  Dynamic,
  generateRandomValue,
} from "@decaf-ts/for-angular";
import { DcfHarnessModalComponent, DcfHarnessModalSectionComponent } from "@decaf-ts/harness-core/ui/common";
import { DcfHarnessWorkspacesListStore } from "../../services/session-list.store";
import { harnessWorkspacesRenameDialogTheme } from "./theme";
import type { IHarnessWorkspacesRenameDialogTheme } from "./theme";

/**
 * @description Rename question (`ngx-decaf-harness-workspaces-rename-dialog`).
 * @class DcfHarnessWorkspacesRenameDialogComponent
 * @category Harness UI
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-workspaces-rename-dialog",
  standalone: true,
  imports: [
    DcfButtonComponent,
    DcfHarnessModalComponent,
    DcfHarnessModalSectionComponent,
    DcfInputFieldComponent,
    DcfLabelComponent,
    DcfSpinnerComponent,
    DcfTranslatePipe,
  ],
  templateUrl: "./rename-dialog.component.html",
  host: { class: "contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DcfHarnessWorkspacesRenameDialogComponent {
  /** Theme slots of the question. */
  readonly theme: IHarnessWorkspacesRenameDialogTheme = harnessWorkspacesRenameDialogTheme;
  /** State and actions of the list the question belongs to. */
  protected readonly store = inject(DcfHarnessWorkspacesListStore);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);
  /** Title typed in the field. */
  protected readonly value = signal("");
  /** Uid-derived id of the field. */
  protected readonly inputId = `dcf-harness-rename-title-${generateRandomValue()}`;
  /** Uid-derived id of the error line. */
  protected readonly errorId = `dcf-harness-rename-error-${generateRandomValue()}`;
  /** Whether the last effect saw a save in flight. */
  private busyBefore = false;

  constructor() {
    // While the request runs no click closes the window as if it had been cancelled.
    this.host.nativeElement.addEventListener(
      "click",
      (event) => {
        if (this.store.renameBusy()) event.stopPropagation();
      },
      { capture: true }
    );
    effect(() => {
      const request = this.store.renameDialog();
      if (!request) return;
      untracked(() => {
        this.value.set(request.title);
        afterNextRender(
          () => {
            const input = this.host.nativeElement.querySelector<HTMLInputElement>(
              '[data-testid="sessions-list-rename-input"] input'
            );
            input?.focus();
            input?.select();
          },
          { injector: this.injector }
        );
      });
    });
    // While saving disables the field a browser may drop the focus to the page; a refusal gives it back.
    effect(() => {
      const request = this.store.renameDialog();
      const busy = this.store.renameBusy();
      untracked(() => {
        const wasBusy = this.busyBefore;
        this.busyBefore = busy;
        if (!wasBusy || busy || !request) return;
        afterNextRender(
          () => {
            const dialog = this.host.nativeElement.querySelector<HTMLElement>('[role="dialog"]');
            const active = document.activeElement as HTMLElement | null;
            if (dialog && active && dialog.contains(active)) return;
            this.host.nativeElement
              .querySelector<HTMLInputElement>('[data-testid="sessions-list-rename-input"] input')
              ?.focus();
          },
          { injector: this.injector }
        );
      });
    });
  }

  /** Takes the typed title and clears the refusal of a previous try. */
  protected handleInput(value: unknown): void {
    this.value.set(value === undefined || value === null ? "" : String(value));
    if (this.store.renameError()) this.store.renameError.set(null);
  }

  /** Sends the typed title while no rename runs. */
  protected handleConfirm(): void {
    if (this.store.renameBusy()) return;
    this.store.confirmRenameDialog(this.value());
  }

  /** Enter saves; Escape is the modal's to close. */
  protected handleKeydown(event: KeyboardEvent): void {
    if (event.key !== "Enter") return;
    event.preventDefault();
    event.stopPropagation();
    this.handleConfirm();
  }
}
