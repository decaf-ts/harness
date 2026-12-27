/**
 * @module harness-workspaces/ui/components/delete-dialog
 * @description Delete-for-good confirmation of one conversation.
 * @summary Closed while `deleteDialog` of the list store is `null`. Open, it names the conversation,
 * says it cannot be undone and that its files and attachments go with it, that forks stay, and that
 * Archive and Export exist, and lists the work that will stop with the same lines as the archive
 * question. Cancel has the first focus; the first confirm sends no `stopActivity`, a `409` keeps the
 * window open with what runs for the next press. The host element is `contents`.
 */
import { ChangeDetectionStrategy, Component, ElementRef, inject } from "@angular/core";
import {
  DcfButtonComponent,
  DcfSpinnerComponent,
  DcfTranslatePipe,
  Dynamic,
} from "@decaf-ts/for-angular";
import { DcfHarnessModalComponent, DcfHarnessModalSectionComponent } from "@harness/ui";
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

  constructor() {
    // While the delete runs no click closes the window as if it had been cancelled.
    inject<ElementRef<HTMLElement>>(ElementRef).nativeElement.addEventListener(
      "click",
      (event) => {
        if (this.store.deleteBusy()) event.stopPropagation();
      },
      { capture: true }
    );
  }
}
