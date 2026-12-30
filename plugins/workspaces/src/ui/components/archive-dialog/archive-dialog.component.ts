/**
 * @module harness-workspaces/ui/components/archive-dialog
 * @description Stop-and-archive confirmation of a running conversation.
 * @summary Closed while `archiveDialog` of the list store is `null`. Open, it shows the reason of the
 * stop (the work the session runs: turn, subagents, jobs, schedules), the list of that work, the
 * pending state while the request runs and the error when it fails; Cancel dismisses it and Confirm
 * sends the stop-and-archive request through the store. Its host element is `contents`.
 */
import { ChangeDetectionStrategy, Component, inject } from "@angular/core";
import {
  DcfButtonComponent,
  DcfSpinnerComponent,
  DcfTranslatePipe,
  Dynamic,
} from "@decaf-ts/for-angular";
import { DcfHarnessModalComponent } from "@decaf-ts/harness-core/ui/common";
import { DcfHarnessModalSectionComponent } from "@decaf-ts/harness-core/ui/common";
import { DcfHarnessWorkspacesListStore } from "../../services/session-list.store";
import { harnessWorkspacesArchiveDialogTheme } from "./theme";
import type { IHarnessWorkspacesArchiveDialogTheme } from "./theme";

/**
 * @description Stop-and-archive confirmation (`ngx-decaf-harness-workspaces-archive-dialog`).
 * @class DcfHarnessWorkspacesArchiveDialogComponent
 * @category Harness UI
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-workspaces-archive-dialog",
  standalone: true,
  imports: [
    DcfButtonComponent,
    DcfHarnessModalComponent,
    DcfHarnessModalSectionComponent,
    DcfSpinnerComponent,
    DcfTranslatePipe,
  ],
  templateUrl: "./archive-dialog.component.html",
  host: { class: "contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DcfHarnessWorkspacesArchiveDialogComponent {
  /** Theme slots of the confirmation. */
  readonly theme: IHarnessWorkspacesArchiveDialogTheme =
    harnessWorkspacesArchiveDialogTheme;
  /** State and actions of the list the confirmation belongs to. */
  protected readonly store = inject(DcfHarnessWorkspacesListStore);
}
