/**
 * @module harness-workspaces/ui/components/pinned
 * @description Fixadas section of the side menu of the Workspace.
 * @summary The pinned conversations of the scoped workspace, folded or not: the section header with
 * its chevron and its count-free title, the "no pinned conversation" text when there are none, and
 * the list of pinned rows, each drawn by `ngx-decaf-harness-workspaces-row`. The same component draws
 * the Orchestrations section through its optional inputs. State and actions belong to {@link DcfHarnessWorkspacesListStore};
 * the host element is `contents`.
 */
import { ChangeDetectionStrategy, Component, inject, input, output } from "@angular/core";
import {
  DcfButtonComponent,
  DcfIconComponent,
  DcfTranslatePipe,
  Dynamic,
} from "@decaf-ts/for-angular";
import { DcfHarnessWorkspacesListStore } from "../../services/session-list.store";
import type { IHarnessSessionGroup, IHarnessSessionRow } from "../list/harness-session-list.model";
import { DcfHarnessWorkspacesRowComponent } from "../row/row.component";
import { harnessWorkspacesPinnedTheme } from "./theme";
import type { IHarnessWorkspacesPinnedTheme } from "./theme";

/**
 * @description Fixadas section of the side menu (`ngx-decaf-harness-workspaces-pinned`).
 * @class DcfHarnessWorkspacesPinnedComponent
 * @category Harness UI
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-workspaces-pinned",
  standalone: true,
  imports: [
    DcfButtonComponent,
    DcfHarnessWorkspacesRowComponent,
    DcfIconComponent,
    DcfTranslatePipe,
  ],
  templateUrl: "./pinned.component.html",
  host: { class: "contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DcfHarnessWorkspacesPinnedComponent {
  /** Theme slots of the Fixadas section. */
  readonly theme: IHarnessWorkspacesPinnedTheme = harnessWorkspacesPinnedTheme;
  /** The scoped workspace group whose pinned conversations are listed. */
  readonly sessionGroup = input.required<IHarnessSessionGroup>();
  /** Rows to draw; absent draws `sessionGroup.pinnedRows`. */
  readonly rows = input<readonly IHarnessSessionRow[] | null>(null);
  /** Translation key of the section title and the list's accessible name. */
  readonly titleKey = input("harness.sessionsList.section.pinned");
  /** Whether the section is folded; absent follows `store.foldedPinned()`. */
  readonly folded = input<boolean | null>(null);
  /** Prefix of the section's test ids. */
  readonly testId = input("sessions-list-pinned");
  /** Draw nothing, not even the heading, when there are no rows. */
  readonly hideEmpty = input(false);
  /** Asked to fold or unfold when `folded` is given; the host owns the state. */
  readonly toggleEvent = output<void>();
  /** State and actions of the list the section belongs to. */
  protected readonly store = inject(DcfHarnessWorkspacesListStore);

  /**
   * @description Fold or unfold the section.
   * @summary Tells the host through `toggleEvent` when the fold is bound, else toggles the store's pinned fold.
   * @return {void}
   * @method
   */
  protected handleToggle(): void {
    if (this.folded() !== null) this.toggleEvent.emit();
    else this.store.handleTogglePinned();
  }
}
