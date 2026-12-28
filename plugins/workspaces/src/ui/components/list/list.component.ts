/**
 * @module harness-workspaces/ui/components/list
 * @description Harness workspace sessions list (`ngx-decaf-harness-workspaces-sessions-list`).
 * @summary Reusable sessions list with two modes: scoped when `workspaceId` is set (one
 * workspace header, Fixadas/Sessões sections, local title filter) and all-workspaces when it is
 * null (one foldable group per workspace in host order plus an ungrouped bucket). In scoped mode a header button
 * changes the Sessions section for the view a plugin registered (`workspace.sidebar.view`, the file tree) and back;
 * in tree mode the scoped branch draws only that view, and its close goes back to Sessions focusing the toggle.
 * The state and
 * the actions live in {@link DcfHarnessWorkspacesListStore}, one instance for each list (given in
 * `providers`); the component keeps its inputs, its outputs and what needs the host element: the
 * search and selector focus, the palette class and the click blocked while the stop-and-archive
 * confirmation is busy. Every visual class comes from {@link harnessWorkspacesListTheme}.
 */
import { CommonModule } from "@angular/common";
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  effect,
  inject,
  input,
  model,
  output,
  signal,
  untracked,
} from "@angular/core";
import {
  AngularEngineKeys,
  DcfButtonComponent,
  DcfEmptyStateComponent,
  DcfIconComponent,
  DcfInputFieldComponent,
  DcfLabelComponent,
  DcfSpinnerComponent,
  DcfTranslatePipe,
  Dynamic,
  NgxMediaService,
  generateRandomValue,
} from "@decaf-ts/for-angular";
import type { IDecafComponent } from "@decaf-ts/for-angular";
import { componentFailed, componentOf, isPluginActive } from "@decaf-ts/harness-core/ui/common";
import {
  DcfHarnessWorkspacesListStore,
} from "../../services/session-list.store";
import { DcfHarnessWorkspacesArchiveDialogComponent } from "../archive-dialog/archive-dialog.component";
import { DcfHarnessWorkspacesConversationsComponent } from "../conversations/conversations.component";
import { DcfHarnessWorkspacesDeleteDialogComponent } from "../delete-dialog/delete-dialog.component";
import { DcfHarnessWorkspacesFilterComponent } from "../filter/filter.component";
import { DcfHarnessWorkspacesFolderComponent } from "../folder/folder.component";
import { DcfHarnessWorkspacesPinnedComponent } from "../pinned/pinned.component";
import { DcfHarnessWorkspacesRenameDialogComponent } from "../rename-dialog/rename-dialog.component";
import { DcfHarnessWorkspacesRowComponent } from "../row/row.component";
import { DcfHarnessWorkspacesViewComponent } from "../view/view.component";
import { workspaceSidebarViewEntry } from "./view.registry";
import type { IHarnessRowFocusRequest, IHarnessWorkspaceOption } from "../../services/session-list.store";
import type { IHarnessSessionRow } from "./harness-session-list.model";
import { harnessWorkspacesListTheme } from "./theme";
import type { IHarnessWorkspacesListTheme } from "./theme";

/**
 * @description Harness workspace sessions list (`ngx-decaf-harness-workspaces-sessions-list`).
 * @summary Reusable sessions list supporting a scoped single-workspace mode and an
 * all-workspaces grouped mode. The store ({@link DcfHarnessWorkspacesListStore}) self-loads
 * workspaces and sessions through {@link HarnessUiApi}, exposes search, refresh, section/group
 * fold and 5-row collapse, and emits the host actions through the outputs of this component. No
 * router usage inside the component.
 * @class DcfHarnessWorkspacesListComponent
 * @category Harness UI
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-workspaces-sessions-list",
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [DcfHarnessWorkspacesListStore],
  imports: [
    CommonModule,
    DcfButtonComponent,
        DcfEmptyStateComponent,
    DcfIconComponent,
    DcfInputFieldComponent,
    DcfLabelComponent,
    DcfSpinnerComponent,
    DcfTranslatePipe,
    DcfHarnessWorkspacesArchiveDialogComponent,
    DcfHarnessWorkspacesConversationsComponent,
    DcfHarnessWorkspacesDeleteDialogComponent,
    DcfHarnessWorkspacesFilterComponent,
    DcfHarnessWorkspacesFolderComponent,
    DcfHarnessWorkspacesPinnedComponent,
    DcfHarnessWorkspacesRenameDialogComponent,
    DcfHarnessWorkspacesRowComponent,
    DcfHarnessWorkspacesViewComponent,
  ],
  templateUrl: "./list.component.html",
  styleUrl: "./list.component.scss",
})
export class DcfHarnessWorkspacesListComponent implements IDecafComponent {
  /** Theme slots of the sessions list. */
  readonly theme: IHarnessWorkspacesListTheme =
    harnessWorkspacesListTheme;
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly mediaService = inject(NgxMediaService);
  private readonly injector = inject(Injector);
  private readonly destroyRef = inject(DestroyRef);
  /** State and actions of this list; its sections read it. */
  readonly store = inject(DcfHarnessWorkspacesListStore);

  /** Caller-provided classes joined to the root slot. */
  readonly className = input("");
  /** Unique component instance id. */
  readonly uid = input(
    `dcf-harness-workspace-sessions-list-${generateRandomValue()}`
  );
  /** Application locale. */
  readonly locale = model("");
  /** Whether the component is refreshing. */
  readonly refreshing = model(false);
  /** Whether the component follows the media service's dark palette. */
  readonly enableDarkMode = input(true);

  /** Workspace scope; `null` renders every workspace grouped. */
  readonly workspaceId = input<string | null>(null);
  /** Workspace choices for the scoped header selector; plain title when omitted or single. */
  readonly workspaceOptions = input<IHarnessWorkspaceOption[]>([]);
  /** Selected session id highlighted in the list. */
  readonly activeSessionId = input<string | null>(null);
  /** Render the orchestration pill; hidden by default. */
  readonly showOrchestration = input(false);
  /** Whether the scoped header renders its search, refresh and new-session actions. */
  readonly headerActions = input(true);
  /** Cap of local search results. */
  readonly searchResultLimit = input(50);

  /** Emitted when a session row or search result is selected. */
  readonly sessionSelected = output<{
    sessionId: string;
    workspaceId?: string;
  }>();
  /** Emitted when a conversation is sent to the second pane. */
  readonly sessionSplit = output<{
    sessionId: string;
    workspaceId?: string;
  }>();
  /** Emitted when the new-session button is triggered. */
  readonly newSession = output<{ workspaceId?: string }>();
  /** Emitted when a workspace is selected (multi-mode header or switch button). */
  readonly workspaceSelected = output<{ workspaceId?: string }>();
  /** Emitted when the orchestration pill is clicked. */
  readonly orchestrationClick = output<{ workspaceId: string }>();
  /** Emitted after a manual refresh or retry completes. */
  readonly refreshDone = output<void>();
  /** Emitted after a session archives successfully, so the host drops its page state. */
  readonly sessionArchived = output<{ sessionId: string }>();
  /** Emitted after a session is restored from the archive. */
  readonly sessionUnarchived = output<{ sessionId: string }>();
  /** Emitted for each conversation removed for good (deleted here or found gone on delete). */
  readonly sessionDeleted = output<{ sessionId: string }>();

  /** Registered workspaces loaded from the API. */
  readonly workspaces = this.store.workspaces;
  /** Session summaries loaded from the API. */
  readonly sessions = this.store.sessions;
  /** Whether the initial or refresh load is in flight. */
  readonly loading = this.store.loading;
  /** Last load failure, or `null`. */
  readonly error = this.store.error;
  /** Derived workspace groups/sections. */
  readonly groups = this.store.groups;
  /** Every visible row across all groups (search source). */
  readonly allRows = this.store.allRows;
  /** Archived session ids known to this tab, seeded from the descriptors and updated by archives. */
  readonly archivedSessionIds = this.store.archivedSessionIds;
  /** Pending stop-and-archive confirmation, or `null` when none is open. */
  readonly archiveDialog = this.store.archiveDialog;
  /** Whether an archive or unarchive request is in flight. */
  readonly archiveBusy = this.store.archiveBusy;
  /** Last stop-and-archive failure shown inside the confirmation. */
  readonly archiveError = this.store.archiveError;

  /** The view a plugin offers in place of the sessions; `null` without one or while its plugin is off. */
  protected readonly viewEntry = computed(() => {
    const entry = workspaceSidebarViewEntry();
    return entry && isPluginActive(entry.pluginId) ? entry : null;
  });
  /** That view while it is the chosen one. */
  protected readonly shownView = computed(() => (this.store.sidebarView() === "files" ? this.viewEntry() : null));
  /** Whether the tree really takes the place of the sessions: chosen, not searching, loaded and not failed. */
  protected readonly treeDrawn = computed(() => {
    const entry = this.shownView();
    if (!entry || this.store.searching()) return false;
    return !!componentOf(entry) && !componentFailed(entry);
  });
  /** Sequence asking the tree to open its search field; only the toggle button raises it. */
  protected readonly viewFocus = signal<number | null>(null);

  /** Root theme classes joined with caller classes. */
  readonly elementClass = computed(() =>
    `${this.theme.root} ${this.className()}`.trim()
  );

  constructor() {
    this.store.connect(
      {
        workspaceId: this.workspaceId,
        workspaceOptions: this.workspaceOptions,
        activeSessionId: this.activeSessionId,
        searchResultLimit: this.searchResultLimit,
        showOrchestration: this.showOrchestration,
        headerActions: this.headerActions,
        uid: this.uid,
      },
      {
        sessionSelected: this.sessionSelected,
        sessionSplit: this.sessionSplit,
        newSession: this.newSession,
        workspaceSelected: this.workspaceSelected,
        orchestrationClick: this.orchestrationClick,
        refreshDone: this.refreshDone,
        sessionArchived: this.sessionArchived,
        sessionUnarchived: this.sessionUnarchived,
        sessionDeleted: this.sessionDeleted,
      }
    );
    effect(() => {
      const enabled = this.enableDarkMode();
      const isDark = enabled && this.mediaService.isDarkModeSignal();
      untracked(() =>
        this.mediaService.toggleClass(
          this.host,
          AngularEngineKeys.DARK_PALETTE_CLASS,
          isDark
        )
      );
    });
    this.store.setRowNeighbor((sessionId) => this.rowNeighbor(sessionId));
    effect(() => {
      if (!this.treeDrawn() || this.viewFocus() === null) return;
      untracked(() => {
        afterNextRender(() => this.viewFocus.set(null), {
          injector: this.injector,
        });
      });
    });
    effect(() => {
      const request = this.store.rowFocus();
      if (!request) return;
      untracked(() => {
        afterNextRender(() => this.restoreRowFocus(request), {
          injector: this.injector,
        });
      });
    });
    const blockDialogClicks = (event: Event): void => {
      if (this.store.archiveDialog() && this.store.archiveBusy())
        event.stopPropagation();
    };
    const hostElement = this.host.nativeElement as HTMLElement | null;
    hostElement?.addEventListener?.("click", blockDialogClicks, {
      capture: true,
    });
    this.destroyRef.onDestroy(() =>
      hostElement?.removeEventListener?.("click", blockDialogClicks, {
        capture: true,
      })
    );
  }

  /**
   * Changes the Sessions section for the registered view and back; showing the tree raises its search focus request,
   * cleared once the tree is drawn so another workspace does not take the focus to its search.
   * @return {void}
   * @method
   */
  protected handleToggleView(): void {
    this.store.toggleSidebarView();
    if (this.shownView()) {
      this.viewFocus.update((value) => (value ?? 0) + 1);
    }
  }

  /**
   * Leaves the other view for the sessions when it asks to close; the toggle button takes the focus.
   * @return {void}
   * @method
   */
  handleCloseView(): void {
    this.store.toggleSidebarView();
    afterNextRender(
      () => {
        this.host.nativeElement
          .querySelector<HTMLElement>('[data-testid="sessions-list-view-toggle"] button')
          ?.focus();
      },
      { injector: this.injector }
    );
  }

  /**
   * @description Reload workspaces and sessions from the API.
   * @summary Emits `refreshDone` when the reload completes (success or failure).
   * @return {void}
   * @method
   */
  refresh(): void {
    this.store.refresh();
  }

  /**
   * @description Expand the inline search box and focus its input, leaving the tree view first.
   * @return {void}
   * @method
   */
  focusSearch(): void {
    this.leaveTreeForSearch();
    this.store.searchExpanded.set(true);
    this.focusSearchInput();
  }

  /**
   * @description Toggle the inline search box; collapsing clears the query.
   * @summary From the tree it leaves the tree first and opens the box with the focus, even when a search box
   * hidden behind the tree was still expanded.
   * @return {void}
   * @method
   */
  handleToggleSearch(): void {
    const fromTree = !!this.shownView();
    this.leaveTreeForSearch();
    if (!fromTree && this.store.searchExpanded()) {
      this.store.closeSearch();
      return;
    }
    this.store.searchExpanded.set(true);
    this.focusSearchInput();
  }

  /** Closes the tree view before the search box opens, so its header and field are drawn. */
  private leaveTreeForSearch(): void {
    if (this.shownView()) this.store.toggleSidebarView();
  }

  /**
   * @description Archive one session from its row menu.
   * @summary Runs the plain archive first. A 409 active-session refusal opens the
   * stop-and-archive confirmation with the activity the server reported; any
   * other failure raises a toast.
   * @param {IHarnessSessionRow} row - the row to archive.
   * @return {void}
   * @method
   */
  handleArchiveSession(row: IHarnessSessionRow): void {
    this.store.handleArchiveSession(row);
  }

  /**
   * @description Restore an archived session from its row menu or search result.
   * @param {IHarnessSessionRow} row - the archived row to restore.
   * @return {void}
   * @method
   */
  handleUnarchiveSession(row: IHarnessSessionRow): void {
    this.store.handleUnarchiveSession(row);
  }

  /**
   * @description Dismiss the pending stop-and-archive confirmation.
   * @return {void}
   * @method
   */
  dismissArchiveDialog(): void {
    this.store.dismissArchiveDialog();
  }

  /**
   * The session id of the row that follows another one on the screen, read from the list DOM.
   * @param {string} sessionId - session of the row the action began on.
   * @return {string | null} the next row's session id, or `null` when there is none.
   */
  private rowNeighbor(sessionId: string): string | null {
    const root = this.host.nativeElement as HTMLElement;
    const rows = Array.from(
      root.querySelectorAll<HTMLElement>("ngx-decaf-harness-workspaces-row")
    );
    const idOf = (row: HTMLElement): string | null => {
      for (const host of Array.from(row.querySelectorAll<HTMLElement>("[data-testid]"))) {
        const testId = host.getAttribute("data-testid") ?? "";
        if (!testId.startsWith("sessions-list-session-")) continue;
        const rest = testId.slice("sessions-list-session-".length);
        if (rest.startsWith("menu-") || rest.startsWith("time-")) continue;
        return rest || null;
      }
      return null;
    };
    let index = rows.findIndex((row) => idOf(row) === sessionId);
    if (index < 0) {
      const active = document.activeElement as HTMLElement | null;
      const current = active?.closest<HTMLElement>("ngx-decaf-harness-workspaces-row");
      index = current ? rows.indexOf(current) : -1;
    }
    if (index < 0) return null;
    for (let at = index + 1; at < rows.length; at += 1) {
      const id = idOf(rows[at]!);
      if (id && id !== sessionId) return id;
    }
    return null;
  }

  /**
   * Gives the focus after a row moved or left: its own row when it is still shown, else the row
   * after it, else the section toggle. Only when the focus was really lost (on `body` or on an
   * element that left the page), never out of an open window or a field.
   * @param {IHarnessRowFocusRequest} request - the row focus asked by the store.
   * @return {void}
   */
  private restoreRowFocus(request: IHarnessRowFocusRequest): void {
    const root = this.host.nativeElement as HTMLElement;
    const active = document.activeElement as HTMLElement | null;
    const focusLost =
      !active || active === document.body || active === document.documentElement || !active.isConnected;
    if (!focusLost) return;
    const target =
      this.rowButton(root, request.sessionId) ??
      (request.nextSessionId ? this.rowButton(root, request.nextSessionId) : null) ??
      root.querySelector<HTMLElement>('[data-testid="sessions-list-sessions-toggle"] button') ??
      root.querySelector<HTMLElement>('[data-testid="sessions-list-pinned-toggle"] button');
    target?.focus();
  }

  /** Main button of the row of one session, when it is on the screen. */
  private rowButton(root: HTMLElement, sessionId: string): HTMLElement | null {
    const testId = `sessions-list-session-${sessionId}`;
    const host = Array.from(root.querySelectorAll<HTMLElement>("[data-testid]")).find(
      (element) => element.getAttribute("data-testid") === testId
    );
    if (!host) return null;
    return host.matches("button") ? host : host.querySelector<HTMLElement>("button");
  }

  private focusSearchInput(): void {
    afterNextRender(
      () => {
        const host = this.host.nativeElement.querySelector<HTMLElement>(
          '[data-testid="sessions-list-search-input"]'
        );
        const input =
          host?.querySelector<HTMLInputElement>("input") ??
          (host as HTMLInputElement | null);
        input?.focus();
      },
      { injector: this.injector }
    );
  }
}
