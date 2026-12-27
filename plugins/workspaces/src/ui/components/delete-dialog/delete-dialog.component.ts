/**
 * @module harness-workspaces/ui/components/delete-dialog
 * @description Delete-for-good confirmation of one conversation.
 * @summary Closed while `deleteDialog` of the list store is `null`. Open, it names the conversation,
 * says it cannot be undone, that its files and attachments go with it, that what was
 * typed in it while open moves to a new conversation, that forks stay, and that Archive and
 * Export exist, and lists the work that will stop with the same lines as the archive question. Cancel has the first focus; the first confirm sends no
 * `stopActivity`, a `409` keeps the window open with what runs, moves the focus to Cancel and makes
 * the next press a new act (the second click of a double click never counts). A browser that drops
 * the focus while the controls are disabled gets it back inside the window after a refusal. The host
 * element is `contents`.
 */
import { ChangeDetectionStrategy, Component, ElementRef, Injector, afterNextRender, effect, inject, untracked } from "@angular/core";
import {
  DcfButtonComponent,
  DcfSpinnerComponent,
  DcfTranslatePipe,
  Dynamic,
} from "@decaf-ts/for-angular";
import { DcfHarnessModalComponent, DcfHarnessModalSectionComponent } from "@decaf-ts/harness-core/ui/common";
import { DcfHarnessWorkspacesListStore } from "../../services/session-list.store";
import type { IHarnessSessionDeleteRequest } from "../../services/session-list.store";
import { harnessWorkspacesDeleteDialogTheme } from "./theme";
import type { IHarnessWorkspacesDeleteDialogTheme } from "./theme";

/**
 * @description Delete-for-good confirmation (`ngx-decaf-harness-workspaces-delete-dialog`).
 * @class DcfHarnessWorkspacesDeleteDialogComponent
 * @category Harness UI
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-workspaces-delete-dialog",
  standalone: true,
  imports: [
    DcfButtonComponent,
    DcfHarnessModalComponent,
    DcfHarnessModalSectionComponent,
    DcfSpinnerComponent,
    DcfTranslatePipe,
  ],
  templateUrl: "./delete-dialog.component.html",
  host: { class: "contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DcfHarnessWorkspacesDeleteDialogComponent {
  /** Theme slots of the question. */
  readonly theme: IHarnessWorkspacesDeleteDialogTheme = harnessWorkspacesDeleteDialogTheme;
  /** State and actions of the list the question belongs to. */
  protected readonly store = inject(DcfHarnessWorkspacesListStore);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);
  /** Question the last effect saw, to tell an opening from a 409 that keeps it open. */
  private lastRequest: IHarnessSessionDeleteRequest | null = null;
  /** Whether the last effect saw a request in flight. */
  private busyBefore = false;
  /** Control focused when the controls were disabled, to give the focus back after a refusal. */
  private busyFocus: HTMLElement | null = null;

  constructor() {
    // While the delete runs no click closes the window as if it had been cancelled.
    this.host.nativeElement.addEventListener(
      "click",
      (event) => {
        if (this.store.deleteBusy()) event.stopPropagation();
      },
      { capture: true }
    );
    effect(() => {
      const request = this.store.deleteDialog();
      const busy = this.store.deleteBusy();
      untracked(() => this.syncFocus(request, busy));
    });
  }

  /** Sends the confirmation; a second click of a double click is ignored after the 409 closes the act. */
  protected handleConfirm(event: unknown): void {
    const detail = (event as { detail?: unknown } | null)?.detail;
    if (typeof detail === "number" && detail > 1) return;
    this.store.confirmDeleteDialog();
  }

  /** Moves the focus for the three changes the question makes: open, 409 and busy end. */
  private syncFocus(request: IHarnessSessionDeleteRequest | null, busy: boolean): void {
    const previous = this.lastRequest;
    const wasBusy = this.busyBefore;
    this.lastRequest = request;
    this.busyBefore = busy;
    if (!request) {
      this.busyFocus = null;
      return;
    }
    // On opening the modal puts the focus on Cancel through `data-modal-autofocus`.
    if (!previous) return;
    if (request !== previous) {
      this.busyFocus = null;
      this.focusAfterRender(() => this.focusTestId("sessions-list-delete-cancel"));
      return;
    }
    if (busy && !wasBusy) {
      const active = document.activeElement as HTMLElement | null;
      this.busyFocus =
        active && active !== document.body && this.host.nativeElement.contains(active)
          ? active
          : null;
      return;
    }
    if (wasBusy && !busy) {
      const target = this.busyFocus;
      this.busyFocus = null;
      this.focusAfterRender(() => {
        const dialog = this.host.nativeElement.querySelector<HTMLElement>('[role="dialog"]');
        const active = document.activeElement as HTMLElement | null;
        if (dialog && active && dialog.contains(active)) return;
        if (target?.isConnected && !(target as HTMLButtonElement).disabled) target.focus();
        else this.focusTestId("sessions-list-delete-cancel");
      });
    }
  }

  /** Focuses the inner control of one of the question's buttons after the next render. */
  private focusAfterRender(apply: () => void): void {
    afterNextRender(apply, { injector: this.injector });
  }

  /** Focuses the inner control of one of the question's buttons now. */
  private focusTestId(testId: string): void {
    const host = Array.from(this.host.nativeElement.querySelectorAll<HTMLElement>("[data-testid]")).find(
      (element) => element.getAttribute("data-testid") === testId
    );
    (host?.matches("button") ? host : host?.querySelector<HTMLElement>("button"))?.focus();
  }
}
