/**
 * @module harness-workspaces/ui/components/workspace-sidebar-host/workspace-sidebar-host.component
 * @description Host of the Workspace page left slot.
 * @summary Mounted as the `left` left part in the middle of the menu, entry of `WorkspacePageModel`. Renders
 * `ngx-decaf-harness-workspace-sidebar` and, while mounted, registers the three sessions-list
 * actions (search, refresh, new session) in the actions row through `registerMenuAction`; the
 * handlers call the sidebar's public `toggleSearch()`, `refresh()` and `newSession()` methods.
 * On destroy it runs its disposers so the row returns to the seeded Home action only. The
 * shell does not mount the page left part in the collapsed rail, so the rail shows Home only.
 * @class WorkspaceSidebarHostComponent
 * @memberOf module:harness-workspaces/ui/components/workspace-sidebar-host/workspace-sidebar-host.component
 */
import { CommonModule } from "@angular/common";
import {
  ChangeDetectionStrategy,
  Component,
  OnDestroy,
  OnInit,
  viewChild,
} from "@angular/core";
import { Dynamic } from "@decaf-ts/for-angular";
import { HarnessWorkspaceSidebarComponent } from "../harness-workspace-sidebar/harness-workspace-sidebar.component";
import { registerMenuAction } from "../actions/actions.registry";
import { workspaceSidebarHostTheme } from "./theme";
import type { IWorkspaceSidebarHostTheme } from "./theme";

@Dynamic()
@Component({
  selector: "ngx-decaf-harness-workspaces-sidebar-host",
  standalone: true,
  imports: [CommonModule, HarnessWorkspaceSidebarComponent],
  templateUrl: "./workspace-sidebar-host.component.html",
  host: { class: "contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WorkspaceSidebarHostComponent implements OnInit, OnDestroy {
  /** Tailwind class slots of the host wrapper. */
  readonly theme: IWorkspaceSidebarHostTheme = workspaceSidebarHostTheme;
  private readonly sidebar = viewChild(HarnessWorkspaceSidebarComponent);
  private disposers: (() => void)[] = [];

  /**
   * @description Registers the workspace header actions on the logo line.
   * @returns {void}
   */
  ngOnInit(): void {
    this.disposers.push(
      registerMenuAction({
        id: "search",
        labelKey: "harness.sessionsList.search.sessions.aria",
        icon: "ti-search",
        order: 1,
        handler: () => this.sidebar()?.toggleSearch(),
      }),
      registerMenuAction({
        id: "refresh",
        labelKey: "harness.sessionsList.actions.refresh.aria",
        icon: "ti-refresh",
        order: 2,
        handler: () => this.sidebar()?.refresh(),
      }),
      registerMenuAction({
        id: "new-session",
        labelKey: "harness.workspace.sidebar.newSession",
        icon: "ti-message-circle-plus",
        order: 3,
        handler: () => this.sidebar()?.newSession(),
      })
    );
  }

  /**
   * @description Disposes the workspace header actions registered on init.
   * @returns {void}
   */
  ngOnDestroy(): void {
    for (const dispose of this.disposers.splice(0).reverse()) dispose();
  }
}
