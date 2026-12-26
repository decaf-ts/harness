/**
 * @module harness-workspaces/ui/components/harness-workspace-sidebar/harness-workspace-sidebar.component
 * @description Left part of the Workspace page.
 * @summary Thin wrapper around `ngx-decaf-harness-workspace-sessions-list`. The list receives the
 * active workspace/session plus the workspace choices that drive its scoped header selector, and
 * forwards `sessionSelected`, `newSession` and `workspaceSelected` to the page service
 * (`openSession`, `newSession`, `selectWorkspace`). Route `workspaceId` selection and navigation
 * stay owned by the page service; the list component stays generic and never injects the page
 * service.
 * @class HarnessWorkspaceSidebarComponent
 * @memberOf module:harness-workspaces/ui/components/harness-workspace-sidebar/harness-workspace-sidebar.component
 */
import {
  ChangeDetectionStrategy,
  Component,
  OnInit,
  computed,
  effect,
  inject,
  untracked,
  viewChild,
} from "@angular/core";
import { Dynamic } from "@decaf-ts/for-angular";
import { HarnessWorkspaceSessionsList } from "../harness-workspace-sessions-list/harness-workspace-sessions-list.component";
import { WorkspaceService } from "@harness/ui";
import type { WorkspaceSummary } from "@harness/ui";
import { harnessWorkspaceSidebarTheme } from "./theme";
import type { IHarnessWorkspaceSidebarTheme } from "./theme";

@Dynamic()
@Component({
  selector: "ngx-decaf-harness-workspace-sidebar",
  standalone: true,
  imports: [HarnessWorkspaceSessionsList],
  templateUrl: "./harness-workspace-sidebar.component.html",
  host: { class: "contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HarnessWorkspaceSidebarComponent implements OnInit {
  /** Tailwind class slots of the wrapper. */
  readonly theme: IHarnessWorkspaceSidebarTheme = harnessWorkspaceSidebarTheme;
  protected readonly page = inject(WorkspaceService);
  private readonly sessions = viewChild(HarnessWorkspaceSessionsList);

  /** Workspace choices offered by the sessions list header selector. */
  protected readonly workspaceOptions = computed(() =>
    this.page.workspaces().map((workspace) => ({
      workspaceId: workspace.workspaceId,
      label: this.workspaceLabel(workspace),
      path: workspace.path,
    }))
  );

  constructor() {
    effect(() => {
      this.page.sessions();
      untracked(() => {
        this.sessions()?.refresh();
      });
    });
  }

  ngOnInit(): void {
    void this.page.init();
  }

  /**
   * @description Toggle the sessions list search box; collapsing clears the query.
   * @return {void}
   * @method
   */
  toggleSearch(): void {
    this.sessions()?.handleToggleSearch();
  }

  /**
   * @description Reload workspaces and sessions through the sessions list.
   * @return {void}
   * @method
   */
  refresh(): void {
    this.sessions()?.refresh();
  }

  /**
   * @description Start a new session in the active workspace.
   * @return {void}
   * @method
   */
  newSession(): void {
    void this.page.newSession();
  }

  /** Opens the selected session into the chat and mirrors it in the route. */
  protected handleSessionSelected(event: {
    sessionId: string;
    workspaceId?: string;
  }): void {
    void this.page.openSession(
      event.sessionId,
      undefined,
      event.workspaceId ?? this.page.activeWorkspaceId()
    );
  }

  /** Starts a new session in the active workspace. */
  protected handleNewSession(): void {
    void this.page.newSession();
  }

  /** Switches the active workspace through the page service. */
  protected handleWorkspaceSelected(event: { workspaceId?: string }): void {
    if (event.workspaceId) void this.page.selectWorkspace(event.workspaceId);
  }

  /** Drops the page state of a conversation that was just archived. */
  protected handleSessionArchived(event: { sessionId: string }): void {
    this.page.forgetArchivedSession(event.sessionId);
  }

  /** Display label of a workspace. */
  protected workspaceLabel(workspace: WorkspaceSummary): string {
    return workspace.title || workspace.path || workspace.workspaceId;
  }
}
