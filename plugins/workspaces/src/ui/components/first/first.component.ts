/**
 * @module harness-workspaces/ui/components/first/first.component
 * @description Screen shown by a page that needs a workspace while none exists.
 */
import { DOCUMENT } from "@angular/common";
import { ChangeDetectionStrategy, Component, inject, signal } from "@angular/core";
import { DcfButtonComponent, DcfTranslatePipe, Dynamic } from "@decaf-ts/for-angular";
import { DcfHarnessSettingsEmptyComponent } from "@decaf-ts/harness-core/ui";
import type { WorkspaceView } from "@decaf-ts/harness-core/ui/common";
import { DcfHarnessNewWorkspaceDialogComponent } from "../harness-new-workspace-dialog/harness-new-workspace-dialog.component";
import { harnessWorkspacesFirstTheme } from "./theme";

/**
 * @description First workspace (`ngx-decaf-harness-workspaces-first`).
 * @summary Says the first workspace is needed and opens the new-workspace dialog at once; the button opens it
 * again after Cancel. A created workspace loads its orchestration page anew.
 * @class DcfHarnessWorkspacesFirstComponent
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-workspaces-first",
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    DcfButtonComponent,
    DcfHarnessNewWorkspaceDialogComponent,
    DcfHarnessSettingsEmptyComponent,
    DcfTranslatePipe,
  ],
  templateUrl: "./first.component.html",
  styleUrl: "./first.component.scss",
})
export class DcfHarnessWorkspacesFirstComponent {
  /** Theme slots of the screen. */
  readonly theme = harnessWorkspacesFirstTheme;
  private readonly document = inject(DOCUMENT);

  /** Whether the new-workspace dialog is open. */
  readonly open = signal(true);

  /** Loads the orchestration page of the created workspace. */
  protected onCreated(workspace: WorkspaceView): void {
    this.document.defaultView?.location.assign(`/orchestration/${encodeURIComponent(workspace.workspaceId)}`);
  }
}
