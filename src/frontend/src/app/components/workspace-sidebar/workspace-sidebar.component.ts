/**
 * @module app/components/workspace-sidebar/workspace-sidebar.component
 * @description Left part of the Workspace page.
 * @summary Thin wrapper around `ngx-decaf-harness-workspace-sessions-list` with the project
 * selector above it. The selector lists {@link WorkspacePageService.workspaces} and switches
 * the active workspace; the list receives the active workspace/session and forwards
 * `sessionSelected`, `newSession` and `workspaceSelected` to the page service (`openSession`,
 * `newSession`, `selectWorkspace`). Route `workspaceId` selection and navigation stay owned by
 * the page service; the list component stays generic and never injects the page service.
 * @class WorkspaceSidebarComponent
 * @memberOf module:app/components/workspace-sidebar/workspace-sidebar.component
 */
import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import {
  DcfButtonComponent,
  DcfDropdownComponent,
  DcfDropdownItemComponent,
  DcfIconComponent,
  Dynamic,
} from '@decaf-ts/for-angular';
import { HarnessWorkspaceSessionsList } from '@harness/ui';
import { WorkspacePageService } from '../../services/workspace-page.service';
import type { WorkspaceSummary } from '../../services/workspace-page.service';
import { workspaceSidebarTheme } from './theme';
import type { IWorkspaceSidebarTheme } from './theme';

@Dynamic()
@Component({
  selector: 'app-workspace-sidebar',
  standalone: true,
  imports: [
    CommonModule,
    TranslatePipe,
    DcfButtonComponent,
    DcfDropdownComponent,
    DcfDropdownItemComponent,
    DcfIconComponent,
    HarnessWorkspaceSessionsList,
  ],
  templateUrl: './workspace-sidebar.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WorkspaceSidebarComponent implements OnInit {
  /** Tailwind class slots of the wrapper. */
  protected readonly theme: IWorkspaceSidebarTheme = workspaceSidebarTheme;
  protected readonly page = inject(WorkspacePageService);
  private readonly translate = inject(TranslateService);

  /** Whether the project selector menu is open. */
  protected readonly menuOpen = signal(false);

  /** Title of the selected project, or the translated placeholder. */
  protected readonly activeTitle = computed(() => {
    const workspace = this.page.activeWorkspace();
    if (workspace) return this.workspaceLabel(workspace);
    return this.translate.instant('harness.workspace.sidebar.selectProject');
  });

  ngOnInit(): void {
    void this.page.init();
  }

  /** Opens or closes the project selector menu. */
  protected handleToggleMenu(): void {
    this.menuOpen.update((open) => !open);
  }

  /** Switches the active project through the route. */
  protected handleSelectWorkspace(workspace: WorkspaceSummary): void {
    this.menuOpen.set(false);
    void this.page.selectWorkspace(workspace.workspaceId);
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

  /** Display label of a workspace. */
  protected workspaceLabel(workspace: WorkspaceSummary): string {
    return workspace.title || workspace.path || workspace.workspaceId;
  }
}
