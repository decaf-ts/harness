/**
 * @module harness-workspaces/ui/components/conversations
 * @description Conversations section of the side menu of the Workspace.
 * @summary In one workspace it draws the Sessões section (header toggle, the empty line or the
 * rows with their 5-row overflow control); in all workspaces it draws the rows of one group with
 * their empty line and overflow control. Each row is drawn by `ngx-decaf-harness-workspaces-row`.
 * State and actions belong to {@link DcfHarnessWorkspacesListStore}; the host element is `contents`.
 */
import { ChangeDetectionStrategy, Component, inject, input } from "@angular/core";
import {
  DcfButtonComponent,
  DcfIconComponent,
  DcfTranslatePipe,
  Dynamic,
} from "@decaf-ts/for-angular";
import { DcfHarnessWorkspacesListStore } from "../../services/session-list.store";
import type { IHarnessSessionGroup } from "../harness-workspace-sessions-list/harness-session-list.model";
import { DcfHarnessWorkspacesRowComponent } from "../row/row.component";
import { harnessWorkspacesConversationsTheme } from "./theme";
import type { IHarnessWorkspacesConversationsTheme } from "./theme";

/**
 * @description Conversations section of the side menu (`ngx-decaf-harness-workspaces-conversations`).
 * @class DcfHarnessWorkspacesConversationsComponent
 * @category Harness UI
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-workspaces-conversations",
  standalone: true,
  imports: [
    DcfButtonComponent,
    DcfHarnessWorkspacesRowComponent,
    DcfIconComponent,
    DcfTranslatePipe,
  ],
  templateUrl: "./conversations.component.html",
  host: { class: "contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DcfHarnessWorkspacesConversationsComponent {
  /** Theme slots of the conversations section. */
  readonly theme: IHarnessWorkspacesConversationsTheme =
    harnessWorkspacesConversationsTheme;
  /** The group whose conversations are listed. */
  readonly group = input.required<IHarnessSessionGroup>();
  /** State and actions of the list the section belongs to. */
  protected readonly store = inject(DcfHarnessWorkspacesListStore);
}
