/**
 * @module harness-workspaces/ui/components/delete-dialog
 * @description Delete-for-good confirmation of one conversation.
 * @summary Closed while `deleteDialog` of the list store is `null`. Open, it names the conversation,
 * says it cannot be undone and that its files and attachments go with it, that forks stay, and that
 * Archive and Export exist, and lists the work that will stop with the same lines as the archive
 * question. Cancel has the first focus; the first confirm sends no `stopActivity`, a `409` keeps the
 * window open with what runs for the next press. The host element is `contents`.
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
  private readonly injector = inject(Injector);
  /** Button that had the focus when the question opened, and the row after its row. */
  private returnTarget: HTMLElement | null = null;
  private nextRowTestId: string | null = null;

  constructor() {
    // While the delete runs no click closes the window as if it had been cancelled.
    inject<ElementRef<HTMLElement>>(ElementRef).nativeElement.addEventListener(
      "click",
      (event) => {
        if (this.store.deleteBusy()) event.stopPropagation();
      },
      { capture: true }
    );
    // The modal returns the focus to the row button; when the row is gone (deleted), the focus
    // goes to the row after it, else to the section.
    effect(() => {
      const request = this.store.deleteDialog();
      if (request) {
        untracked(() => this.rememberFocusTarget());
        return;
      }
      const target = this.returnTarget;
      if (!target) return;
      this.returnTarget = null;
      untracked(() =>
        afterNextRender(
          () => {
            if (target.isConnected) return;
            const next = this.nextRowTestId
              ? document.querySelector<HTMLElement>(`[data-testid="${this.nextRowTestId}"] button`)
              : null;
            const section =
              document.querySelector<HTMLElement>('[data-testid="sessions-list-sessions-toggle"] button') ??
              document.querySelector<HTMLElement>('[data-testid="sessions-list-pinned-toggle"] button');
            (next ?? section)?.focus();
          },
          { injector: this.injector }
        )
      );
    });
  }

  /** Remembers the focused row button and the row that follows its row. */
  private rememberFocusTarget(): void {
    const active = document.activeElement as HTMLElement | null;
    this.returnTarget = active;
    this.nextRowTestId = null;
    const row = active?.closest<HTMLElement>("ngx-decaf-harness-workspaces-row");
    const next = row?.nextElementSibling as HTMLElement | null;
    const nextTestId = next?.querySelector<HTMLElement>('[data-testid^="sessions-list-session-"]')?.getAttribute("data-testid");
    if (nextTestId) this.nextRowTestId = nextTestId;
  }
}
