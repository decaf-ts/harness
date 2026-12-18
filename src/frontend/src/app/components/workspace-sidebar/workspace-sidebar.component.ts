/**
 * @module app/components/workspace-sidebar/workspace-sidebar.component
 * @description Left part of the Workspace page.
 * @summary Thin wrapper around `ngx-decaf-harness-workspace-sessions-list`. It passes the
 * active workspace/session from {@link WorkspacePageService} and forwards the new component's
 * outputs to the page service (`openSession`, `newSession`, `selectWorkspace`). The route
 * `workspaceId` selection and the navigation on session select stay owned by the page service.
 * @class WorkspaceSidebarComponent
 * @memberOf module:app/components/workspace-sidebar/workspace-sidebar.component
 */
import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, OnInit, inject } from '@angular/core';
import { Dynamic } from '@decaf-ts/for-angular';
import { HarnessWorkspaceSessionsList } from '@harness/ui';
import { WorkspacePageService } from '../../services/workspace-page.service';

@Dynamic()
@Component({
  selector: 'app-workspace-sidebar',
  standalone: true,
  imports: [CommonModule, HarnessWorkspaceSessionsList],
  templateUrl: './workspace-sidebar.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WorkspaceSidebarComponent implements OnInit {
  protected readonly page = inject(WorkspacePageService);

  ngOnInit(): void {
    void this.page.init();
  }

  /** Opens the selected session into the chat and mirrors it in the route. */
  protected handleSessionSelected(event: { sessionId: string; workspaceId?: string }): void {
    void this.page.openSession(event.sessionId, undefined, event.workspaceId ?? this.page.activeWorkspaceId());
  }

  /** Starts a new session in the active workspace. */
  protected handleNewSession(): void {
    void this.page.newSession();
  }

  /** Switches the active workspace through the page service. */
  protected handleWorkspaceSelected(event: { workspaceId?: string }): void {
    if (event.workspaceId) void this.page.selectWorkspace(event.workspaceId);
  }
}
