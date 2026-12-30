/**
 * @module harness-workspaces/ui/components/harness-workspaces-list/harness-workspaces-list.component
 * @description Harness workspaces list (`ngx-decaf-harness-workspaces-list`).
 * @summary Lists the registered workspaces through the shared search/select controls and a
 * Cards/Table tab pair. The Cards tab is an infinite library list (pages of 12) rendering
 * {@link HarnessWorkspaceCardComponent}; the Table tab renders the same rows through
 * `ngx-decaf-table`. The toolbar "New workspace" button opens
 * {@link DcfHarnessNewWorkspaceDialogComponent} in place and the list reloads when it creates a
 * workspace. Loading, empty and error states use library components; delete goes through
 * the library confirm modal and `DELETE /workspaces/:id`; starting a session emits
 * `sessionStart` and navigates to `/workspace?workspaceId=`.
 */
import { CommonModule } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  EnvironmentInjector,
  computed,
  effect,
  inject,
  input,
  model,
  output,
  signal,
  untracked,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Router } from '@angular/router';
import { TranslateService } from '@ngx-translate/core';
import {
  AngularEngineKeys,
  DcfButtonComponent,
  DcfCardComponent,
  DcfCardTitleComponent,
  DcfContainerComponent,
  DcfEmptyStateComponent,
  DcfListComponent,
  DcfSearchbarComponent,
  DcfSelectComponent,
  DcfSpinnerComponent,
  DcfTabComponent,
  DcfTableComponent,
  DcfTranslatePipe,
  Dynamic,
  NgxMediaService,
  generateRandomValue,
  presentModalConfirm,
} from '@decaf-ts/for-angular';
import type { IDecafComponent } from '@decaf-ts/for-angular';
import { HarnessUiApi } from '@decaf-ts/harness-core/ui/common';
import { harnessErrorMessage } from '@decaf-ts/harness-core/ui/common';
import type { WorkspaceView } from '@decaf-ts/harness-core/ui/common';
import { DcfHarnessNewWorkspaceDialogComponent } from '../harness-new-workspace-dialog/harness-new-workspace-dialog.component';
import { clearWorkspaceDrafts } from '../../helpers/workspace-draft-state';
import type { WorkspaceDraftStorage } from '../../helpers/workspace-draft-state';
import { HARNESS_WORKSPACE_NOTICES } from '@decaf-ts/harness-core/ui/common';
import { HarnessWorkspaceCardComponent, readWorkspaceFavorites } from './harness-workspaces-card.component';
import type {
  IHarnessWorkspacesListTheme,
  WorkspaceListFilter,
  WorkspaceListSort,
} from './theme';
import { harnessWorkspacesListTheme } from './theme';

interface IWorkspaceTableRow {
  workspaceId: string;
  workspaceTitle: string;
  workspacePath: string;
  workspaceUpdated: string;
  workspaceStart: string;
  workspaceRemove: string;
}

const PAGE_SIZE = 12;

/** Browser draft storage, or `null` when storage is unavailable. */
function workspaceDraftStorage(): WorkspaceDraftStorage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

/**
 * @description Harness workspaces list (`ngx-decaf-harness-workspaces-list`).
 * @class HarnessWorkspacesList
 * @category Harness UI
 */
@Dynamic()
@Component({
  selector: 'ngx-decaf-harness-workspaces-list',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    CommonModule,
    DcfTranslatePipe,
    DcfSearchbarComponent,
    DcfSelectComponent,
    DcfTabComponent,
    DcfListComponent,
    DcfTableComponent,
    DcfEmptyStateComponent,
    DcfSpinnerComponent,
    DcfContainerComponent,
    DcfCardComponent,
    DcfCardTitleComponent,
    DcfButtonComponent,
    DcfHarnessNewWorkspaceDialogComponent,
  ],
  templateUrl: './harness-workspaces-list.component.html',
  styleUrl: './harness-workspaces-list.component.scss',
})
export class HarnessWorkspacesList implements IDecafComponent {
  /** Theme slots of the workspaces list. */
  readonly theme: IHarnessWorkspacesListTheme = harnessWorkspacesListTheme;
  /** Keeps the card item component evaluated so its dynamic tag stays registered. */
  static readonly ngxProviders = [HarnessWorkspaceCardComponent];

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly mediaService = inject(NgxMediaService);
  private readonly api = inject(HarnessUiApi);
  private readonly destroyRef = inject(DestroyRef);
  private readonly router = inject(Router, { optional: true });
  private readonly translate = inject(TranslateService);
  private readonly injector = inject(EnvironmentInjector);
  private readonly notices = inject(HARNESS_WORKSPACE_NOTICES, { optional: true });

  /** Caller-provided classes joined to the root slot. */
  readonly className = input('');
  /** Unique component instance id. */
  readonly uid = input(`dcf-harness-workspaces-list-${generateRandomValue()}`);
  /** Application locale. */
  readonly locale = model('');
  /** Whether the component is refreshing. */
  readonly refreshing = model(false);
  /** Whether the component follows the media service's dark palette. */
  readonly enableDarkMode = input(true);

  /** Emitted when a workspace row starts a session. */
  readonly sessionStart = output<{ workspaceId: string }>();
  /** Emitted after a workspace is deleted. */
  readonly workspaceDeleted = output<string>();

  /** Registered workspaces from `GET /workspaces`. */
  readonly workspaces = signal<WorkspaceView[]>([]);
  /** Whether the workspace list is loading. */
  readonly loading = signal(false);
  /** Workspace list load failure, if any. */
  readonly error = signal<string | null>(null);
  /** Last delete or action failure, if any. */
  readonly actionError = signal<string | null>(null);
  /** Whether a confirm modal or delete request is in flight. */
  readonly deleting = signal(false);
  /** Current search term. */
  readonly search = signal('');
  /** Current filter mode. */
  readonly filter = signal<WorkspaceListFilter>('all');
  /** Current sort mode. */
  readonly sort = signal<WorkspaceListSort>('updatedDesc');
  /** Whether the new-workspace dialog is open (two-way bound to the dialog). */
  readonly createOpen = signal(false);
  /** Selected tab index: `0` cards, `1` table. */
  readonly activeTab = model(0);

  /** Page size used by the cards infinite list. */
  readonly pageSize = PAGE_SIZE;

  /** Pinned workspace ids read from `localStorage` and updated by card pin events. */
  readonly pinnedIds = signal<Set<string>>(readWorkspaceFavorites());

  /** Tabs shown above the content. */
  readonly tabItems = [
    { title: 'harness.workspaces.list.tab.cards' },
    { title: 'harness.workspaces.list.tab.table' },
  ];

  /** Filter options shown in the filter select. */
  readonly filterOptions = computed<{ value: WorkspaceListFilter; text: string }[]>(() => [
    { value: 'all', text: 'harness.workspaces.list.filter.all' },
    { value: 'withSessions', text: 'harness.workspaces.list.filter.withSessions' },
    { value: 'withoutSessions', text: 'harness.workspaces.list.filter.withoutSessions' },
  ]);

  /** Sort options shown in the sort select. */
  readonly sortOptions = computed<{ value: WorkspaceListSort; text: string }[]>(() => [
    { value: 'updatedDesc', text: 'harness.workspaces.list.sort.updatedDesc' },
    { value: 'updatedAsc', text: 'harness.workspaces.list.sort.updatedAsc' },
    { value: 'titleAsc', text: 'harness.workspaces.list.sort.titleAsc' },
  ]);

  /** Item configuration for the card item renderer. */
  readonly cardItem = { tag: 'ngx-decaf-harness-workspace-card' };

  /** Filtered and sorted workspaces. */
  readonly filteredSorted = computed<WorkspaceView[]>(() => {
    const term = this.search().trim().toLowerCase();
    const filter = this.filter();
    const sort = this.sort();
    const list = this.workspaces().filter((workspace) => {
      if (term && !`${workspace.title} ${workspace.path}`.toLowerCase().includes(term)) {
        return false;
      }
      const sessions = (workspace.sessionIds?.length ?? 0) + (workspace.activity?.activeSessions?.length ?? 0);
      if (filter === 'withSessions' && sessions === 0) return false;
      if (filter === 'withoutSessions' && sessions > 0) return false;
      return true;
    });
    return [...list].sort((left, right) => {
      if (sort === 'titleAsc') return left.title.localeCompare(right.title);
      const leftTime = Date.parse(left.updatedAt || '');
      const rightTime = Date.parse(right.updatedAt || '');
      const delta = (Number.isNaN(leftTime) ? 0 : leftTime) - (Number.isNaN(rightTime) ? 0 : rightTime);
      const ordered = sort === 'updatedDesc' ? -delta : delta;
      return ordered !== 0 ? ordered : left.title.localeCompare(right.title);
    });
  });

  /** Filtered workspaces marked as pinned. */
  readonly pinned = computed<WorkspaceView[]>(() => {
    const ids = this.pinnedIds();
    return this.filteredSorted().filter((workspace) => ids.has(workspace.workspaceId));
  });

  /** Filtered workspaces that are not pinned. */
  readonly unpinned = computed<WorkspaceView[]>(() => {
    const ids = this.pinnedIds();
    return this.filteredSorted().filter((workspace) => !ids.has(workspace.workspaceId));
  });

  /** Single-item list wrapper that recreates the pinned list when records change. */
  readonly pinnedRecords = computed<WorkspaceView[][]>(() => [this.pinned()]);

  /** Single-item list wrapper that recreates the infinite list when records change. */
  readonly listRecords = computed<WorkspaceView[][]>(() => [this.unpinned()]);

  /** Rows fed to the library table. */
  readonly tableRows = computed<IWorkspaceTableRow[]>(() => {
    const start = this.translate.instant('harness.workspaces.list.startSession');
    const remove = this.translate.instant('harness.workspaces.list.delete');
    return this.filteredSorted().map((workspace) => ({
      workspaceId: workspace.workspaceId,
      workspaceTitle: workspace.title,
      workspacePath: workspace.path,
      workspaceUpdated: this.formatUpdated(workspace.updatedAt),
      workspaceStart: start,
      workspaceRemove: remove,
    }));
  });

  /** Single-item list wrapper that recreates the table when rows change. */
  readonly tableRecordsList = computed<IWorkspaceTableRow[][]>(() => [this.tableRows()]);

  /** Column mapper of the library table. */
  readonly tableMapper = {
    workspaceTitle: { sequence: 0 },
    workspacePath: { sequence: 1 },
    workspaceUpdated: { sequence: 2 },
    workspaceStart: { sequence: 3 },
    workspaceRemove: { sequence: 4 },
  };

  /** Cell click handlers attached to the table action columns. */
  readonly tableChildren: Record<string, unknown>[] = [
    {
      props: {
        name: 'workspaceStart',
        events: {
          handleClick:
            () =>
            (...args: unknown[]): void => {
              const record = args[4] as { workspaceId?: string } | undefined;
              this.handleStartSession(record?.workspaceId ?? `${args[3] ?? ''}`);
            },
        },
      },
    },
    {
      props: {
        name: 'workspaceRemove',
        events: {
          handleClick:
            () =>
            (...args: unknown[]): void => {
              const record = args[4] as { workspaceId?: string } | undefined;
              void this.requestDelete(record?.workspaceId ?? `${args[3] ?? ''}`);
            },
        },
      },
    },
  ];

  /** Root theme classes joined with caller classes. */
  readonly elementClass = computed(() => `${this.theme.root} ${this.className()}`.trim());

  constructor() {
    effect(() => {
      const enabled = this.enableDarkMode();
      const isDark = enabled && this.mediaService.isDarkModeSignal();
      untracked(() => this.mediaService.toggleClass(this.host, AngularEngineKeys.DARK_PALETTE_CLASS, isDark));
    });
    const stopNotices = this.notices?.onNotice((notice) => {
      if (notice.type !== 'workspace-removed') return;
      clearWorkspaceDrafts(workspaceDraftStorage(), notice.workspaceId);
      this.workspaces.update((list) =>
        list.filter((entry) => entry.workspaceId !== notice.workspaceId)
      );
    });
    this.destroyRef.onDestroy(() => stopNotices?.());
    this.loadWorkspaces();
  }

  /**
   * @description Load the registered workspaces from `GET /workspaces`.
   * @returns {void}
   */
  loadWorkspaces(): void {
    this.loading.set(true);
    this.error.set(null);
    this.api
      .workspaces()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (workspaces) => {
          this.workspaces.set(Array.isArray(workspaces) ? workspaces : []);
          this.loading.set(false);
        },
        error: (error: unknown) => {
          this.error.set(harnessErrorMessage(error));
          this.loading.set(false);
        },
      });
  }

  /**
   * @description Open the new-workspace dialog from the toolbar button.
   * @returns {void}
   */
  handleCreateOpen(): void {
    this.createOpen.set(true);
  }

  /**
   * @description Reload the list after the dialog created a workspace.
   * @returns {void}
   */
  handleWorkspaceCreated(): void {
    this.loadWorkspaces();
  }

  /**
   * @description Track the selected tab index.
   * @param {number} index - selected tab index.
   * @returns {void}
   */
  handleTabChange(index: number): void {
    this.activeTab.set(index);
  }

  /**
   * @description Apply the search term emitted by the library searchbar.
   * @param {string | undefined} value - debounced search term.
   * @returns {void}
   */
  handleSearch(value: string | undefined): void {
    this.search.set(value ?? '');
  }

  /**
   * @description Apply a filter selected in the filter select.
   * @param {unknown} event - changeEvent carrying the selected option value.
   * @returns {void}
   */
  handleFilterChange(event: unknown): void {
    const value = (event as { value?: unknown } | null)?.value;
    if (value === 'all' || value === 'withSessions' || value === 'withoutSessions') {
      this.filter.set(value);
    }
  }

  /**
   * @description Apply a sort selected in the sort select.
   * @param {unknown} event - changeEvent carrying the selected option value.
   * @returns {void}
   */
  handleSortChange(event: unknown): void {
    const value = (event as { value?: unknown } | null)?.value;
    if (value === 'updatedDesc' || value === 'updatedAsc' || value === 'titleAsc') {
      this.sort.set(value);
    }
  }

  /**
   * @description Route a bubbled event from a rendered workspace card.
   * @param {unknown} event - event emitted by the list's `listenEvent` output.
   * @returns {void}
   */
  handleCardEvent(event: unknown): void {
    const payload = event as { name?: string; workspaceId?: string; pinned?: boolean } | null;
    const workspaceId = payload?.workspaceId;
    if (!workspaceId) return;
    if (payload?.name === 'startEvent') this.handleStartSession(workspaceId);
    else if (payload?.name === 'deleteEvent') void this.requestDelete(workspaceId);
    else if (payload?.name === 'pinEvent') this.handlePinChange(workspaceId, payload.pinned === true);
  }

  /**
   * @description Update the pinned workspace id set after a card toggles its pin.
   * @param {string} workspaceId - workspace whose pin changed.
   * @param {boolean} pinned - new pinned state.
   * @returns {void}
   */
  handlePinChange(workspaceId: string, pinned: boolean): void {
    this.pinnedIds.update((ids) => {
      const next = new Set(ids);
      if (pinned) next.add(workspaceId);
      else next.delete(workspaceId);
      return next;
    });
  }

  /**
   * @description Start a session for a workspace and navigate to the workspace route.
   * @param {string} workspaceId - workspace whose session starts.
   * @returns {void}
   */
  handleStartSession(workspaceId: string): void {
    if (!workspaceId) return;
    this.sessionStart.emit({ workspaceId });
    if (this.router) {
      void this.router.navigate(['/workspace'], { queryParams: { workspaceId } });
    }
  }

  /**
   * @description Confirm and delete one workspace.
   * @param {string} workspaceId - workspace to delete.
   * @returns {Promise<void>} resolves after the dialog closes.
   */
  private async requestDelete(workspaceId: string): Promise<void> {
    const workspace = this.workspaces().find((entry) => entry.workspaceId === workspaceId);
    if (!workspace || this.deleting()) return;
    this.actionError.set(null);
    this.deleting.set(true);
    try {
      const modal = await presentModalConfirm(
        {
          title: this.translate.instant('harness.workspaces.list.deleteTitle'),
          message: this.translate.instant('harness.workspaces.list.deleteConfirmMessage', {
            title: workspace.title,
          }),
          translatable: false,
          data: { uid: workspace.workspaceId, item: workspace.title, pk: 'workspaceId' },
          role: 'delete',
          buttonColor: 'error',
        } as unknown as Parameters<typeof presentModalConfirm>[0],
        undefined,
        this.injector
      );
      await modal.present();
      const { role } = await modal.onDidDismiss();
      if (role === 'confirm') this.deleteWorkspace(workspace);
    } catch (error: unknown) {
      this.actionError.set(harnessErrorMessage(error));
    } finally {
      this.deleting.set(false);
    }
  }

  private deleteWorkspace(workspace: WorkspaceView): void {
    this.api
      .deleteWorkspace(workspace.workspaceId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          clearWorkspaceDrafts(workspaceDraftStorage(), workspace.workspaceId);
          this.workspaces.update((list) => list.filter((entry) => entry.workspaceId !== workspace.workspaceId));
          this.workspaceDeleted.emit(workspace.workspaceId);
        },
        error: (error: unknown) => this.actionError.set(harnessErrorMessage(error)),
      });
  }

  /**
   * @description Format a workspace timestamp as `YYYY-MM-DD HH:mm`.
   * @param {string} value - ISO timestamp or already formatted text.
   * @returns {string} the formatted timestamp.
   */
  private formatUpdated(value: string): string {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return value;
    const pad = (part: number): string => `${part}`.padStart(2, '0');
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
  }
}
