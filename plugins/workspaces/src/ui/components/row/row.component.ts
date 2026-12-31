/**
 * @module harness-workspaces/ui/components/row
 * @description One conversation of the side menu of the Workspace.
 * @summary Draws the state, the fork and orchestration marks, the title, the relative time and the menu of one
 * conversation row, and the same conversation as one search result when `searchResult` is set
 * (title and workspace name). An orchestration also gets a link to its page while the board plugin is on. The rows of its menu come
 * from `conversation-menu` through the list store; selecting, the menu and the restore actions
 * call the store. The host element is `contents`, so the row keeps the layout it had inside the
 * list.
 */
import { NgClass, NgStyle, NgTemplateOutlet } from "@angular/common";
import { ChangeDetectionStrategy, Component, inject, input } from "@angular/core";
import {
  DcfButtonComponent,
  DcfIconComponent,
  DcfTranslatePipe,
  Dynamic,
} from "@decaf-ts/for-angular";
import { DcfHarnessMenuComponent } from "@decaf-ts/harness-core/ui/menu";
import { ROOM_DEFAULT_TITLE } from "@decaf-ts/harness/shared";
import { HarnessInnerAriaDirective } from "@decaf-ts/harness-core/ui/common";
import { DcfHarnessWorkspacesListStore } from "../../services/session-list.store";
import type { IHarnessSessionRow } from "../list/harness-session-list.model";
import { harnessWorkspacesRowTheme } from "./theme";
import type { IHarnessWorkspacesRowTheme } from "./theme";

/**
 * @description One conversation row (`ngx-decaf-harness-workspaces-row`).
 * @class DcfHarnessWorkspacesRowComponent
 * @category Harness UI
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-workspaces-row",
  standalone: true,
  imports: [
    DcfButtonComponent,
    DcfHarnessMenuComponent,
    DcfIconComponent,
    DcfTranslatePipe,
    HarnessInnerAriaDirective,
    NgClass,
    NgStyle,
    NgTemplateOutlet,
  ],
  templateUrl: "./row.component.html",
  host: { class: "contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DcfHarnessWorkspacesRowComponent {
  /** Theme slots of one conversation row. */
  readonly theme: IHarnessWorkspacesRowTheme = harnessWorkspacesRowTheme;
  /** Default title of a room, drawn with its own translated text. */
  protected readonly defaultRoomTitle = ROOM_DEFAULT_TITLE;
  /** The conversation row drawn. */
  readonly sessionRow = input.required<IHarnessSessionRow>();
  /** Draw the row as one search result. */
  readonly searchResult = input(false);
  /** State and actions of the list the row belongs to. */
  protected readonly store = inject(DcfHarnessWorkspacesListStore);
}
