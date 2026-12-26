/**
 * @module harness-workspaces/ui/components/harness-workspace-sessions-list/harness-workspace-sessions-list.component
 * @description Harness workspace sessions list (`ngx-decaf-harness-workspace-sessions-list`).
 * @summary Reusable sessions list with two modes: scoped when `workspaceId` is set (one
 * workspace header, Fixadas/Sessões sections, local title filter) and all-workspaces when it is
 * null (one foldable group per workspace in host order plus an ungrouped bucket). The state and
 * the actions live in {@link DcfHarnessWorkspacesListStore}, one instance for each list (given in
 * `providers`); the component keeps its inputs, its outputs and what needs the host element: the
 * search and selector focus, the palette class and the click blocked while the stop-and-archive
 * confirmation is busy. Every visual class comes from {@link harnessWorkspaceSessionsListTheme}.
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
  untracked,
} from "@angular/core";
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
import { DcfHarnessMenuComponent } from "@decaf-ts/harness-core/ui/menu";
import { HarnessInnerAriaDirective } from "@harness/ui";
import { DcfHarnessModalComponent } from "@harness/ui";
import { DcfHarnessModalSectionComponent } from "@harness/ui";
import type { IDecafComponent } from "@decaf-ts/for-angular";
import {
  DcfHarnessWorkspacesListStore,
} from "../../services/session-list.store";
import { DcfHarnessWorkspacesRowComponent } from "../row/row.component";
import type { IHarnessWorkspaceOption } from "../../services/session-list.store";
import type { IHarnessSessionRow } from "./harness-session-list.model";
import { harnessWorkspaceSessionsListTheme } from "./theme";
import type { IHarnessWorkspaceSessionsListTheme } from "./theme";

/**
 * @description Harness workspace sessions list (`ngx-decaf-harness-workspace-sessions-list`).
 * @summary Reusable sessions list supporting a scoped single-workspace mode and an
 * all-workspaces grouped mode. The store ({@link DcfHarnessWorkspacesListStore}) self-loads
 * workspaces and sessions through {@link HarnessUiApi}, exposes search, refresh, section/group
 * fold and 5-row collapse, and emits the host actions through the outputs of this component. No
 * router usage inside the component.
 * @class HarnessWorkspaceSessionsList
 * @category Harness UI
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-workspace-sessions-list",
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [DcfHarnessWorkspacesListStore],
  imports: [
    CommonModule,
    DcfButtonComponent,
    DcfDropdownComponent,
    DcfDropdownItemComponent,
    DcfEmptyStateComponent,
    DcfHarnessMenuComponent,
    DcfIconComponent,
    DcfInputFieldComponent,
    DcfLabelComponent,
    DcfSpinnerComponent,
    DcfTranslatePipe,
    HarnessInnerAriaDirective,
    DcfHarnessModalComponent,
    DcfHarnessModalSectionComponent,
    DcfHarnessWorkspacesRowComponent,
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
        newSession: this.newSession,
        workspaceSelected: this.workspaceSelected,
        orchestrationClick: this.orchestrationClick,
        refreshDone: this.refreshDone,
        sessionArchived: this.sessionArchived,
        sessionUnarchived: this.sessionUnarchived,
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
   * @description Reload workspaces and sessions from the API.
   * @summary Emits `refreshDone` when the reload completes (success or failure).
   * @return {void}
   * @method
   */
  refresh(): void {
    this.store.refresh();
  }

  /**
   * @description Expand the inline search box and focus its input.
   * @return {void}
   * @method
   */
  focusSearch(): void {
    this.store.searchExpanded.set(true);
    this.focusSearchInput();
  }

  /**
   * @description Toggle the inline search box; collapsing clears the query.
   * @return {void}
   * @method
   */
  handleToggleSearch(): void {
    if (this.store.searchExpanded()) {
      this.store.closeSearch();
      this.store.searchExpanded.set(false);
      return;
    }
    this.store.searchExpanded.set(true);
    this.focusSearchInput();
  }

  /**
   * @description Clear the search query and refocus the input.
   * @return {void}
   * @method
   */
  handleSearchClear(): void {
    this.store.clearSearch();
    this.focusSearchInput();
  }

  /**
   * @description Open or close the scoped header workspace selector menu.
   * @summary Every opening starts with an empty search field that holds the focus.
   * @return {void}
   * @method
   */
  handleToggleWorkspaceMenu(): void {
    this.store.workspaceMenuOpen.update((open) => !open);
    if (!this.store.workspaceMenuOpen()) return;
    this.store.workspaceSearch.set("");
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
    if (this.store.workspaceSearch().trim()) this.firstWorkspaceItem()?.click();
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
