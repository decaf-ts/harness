/**
 * @module app/components/workspace-sidebar/workspace-sidebar.component
 * @description Left part of the Workspace page.
 * @summary Project selector (registered workspaces, current selected from `?workspaceId=`) and,
 * below it, only the sessions of the selected project (search box, `+` new session, active
 * highlight, relative time) fed by the shared {@link WorkspacePageService}. The project selector
 * changes the route `workspaceId`; the part never knows where it is mounted.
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
  DcfEmptyStateComponent,
  DcfIconComponent,
  DcfSearchbarComponent,
  DcfSpinnerComponent,
  Dynamic,
} from '@decaf-ts/for-angular';
import { WorkspacePageService } from '../../services/workspace-page.service';
import type { WorkspaceSummary } from '../../services/workspace-page.service';
import type { HarnessSession } from '../../services/harness-api.client';
import { workspaceSidebarTheme } from './theme';
import type { IWorkspaceSidebarTheme } from './theme';

function sessionTimestamp(session: HarnessSession): number {
  const raw = session.updatedAt ?? session.createdAt;
  if (raw === undefined || raw === null) return Number.NaN;
  return raw instanceof Date ? raw.getTime() : Date.parse(raw);
}

function matches(value: string, query: string): boolean {
  return value.toLocaleLowerCase().includes(query);
}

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
    DcfEmptyStateComponent,
    DcfIconComponent,
    DcfSearchbarComponent,
    DcfSpinnerComponent,
  ],
  templateUrl: './workspace-sidebar.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WorkspaceSidebarComponent implements OnInit {
  /** Tailwind class slots of the component. */
  protected readonly theme: IWorkspaceSidebarTheme = workspaceSidebarTheme;

  protected readonly page = inject(WorkspacePageService);
  private readonly translate = inject(TranslateService);

  /** Current search term. */
  protected readonly query = signal('');
  /** Whether the project selector menu is open. */
  protected readonly menuOpen = signal(false);

  /** Page loading flag. */
  protected readonly loading = this.page.loading;
  /** Page list load error. */
  protected readonly loadError = this.page.loadError;
  /** Active session id. */
  protected readonly activeSessionId = this.page.activeSessionId;
  /** Active workspace id. */
  protected readonly activeWorkspaceId = this.page.activeWorkspaceId;

  /** Title of the selected project, or the translated placeholder. */
  protected readonly activeTitle = computed(() => {
    const workspace = this.page.activeWorkspace();
    if (workspace) return this.workspaceLabel(workspace);
    return this.translate.instant('harness.workspace.sidebar.selectProject');
  });

  /** Sessions of the selected project, filtered by the search term. */
  protected readonly sessions = computed<HarnessSession[]>(() => {
    const workspaceId = this.activeWorkspaceId();
    if (!workspaceId) return [];
    const query = this.query().trim().toLocaleLowerCase();
    return this.sorted(
      this.page
        .sessions()
        .filter((session) => session.workspaceId === workspaceId)
        .filter((session) => !query || matches(session.title ?? '', query))
    );
  });

  /** Whether the selected project has no sessions. */
  protected readonly empty = computed(() => this.sessions().length === 0);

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

  /** Updates the search term. */
  protected handleSearch(value: string | undefined): void {
    this.query.set(value ?? '');
  }

  /** Opens a session into the chat. */
  protected handleSelectSession(session: HarnessSession): void {
    void this.page.openSession(session.sessionId, session.title, session.workspaceId ?? null);
  }

  /** Starts a new session in the active workspace. */
  protected handleNewSession(): void {
    void this.page.newSession();
  }

  /** Retries loading the page lists. */
  protected handleRetry(): void {
    void this.page.refresh();
  }

  /** Display label of a workspace. */
  protected workspaceLabel(workspace: WorkspaceSummary): string {
    return workspace.title || workspace.path || workspace.workspaceId;
  }

  /** Formats a session timestamp as a short relative age. */
  protected relativeTime(raw: string | Date | undefined): string {
    if (raw === undefined || raw === null) return '';
    const time = raw instanceof Date ? raw.getTime() : Date.parse(raw);
    if (!Number.isFinite(time)) return '';
    const delta = Math.max(0, Date.now() - time);
    const minutes = Math.floor(delta / 60000);
    if (minutes < 1) return this.translate.instant('harness.workspace.relative.now');
    if (minutes < 60) return this.translate.instant('harness.workspace.relative.minutes', { count: minutes });
    const hours = Math.floor(minutes / 60);
    if (hours < 24) return this.translate.instant('harness.workspace.relative.hours', { count: hours });
    const days = Math.floor(hours / 24);
    return this.translate.instant('harness.workspace.relative.days', { count: days });
  }

  private sorted(sessions: HarnessSession[]): HarnessSession[] {
    return sessions.slice().sort((left, right) => {
      const a = sessionTimestamp(left);
      const b = sessionTimestamp(right);
      if (Number.isNaN(a) && Number.isNaN(b)) return 0;
      if (Number.isNaN(a)) return 1;
      if (Number.isNaN(b)) return -1;
      return b - a;
    });
  }
}
