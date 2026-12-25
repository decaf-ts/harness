/**
 * @module harness-ui/workspaces/harness-workspace-sessions-list/harness-workspace-sessions-list.component
 * @description Harness workspace sessions list (`ngx-decaf-harness-workspace-sessions-list`).
 * @summary Reusable sessions list with two modes: scoped when `workspaceId` is set (one
 * workspace header, Fixadas/Sessões sections, local title filter) and all-workspaces when it is
 * null (one foldable group per workspace in host order plus an ungrouped bucket). Data loads
 * through {@link HarnessUiApi} (`workspaces` + `sessions`) and refreshes on demand. The
 * orchestration pill is hidden unless `showOrchestration` is true. Every visual class comes from
 * {@link harnessWorkspaceSessionsListTheme}; the host palette follows {@link NgxMediaService}.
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
import { takeUntilDestroyed } from "@angular/core/rxjs-interop";
import {
  AngularEngineKeys,
  DcfButtonComponent,
  DcfDropdownComponent,
  DcfDropdownItemComponent,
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
import { HarnessInnerAriaDirective } from "../../shell/harness-rail/harness-inner-aria.directive";
import type { IDecafComponent } from "@decaf-ts/for-angular";
import { TranslateService } from "@ngx-translate/core";
import { forkJoin } from "rxjs";
import { harnessErrorMessage } from "../../api/errors";
import { HarnessUiApi } from "../../api/harness-api.service";
import { HARNESS_WORKSPACE_NOTICES } from "../workspace-notices";
import { applyLiveNotice, noticeReadsSession, type SessionLiveStates } from "../workspace-session-notices";
import type { HarnessNotice } from "@decaf-ts/harness/shared";
import type { WorkspaceView } from "../../api/types";
import {
  collapseSessionRows,
  deriveGroups,
  deriveSearchResults,
  relativeTime,
  sanitizeSearchQuery,
} from "./harness-session-list.model";
import type {
  ICollapsedRowsResult,
  IHarnessSessionGroup,
  IHarnessSessionListSession,
  IHarnessSessionRow,
} from "./harness-session-list.model";
import { harnessWorkspaceSessionsListTheme } from "./theme";
import type { IHarnessWorkspaceSessionsListTheme } from "./theme";

const UNGROUPED_KEY = "ungrouped";

/** One change applied to the list while a load may be in flight, replayed on the fresh baseline. */
type SessionListMutation =
  | { kind: "live"; notice: HarnessNotice }
  | { kind: "remove"; sessionId: string }
  | { kind: "upsert"; row: IHarnessSessionListSession }
  | { kind: "restore"; sessionId: string };

/** Indentation of one fork level, in pixels. */
const FORK_INDENT_PX = 16;

/** Deepest indented fork level; deeper forks align with it so titles stay readable. */
const MAX_FORK_INDENT_LEVEL = 4;

/** One workspace choice offered by the scoped header selector. */
export interface IHarnessWorkspaceOption {
  workspaceId: string;
  label: string;
  path?: string;
}

/**
 * @description Harness workspace sessions list (`ngx-decaf-harness-workspace-sessions-list`).
 * @summary Reusable sessions list supporting a scoped single-workspace mode and an
 * all-workspaces grouped mode. Self-loads workspaces and sessions through {@link HarnessUiApi},
 * exposes search, refresh, section/group fold and 5-row collapse as local state, and emits the
 * host actions through outputs. No router usage inside the component.
 * @class HarnessWorkspaceSessionsList
 * @category Harness UI
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-workspace-sessions-list",
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    CommonModule,
    DcfButtonComponent,
    DcfDropdownComponent,
    DcfDropdownItemComponent,
    DcfEmptyStateComponent,
    DcfIconComponent,
    DcfInputFieldComponent,
    DcfLabelComponent,
    DcfSpinnerComponent,
    DcfTranslatePipe,
    HarnessInnerAriaDirective,
  ],
  templateUrl: "./harness-workspace-sessions-list.component.html",
  styleUrl: "./harness-workspace-sessions-list.component.scss",
})
export class HarnessWorkspaceSessionsList implements IDecafComponent {
  /** Theme slots of the sessions list. */
  readonly theme: IHarnessWorkspaceSessionsListTheme =
    harnessWorkspaceSessionsListTheme;
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly mediaService = inject(NgxMediaService);
  private readonly api = inject(HarnessUiApi);
  private readonly translate = inject(TranslateService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly injector = inject(Injector);
  private readonly notices = inject(HARNESS_WORKSPACE_NOTICES, { optional: true });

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
  /** Emitted when the new-session button is triggered. */
  readonly newSession = output<{ workspaceId?: string }>();
  /** Emitted when a workspace is selected (multi-mode header or switch button). */
  readonly workspaceSelected = output<{ workspaceId?: string }>();
  /** Emitted when the orchestration pill is clicked. */
  readonly orchestrationClick = output<{ workspaceId: string }>();
  /** Emitted after a manual refresh or retry completes. */
  readonly refreshDone = output<void>();

  /** Registered workspaces loaded from the API. */
  readonly workspaces = signal<WorkspaceView[]>([]);
  /** Session summaries loaded from the API. */
  readonly sessions = signal<IHarnessSessionListSession[]>([]);
  /** Live status per session from the tab's notices, over the loaded workspace activity. */
  private readonly liveStatuses = signal<SessionLiveStates>({});
  /** Pinned session ids (empty until the API exposes a baseline). */
  readonly pinnedSessionIds = signal<string[]>([]);
  /** Whether the initial or refresh load is in flight. */
  readonly loading = signal(false);
  /** Last load failure, or `null`. */
  readonly error = signal<string | null>(null);
  /** Sanitized active search query. */
  readonly query = signal("");
  /** Raw search input value (clear button visibility). */
  readonly queryInput = signal("");
  /** Whether the inline search box is expanded. */
  readonly searchExpanded = signal(false);
  /** Whether the Fixadas section is folded. */
  readonly foldedPinned = signal(false);
  /** Whether the Sessões section is folded. */
  readonly foldedSessions = signal(false);
  /** Workspace group keys whose session rows are expanded beyond 5. */
  readonly expandedSessionGroups = signal<Set<string>>(new Set());
  /** Folded workspace group keys in all-workspaces mode. */
  readonly foldedGroups = signal<Set<string>>(new Set());
  /** Whether the scoped header workspace selector menu is open. */
  readonly workspaceMenuOpen = signal(false);
  /** Search text of the workspace selector menu. */
  readonly workspaceSearch = signal("");
  /** Load generation: a newer load wins and an older answer is ignored. */
  private loadSeq = 0;
  /** Mutations received since the latest load started, replayed onto its answer. */
  private loadMutations: SessionListMutation[] | null = null;
  /** Per-session sequence: a read answer older than a newer notice is discarded. */
  private readonly sessionEpoch = new Map<string, number>();
  private readonly pendingReads = new Set<string>();
  private readonly readsInFlight = new Set<string>();
  private readonly dirtyReads = new Set<string>();
  private readFlushScheduled = false;

  /** Whether the component runs in scoped single-workspace mode. */
  readonly scoped = computed(() => this.workspaceId() !== null);
  /** Whether the scoped header title renders as a workspace selector. */
  readonly canSwitchWorkspace = computed(
    () => this.scoped() && this.workspaceOptions().length > 1
  );
  /** DOM id of the scoped workspace selector menu. */
  readonly workspaceMenuId = computed(() => `${this.uid()}-workspace-menu`);
  /** Workspace choices whose name or path contains the selector search text. */
  readonly filteredWorkspaceOptions = computed<IHarnessWorkspaceOption[]>(
    () => {
      const query = sanitizeSearchQuery(
        this.workspaceSearch()
      ).toLocaleLowerCase();
      return this.workspaceOptions().filter(({ label, path }) =>
        [label, path ?? ""].some((text) =>
          text.toLocaleLowerCase().includes(query)
        )
      );
    }
  );
  /** Derived workspace groups/sections. */
  readonly groups = computed<IHarnessSessionGroup[]>(() =>
    deriveGroups({
      workspaces: this.workspaces(),
      sessions: this.sessions(),
      workspaceId: this.workspaceId(),
      pinnedSessionIds: this.pinnedSessionIds(),
      liveStatuses: this.liveStatuses(),
      orderBy: "updated",
    })
  );
  /** The scoped group, or `null` in all-workspaces mode. */
  readonly scopedGroup = computed<IHarnessSessionGroup | null>(() =>
    this.scoped() ? (this.groups()[0] ?? null) : null
  );
  /** Display title of the scoped workspace. */
  readonly scopedTitle = computed(() => this.scopedGroup()?.title ?? "");
  /** Every visible row across all groups (search source). */
  readonly allRows = computed<IHarnessSessionRow[]>(() =>
    this.groups().flatMap((group) => group.rows)
  );
  /** Local search results. */
  readonly searchResults = computed(() =>
    deriveSearchResults({
      rows: this.allRows(),
      query: this.query(),
      limit: this.searchResultLimit(),
    })
  );
  /** Whether a search query is active. */
  readonly searching = computed(() => this.query().length > 0);
  /** Search toggle disabled when no session is available. */
  readonly searchDisabled = computed(() => this.allRows().length === 0);
  /** Root theme classes joined with caller classes. */
  readonly elementClass = computed(() =>
    `${this.theme.root} ${this.className()}`.trim()
  );

  /** Uid-derived id of the inline search input. */
  readonly searchInputId = computed(() => `${this.uid()}-search`);

  constructor() {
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
    effect(() => {
      this.workspaceId();
      untracked(() => {
        this.closeSearch();
        this.workspaceMenuOpen.set(false);
      });
    });
    const offNotice = this.notices?.onNotice((notice) => this.applyNotice(notice));
    const offConnected = this.notices?.onConnected(() => this.load(false));
    this.destroyRef.onDestroy(() => {
      offNotice?.();
      offConnected?.();
    });
    this.load(false);
  }

  /**
   * @description Patch the list from one short notice
   * @summary A turn or waiting notice changes the row's marks, a removed
   * session leaves the list, and a created or renamed one is read alone so only
   * that line changes; the whole list is never reloaded for one notice. Reads
   * are coalesced per session and a read older than a newer notice is dropped.
   * @param {HarnessNotice} notice - the notice of the tab.
   * @return {void}
   * @method
   */
  private applyNotice(notice: HarnessNotice): void {
    if (notice.type === "plugins") return;
    if (notice.type === "session-removed") {
      const sessionId = notice.sessionId;
      this.sessionEpoch.set(sessionId, (this.sessionEpoch.get(sessionId) ?? 0) + 1);
      this.pendingReads.delete(sessionId);
      this.dirtyReads.delete(sessionId);
      this.commit({ kind: "remove", sessionId });
      return;
    }
    if (notice.type === "session-created" || notice.type === "session-title") {
      const sessionId = notice.sessionId;
      if (
        notice.type === "session-created" &&
        !(
          notice.workspaceId &&
          this.workspaceId() &&
          notice.workspaceId !== this.workspaceId()
        )
      ) {
        this.commit({ kind: "restore", sessionId });
      }
      if (!noticeReadsSession(notice, { workspaceId: this.workspaceId() })) {
        return;
      }
      this.sessionEpoch.set(sessionId, (this.sessionEpoch.get(sessionId) ?? 0) + 1);
      if (this.readsInFlight.has(sessionId)) {
        this.dirtyReads.add(sessionId);
        return;
      }
      this.pendingReads.add(sessionId);
      this.scheduleReadFlush();
      return;
    }
    this.commit({ kind: "live", notice });
  }

  /** Apply one mutation to the current signals and log it for a load in flight. */
  private commit(mutation: SessionListMutation): void {
    this.applyMutation(mutation);
    if (this.loadMutations) this.loadMutations.push(mutation);
  }

  /** Apply one mutation to the current list signals. */
  private applyMutation(mutation: SessionListMutation): void {
    switch (mutation.kind) {
      case "live":
        this.liveStatuses.update((current) => applyLiveNotice(current, mutation.notice));
        return;
      case "remove":
        this.liveStatuses.update((current) =>
          applyLiveNotice(current, {
            type: "session-removed",
            sessionId: mutation.sessionId,
          })
        );
        this.sessions.update((list) =>
          list.filter((session) => session.sessionId !== mutation.sessionId)
        );
        return;
      case "upsert":
        this.sessions.update((list) => {
          const row = mutation.row;
          const found = list.some((entry) => entry.sessionId === row.sessionId);
          return found
            ? list.map((entry) =>
                entry.sessionId === row.sessionId ? { ...entry, ...row } : entry
              )
            : [row, ...list];
        });
        return;
      case "restore":
        this.workspaces.update((list) =>
          list.map((workspace) => {
            const activity = workspace.activity;
            if (!activity?.archivedSessionIds?.includes(mutation.sessionId)) {
              return workspace;
            }
            return {
              ...workspace,
              activity: {
                ...activity,
                archivedSessionIds: activity.archivedSessionIds.filter(
                  (id) => id !== mutation.sessionId
                ),
              },
            };
          })
        );
        return;
    }
  }

  /** Coalesce the reads of one batch of notices into one read per session. */
  private scheduleReadFlush(): void {
    if (this.readFlushScheduled) return;
    this.readFlushScheduled = true;
    queueMicrotask(() => this.flushSessionReads());
  }

  private flushSessionReads(): void {
    this.readFlushScheduled = false;
    const ids = [...this.pendingReads];
    this.pendingReads.clear();
    for (const sessionId of ids) {
      if (this.readsInFlight.has(sessionId)) {
        this.dirtyReads.add(sessionId);
        continue;
      }
      this.startSessionRead(sessionId);
    }
  }

  private startSessionRead(sessionId: string): void {
    this.readsInFlight.add(sessionId);
    const epoch = this.sessionEpoch.get(sessionId) ?? 0;
    const loadSeq = this.loadSeq;
    this.api
      .session(sessionId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (session) => {
          if ((this.sessionEpoch.get(sessionId) ?? 0) !== epoch) return;
          if (loadSeq !== this.loadSeq) return;
          if (!session || typeof session.sessionId !== "string") return;
          const row = session as IHarnessSessionListSession;
          this.commit({ kind: "upsert", row });
        },
        error: () => undefined,
        complete: () => {
          this.readsInFlight.delete(sessionId);
          if (this.dirtyReads.delete(sessionId)) {
            this.pendingReads.add(sessionId);
            this.scheduleReadFlush();
          }
        },
      });
  }

  /**
   * @description Reload workspaces and sessions from the API.
   * @summary Emits `refreshDone` when the reload completes (success or failure).
   * @return {void}
   * @method
   */
  refresh(): void {
    this.load(true);
  }

  /**
   * @description Expand the inline search box and focus its input.
   * @return {void}
   * @method
   */
  focusSearch(): void {
    this.searchExpanded.set(true);
    this.focusSearchInput();
  }

  /**
   * @description Toggle the inline search box; collapsing clears the query.
   * @return {void}
   * @method
   */
  handleToggleSearch(): void {
    if (this.searchExpanded()) {
      this.closeSearch();
      this.searchExpanded.set(false);
      return;
    }
    this.searchExpanded.set(true);
    this.focusSearchInput();
  }

  /**
   * @description Update the local search query from the library input value.
   * @param {string} value - current search input value.
   * @return {void}
   * @method
   */
  handleSearchInputValue(value: string): void {
    const next = value ?? "";
    this.queryInput.set(next);
    this.query.set(sanitizeSearchQuery(next));
  }

  /**
   * @description Clear the search query and refocus the input.
   * @return {void}
   * @method
   */
  handleSearchClear(): void {
    this.clearSearch();
    this.focusSearchInput();
  }

  /**
   * @description Handle Escape inside the search box.
   * @summary Escape clears the query and collapses the search box.
   * @param {KeyboardEvent} event - keydown event.
   * @return {void}
   * @method
   */
  handleSearchKeydown(event: KeyboardEvent): void {
    if (event.key !== "Escape") return;
    event.preventDefault();
    this.closeSearch();
    this.searchExpanded.set(false);
  }

  /**
   * @description Open or close the scoped header workspace selector menu.
   * @summary Every opening starts with an empty search field that holds the focus.
   * @return {void}
   * @method
   */
  handleToggleWorkspaceMenu(): void {
    this.workspaceMenuOpen.update((open) => !open);
    if (!this.workspaceMenuOpen()) return;
    this.workspaceSearch.set("");
    // The dropdown focuses its first item in the default phase of the same render; `read` runs after it.
    afterNextRender(
      { read: () => this.workspaceSearchInput()?.focus() },
      { injector: this.injector }
    );
  }

  /**
   * @description Handle the keys of the workspace search field that the dropdown does not cover.
   * @summary Enter picks the first match of a typed search. Home and End stay in the field, where
   * they move the text cursor; the other keys go on to the dropdown.
   * @param {KeyboardEvent} event - keydown event.
   * @return {void}
   * @method
   */
  handleWorkspaceSearchKeydown(event: KeyboardEvent): void {
    if (event.key === "Home" || event.key === "End") event.stopPropagation();
    if (event.key !== "Enter" || event.isComposing) return;
    event.preventDefault();
    if (this.workspaceSearch().trim()) this.firstWorkspaceItem()?.click();
  }

  /**
   * @description Return from the first workspace of the list to the search field on ArrowUp.
   * @param {KeyboardEvent} event - keydown event.
   * @return {void}
   * @method
   */
  handleWorkspaceListKeydown(event: KeyboardEvent): void {
    if (event.key !== "ArrowUp" || event.target !== this.firstWorkspaceItem())
      return;
    event.preventDefault();
    event.stopPropagation();
    this.workspaceSearchInput()?.focus();
  }

  /**
   * @description Close the workspace selector menu and emit the chosen workspace.
   * @param {IHarnessWorkspaceOption} option - chosen workspace option.
   * @return {void}
   * @method
   */
  handleSelectWorkspaceOption(option: IHarnessWorkspaceOption): void {
    this.workspaceMenuOpen.set(false);
    if (option.workspaceId)
      this.workspaceSelected.emit({ workspaceId: option.workspaceId });
  }

  /**
   * @description Toggle the Fixadas section fold.
   * @return {void}
   * @method
   */
  handleTogglePinned(): void {
    this.foldedPinned.update((folded) => !folded);
  }

  /**
   * @description Toggle the Sessões section fold.
   * @return {void}
   * @method
   */
  handleToggleSessions(): void {
    this.foldedSessions.update((folded) => !folded);
  }

  /**
   * @description Toggle a multi-workspace group fold and emit workspace selection.
   * @param {IHarnessSessionGroup} group - the clicked group.
   * @return {void}
   * @method
   */
  handleGroupHeaderClick(group: IHarnessSessionGroup): void {
    const key = this.groupKey(group);
    this.foldedGroups.update((current) => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
    if (!group.ungrouped && group.workspaceId)
      this.workspaceSelected.emit({ workspaceId: group.workspaceId });
  }

  /**
   * @description Toggle the 5-row overflow of one group.
   * @param {IHarnessSessionGroup} group - the group whose rows expand or collapse.
   * @return {void}
   * @method
   */
  handleToggleOverflow(group: IHarnessSessionGroup): void {
    const key = this.groupKey(group);
    this.expandedSessionGroups.update((current) => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  /**
   * @description Emit selection for a session row or search result.
   * @param {IHarnessSessionRow} row - the selected row.
   * @return {void}
   * @method
   */
  handleSelectSession(row: IHarnessSessionRow): void {
    this.sessionSelected.emit({
      sessionId: row.sessionId,
      ...(row.workspaceId ? { workspaceId: row.workspaceId } : {}),
    });
  }

  /**
   * @description Emit the new-session request for a workspace.
   * @param {string|null} workspaceId - workspace scope, or `null` when absent.
   * @return {void}
   * @method
   */
  handleNewSession(workspaceId: string | null | undefined): void {
    this.newSession.emit(workspaceId ? { workspaceId } : {});
  }

  /**
   * @description Emit the workspace-selected output from the 4th header button when it has a target.
   * @param {string|null|undefined} workspaceId - target workspace id, or absent.
   * @return {void}
   * @method
   */
  handleWorkspaceSwitch(workspaceId: string | null | undefined): void {
    if (workspaceId) this.workspaceSelected.emit({ workspaceId });
  }

  /**
   * @description Emit the orchestration click for a workspace.
   * @param {string} workspaceId - workspace whose pill was clicked.
   * @return {void}
   * @method
   */
  handleOrchestrationClick(workspaceId: string): void {
    this.orchestrationClick.emit({ workspaceId });
  }

  /**
   * @description Format a timestamp with the compact relative-time buckets.
   * @param {number} at - epoch milliseconds.
   * @return {string} translated compact label, or an empty string for invalid values.
   * @method
   */
  relativeLabel(at: number): string {
    const value = relativeTime(at, Date.now());
    if (!value) return "";
    if (value.bucket === "now")
      return this.translate.instant("harness.sessionsList.time.now");
    return this.translate.instant(`harness.sessionsList.time.${value.bucket}`, {
      n: value.count,
    });
  }

  /**
   * @description Left indentation of a session row.
   * @summary Grows with the fork level and stops at level 4, so a long chain of
   * forks still leaves room for the title in the narrow sidebar.
   * @param {IHarnessSessionRow} row - the rendered row.
   * @return {number} indentation in pixels; `0` for a top-level row.
   * @method
   */
  rowIndent(row: IHarnessSessionRow): number {
    return Math.min(row.depth, MAX_FORK_INDENT_LEVEL) * FORK_INDENT_PX;
  }

  /**
   * @description Stable tracking key for one group.
   * @param {IHarnessSessionGroup} group - derived group.
   * @return {string} workspace id or the ungrouped key.
   * @method
   */
  groupKey(group: IHarnessSessionGroup): string {
    return group.workspaceId ?? UNGROUPED_KEY;
  }

  /**
   * @description Whether a multi-workspace group is folded.
   * @param {IHarnessSessionGroup} group - derived group.
   * @return {boolean} `true` when folded.
   * @method
   */
  isGroupFolded(group: IHarnessSessionGroup): boolean {
    return this.foldedGroups().has(this.groupKey(group));
  }

  /**
   * @description Whether a group shows its rows expanded beyond the 5-row limit.
   * @param {IHarnessSessionGroup} group - derived group.
   * @return {boolean} `true` when expanded.
   * @method
   */
  isGroupExpanded(group: IHarnessSessionGroup): boolean {
    return this.expandedSessionGroups().has(this.groupKey(group));
  }

  /**
   * @description Rows rendered by a group's sessions list.
   * @summary Scoped mode splits pinned rows into the Fixadas section; all-workspaces mode lists
   * every row of the group.
   * @param {IHarnessSessionGroup} group - derived group.
   * @return {IHarnessSessionRow[]} rows for the group list.
   * @method
   */
  sessionRowsFor(group: IHarnessSessionGroup): IHarnessSessionRow[] {
    return this.scoped() ? group.unpinnedRows : group.rows;
  }

  /**
   * @description Visible rows and overflow data of a group's 5-row collapse.
   * @param {IHarnessSessionGroup} group - derived group.
   * @return {ICollapsedRowsResult} collapse state.
   * @method
   */
  collapseState(group: IHarnessSessionGroup): ICollapsedRowsResult {
    return collapseSessionRows(
      this.sessionRowsFor(group),
      !this.isGroupExpanded(group)
    );
  }

  /**
   * @description Accessible label for a group's new-session button.
   * @param {IHarnessSessionGroup} group - derived group.
   * @return {string} translated aria-label.
   * @method
   */
  newSessionAria(group: IHarnessSessionGroup): string {
    const name = group.ungrouped
      ? this.translate.instant("harness.sessionsList.group.ungrouped")
      : group.title;
    return this.translate.instant(
      "harness.sessionsList.actions.newSession.aria",
      { name }
    );
  }

  private load(emitDone: boolean): void {
    const seq = ++this.loadSeq;
    const mutations: SessionListMutation[] = [];
    this.loadMutations = mutations;
    this.loading.set(true);
    this.error.set(null);
    forkJoin({
      workspaces: this.api.workspaces(),
      sessions: this.api.sessions(),
    })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: ({ workspaces, sessions }) => {
          if (seq !== this.loadSeq) return;
          if (this.loadMutations === mutations) this.loadMutations = null;
          this.workspaces.set(Array.isArray(workspaces) ? workspaces : []);
          this.sessions.set(
            Array.isArray(sessions)
              ? (sessions as IHarnessSessionListSession[])
              : []
          );
          this.liveStatuses.set({});
          for (const mutation of mutations) this.applyMutation(mutation);
          this.loading.set(false);
          if (emitDone) this.refreshDone.emit();
        },
        error: (error: unknown) => {
          if (seq !== this.loadSeq) return;
          if (this.loadMutations === mutations) this.loadMutations = null;
          this.error.set(harnessErrorMessage(error));
          this.loading.set(false);
          if (emitDone) this.refreshDone.emit();
        },
      });
  }

  private closeSearch(): void {
    this.query.set("");
    this.queryInput.set("");
    this.searchExpanded.set(false);
  }

  private clearSearch(): void {
    this.query.set("");
    this.queryInput.set("");
  }

  private workspaceSearchInput(): HTMLInputElement | null {
    return this.host.nativeElement.querySelector<HTMLInputElement>(
      '[data-testid="sessions-list-workspace-search"] input'
    );
  }

  private firstWorkspaceItem(): HTMLButtonElement | null {
    return this.host.nativeElement.querySelector<HTMLButtonElement>(
      '[data-testid="sessions-list-workspace-menu"] [role="menuitemradio"]'
    );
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
