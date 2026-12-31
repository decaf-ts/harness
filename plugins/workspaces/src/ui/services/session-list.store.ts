/**
 * @module harness-workspaces/ui/services/session-list.store
 * @description State and actions of one workspace sessions list.
 * @summary One instance for each list: the list gives it in its `providers` and wires the signals
 * of its inputs and outputs once through {@link DcfHarnessWorkspacesListStore.connect}. It loads
 * the workspace baseline (workspaces with activity, pins and unread marks) and the sessions
 * through {@link HarnessUiApi}: the first 10 of the workspace, the next ones when "Show more" and then the scroll ask for them
 * ({@link SessionPages}), never an archived one, and what a search finds. It applies the short notices of the tab (reads joined by
 * conversation; an answer older than a notice is still ignored; one marks read for a burst of
 * `session-marks`; `session-deleted` removes the row for good; `session-removed` stays an
 * archive), and keeps the pins, the unread marks, the conversation menu of every row (Open in,
 * pin/unpin, unread/read, rename, fork, export, archive/restore and, only while the workspace
 * setting allows it, delete), the stop-and-archive, rename and delete questions, the search, the folds and the derived groups. No DOM access: focus, the host
 * palette class and the click blocked while a confirmation is busy stay with the components.
 */
import {
  DestroyRef,
  Injectable,
  Signal,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from "@angular/core";
import type { OutputEmitterRef } from "@angular/core";
import { takeUntilDestroyed, toObservable } from "@angular/core/rxjs-interop";
import { Router } from "@angular/router";
import { TranslateService } from "@ngx-translate/core";
import { Subject, auditTime, catchError, debounceTime, finalize, firstValueFrom, forkJoin, map, of, shareReplay, switchMap } from "rxjs";
import type { Observable } from "rxjs";
import { getNgxToast } from "@decaf-ts/for-angular";
import type { IHarnessMenuItem } from "@decaf-ts/harness-core/ui/menu";
import { HARNESS_READS, HARNESS_UPDATES } from "@decaf-ts/harness-core/ui/shell";
import type { HarnessUpdates } from "@decaf-ts/harness-core/ui/shell";
import { OpenInAppClient } from "@decaf-ts/harness-open-in-app/ui/shell";
import { formatLaunchFailure, kindFallbackIcon, orderMenuApps } from "@decaf-ts/harness-open-in-app/ui/shell";
import type { OpenInApp } from "@decaf-ts/harness-open-in-app/shared";
import { forgetRightPanelSession } from "@decaf-ts/harness-side-panel/ui/registry";
import {
  AGENT_CONVERSATION_UPDATES,
  DELEGATED_SESSION_ORIGINS,
  SESSION_NO_WORKSPACE,
  type AgentConversationRow,
  type HarnessNotice,
} from "@decaf-ts/harness/shared";
import {
  DcfHarnessApprovalService,
  HARNESS_UI_API_BASE,
  HARNESS_UI_API_TOKEN,
  HARNESS_WORKSPACE_API,
  HARNESS_WORKSPACE_NOTICES,
  HarnessPreferencesService,
  HarnessUiApi,
  harnessErrorMessage,
  isDesktopApplication,
  isPluginActive,
} from "@decaf-ts/harness-core/ui/common";
import {
  archiveActivityFromError,
  isActiveArchiveConflict,
  isNotFoundError,
  mergeArchivedSessionIds,
  sessionActivityLines,
  withoutArchivedSessionId,
} from "../helpers/workspace-activity-model";
import type { SessionSummary, WorkspaceBaselineView, WorkspaceSessionActivity, WorkspaceView } from "@decaf-ts/harness-core/ui/common";
import {
  conversationMenu,
  type IConversationOpenInApp,
  type IHarnessListMenuItem,
} from "../helpers/conversation-menu";
import {
  applyLiveNotice,
  dropLoadedLiveStates,
  newestLiveReading,
  noticeReadsSession,
  type SessionLiveStates,
} from "../helpers/workspace-session-notices";
import {
  compareRowsByRecency,
  deriveGroups,
  relativeTime,
  sanitizeSearchQuery,
} from "../components/list/harness-session-list.model";
import type {
  IHarnessSessionGroup,
  IHarnessSessionListSession,
  IHarnessSessionRow,
} from "../components/list/harness-session-list.model";
import { SessionPages, type ISessionPageQuery, type SessionPageAnswer } from "./session-pages";

const UNGROUPED_KEY = "ungrouped";

/** Where this browser keeps what the side menu shows below Pinned. */
const SIDEBAR_VIEW_KEY = "dcf-harness-sidebar-view.v1";

/** What the side menu shows below Pinned. */
export type HarnessSidebarView = "sessions" | "files";

/** The kept view; anything else, or no storage, reads as `sessions`. */
function readSidebarView(): HarnessSidebarView {
  try {
    return localStorage.getItem(SIDEBAR_VIEW_KEY) === "files" ? "files" : "sessions";
  } catch {
    return "sessions";
  }
}

/** One change applied to the list while a load may be in flight, replayed on the fresh baseline. */
export type SessionListMutation =
  | { kind: "archive"; sessionId: string }
  | { kind: "delete"; sessionId: string }
  | { kind: "upsert"; row: IHarnessSessionListSession }
  | { kind: "restore"; sessionId: string }
  | { kind: "marks"; pinnedSessionIds: string[]; unreadSessionIds: string[] };

/** The stop-and-archive confirmation of a session whose work still runs. */
export interface IHarnessSessionArchiveRequest {
  sessionId: string;
  title: string;
  activity: WorkspaceSessionActivity[];
}

/** The rename question of one conversation. */
export interface IHarnessSessionRenameRequest {
  sessionId: string;
  title: string;
}

/** The delete question of one conversation, with what runs for it and whether the next press stops it. */
export interface IHarnessSessionDeleteRequest {
  sessionId: string;
  title: string;
  activity: WorkspaceSessionActivity[];
  stopActivity: boolean;
}

/** Ids of a server list response, or the fallback when the answer carries none. */
function stringIds(value: unknown, fallback: string[]): string[] {
  if (!Array.isArray(value)) return fallback;
  const ids = value.filter((id): id is string => typeof id === "string" && id.length > 0);
  return ids;
}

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

/** The signals of the inputs of the list, given to the store when the list is created. */
export interface IHarnessWorkspacesListScope {
  readonly workspaceId: Signal<string | null>;
  readonly workspaceOptions: Signal<IHarnessWorkspaceOption[]>;
  readonly activeSessionId: Signal<string | null>;
  readonly searchResultLimit: Signal<number>;
  readonly showOrchestration: Signal<boolean>;
  readonly headerActions: Signal<boolean>;
  readonly uid: Signal<string>;
}

/** The outputs of the list, emitted by the actions of the store. */
export interface IHarnessWorkspacesListOutputs {
  readonly sessionSelected: OutputEmitterRef<{ sessionId: string; workspaceId?: string }>;
  readonly sessionSplit?: OutputEmitterRef<{ sessionId: string; workspaceId?: string }>;
  readonly newSession: OutputEmitterRef<{ workspaceId?: string }>;
  readonly workspaceSelected: OutputEmitterRef<{ workspaceId?: string }>;
  readonly orchestrationClick: OutputEmitterRef<{ workspaceId: string }>;
  readonly refreshDone: OutputEmitterRef<void>;
  readonly sessionArchived: OutputEmitterRef<{ sessionId: string }>;
  readonly sessionUnarchived: OutputEmitterRef<{ sessionId: string }>;
  readonly sessionDeleted?: OutputEmitterRef<{ sessionId: string }>;
}

/** A row the list must focus again after an action moved or removed it. */
export interface IHarnessRowFocusRequest {
  /** Conversation whose row is tried first. */
  readonly sessionId: string;
  /** Row after it on the screen when the action began, or `null`. */
  readonly nextSessionId: string | null;
}

/**
 * @description State and actions of one workspace sessions list.
 * @class DcfHarnessWorkspacesListStore
 */
@Injectable()
export class DcfHarnessWorkspacesListStore {
  protected readonly api = inject(HarnessUiApi);
  private readonly translate = inject(TranslateService);
  protected readonly destroyRef = inject(DestroyRef);
  private readonly notices = inject(HARNESS_WORKSPACE_NOTICES, { optional: true });
  private readonly router = inject(Router, { optional: true });
  private readonly preferences: HarnessPreferencesService | null;
  private readonly workspaceApi = inject(HARNESS_WORKSPACE_API, { optional: true });
  private readonly apiBase = inject(HARNESS_UI_API_BASE, { optional: true }) ?? "";
  private readonly apiToken = inject(HARNESS_UI_API_TOKEN, { optional: true });
  /** The approval flow of this list for opening a wide agent; its question and credential belong to the list. */
  private readonly approvals = inject(DcfHarnessApprovalService).owner();
  /** The approval question, while one waits. */
  readonly agentsApprovalPrompt = this.approvals.prompt;
  /** What receives the update of the agents of the workspace; absent when the host gives none. */
  private updates: HarnessUpdates | null = null;
  /** Stops following the agents of the present workspace. */
  private agentsObservation: (() => void) | null = null;
  /** Workspace whose agents are followed. */
  private agentsWorkspace: string | null = null;
  /** Agents generation: a newer read wins and an older answer is ignored. */
  private agentsTurn = 0;
  /** Reads shared by the page for the open-in-app list. */
  private readonly reads = inject(HARNESS_READS);

  /** Workspace scope; `null` renders every workspace grouped, and an empty text waits for one. Signal of the list input. */
  workspaceId: Signal<string | null> = signal<string | null>(null);
  /** Workspace choices for the scoped header selector. Signal of the list input. */
  workspaceOptions: Signal<IHarnessWorkspaceOption[]> = signal<IHarnessWorkspaceOption[]>([]);
  /** Selected session id highlighted in the list. Signal of the list input. */
  activeSessionId: Signal<string | null> = signal<string | null>(null);
  /** Cap of local search results. Signal of the list input. */
  searchResultLimit: Signal<number> = signal(50);
  /** Render the orchestration pill; hidden by default. Signal of the list input. */
  showOrchestration: Signal<boolean> = signal(false);
  /** Whether the scoped header renders its search, refresh and new-session actions. Signal of the list input. */
  headerActions: Signal<boolean> = signal(true);
  /** Unique id of the list; the DOM ids of its controls start with it. Signal of the list input. */
  uid: Signal<string> = signal("");
  private outputs: IHarnessWorkspacesListOutputs | null = null;

  /** Registered workspaces loaded from the API. */
  readonly workspaces = signal<WorkspaceView[]>([]);
  /** The conversations read of each workspace, by its id or `SESSION_NO_WORKSPACE`; they stay while the page is open. */
  protected readonly pages = signal<ReadonlyMap<string, SessionPages>>(new Map());
  /** The open conversation, read alone while no page has it, so that the menu always shows where one is. */
  private readonly openRow = signal<IHarnessSessionListSession | null>(null);
  /** The conversations this list knows: the pages read, the pinned ones and the open one. Never all there are. */
  readonly sessions = computed<IHarnessSessionListSession[]>(() => {
    const open = this.openRow();
    const known = new Map<string, IHarnessSessionListSession>(open ? [[open.sessionId, open]] : []);
    for (const pages of this.pages().values()) {
      for (const row of [
        ...pages.rows(),
        ...pages.pinned(),
        ...pages.orchestrations(),
        ...pages.agents(),
      ])
        known.set(row.sessionId, row);
    }
    return [...known.values()];
  });
  /** What the search found in the server, or `null` until its answer. */
  private readonly found = signal<{ rows: readonly SessionSummary[]; total: number } | null>(null);
  /** Why the last search failed. */
  readonly searchError = signal<string | null>(null);
  /** Newest live state per session from the tab's notices, joined with the loaded workspace activity. */
  private readonly liveStatuses = signal<SessionLiveStates>({});
  /** Pinned session ids from the workspace baseline. */
  readonly pinnedSessionIds = signal<string[]>([]);
  /** Unread session ids from the workspace baseline. */
  readonly unreadSessionIds = signal<string[]>([]);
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
  /** What the menu shows below Pinned, kept in this browser. */
  readonly sidebarView = signal<HarnessSidebarView>(readSidebarView());
  /** Whether the Fixadas section is folded. */
  readonly foldedPinned = signal(false);
  /** Whether the Agents section is folded. */
  readonly foldedAgents = signal(false);
  /** Whether the Orchestrations section is folded. */
  readonly foldedOrchestrations = signal(false);
  /** The agents of the workspace with what each does now, in the order of the server. */
  readonly agents = signal<readonly AgentConversationRow[]>([]);
  /** Why the last read of the agents failed; the rows stay. */
  readonly agentsError = signal<string | null>(null);
  /** Rows of the menu that talks to one agent, in the order of the answer; a new room comes first, then the agents. */
  readonly agentItems = computed<readonly IHarnessMenuItem[]>(() => [
    { id: "new-room", icon: "users", label: "harness.sessionsList.room.new" },
    ...this.agents().map((agent, index) => ({
      id: agent.agentId,
      label: agent.name,
      literal: true,
      icon: "robot",
      ...(index === 0 ? { separatorBefore: true } : {}),
      ...(agent.paused
        ? { title: this.translate.instant("harness.sessionsList.agents.paused") }
        : agent.role
          ? { title: agent.role }
          : {}),
    })),
  ]);
  /** Whether the Sessões section is folded. */
  readonly foldedSessions = signal(false);
  /** Folded workspace group keys in all-workspaces mode. */
  readonly foldedGroups = signal<Set<string>>(new Set());
  /** Whether the scoped header workspace selector menu is open. */
  readonly workspaceMenuOpen = signal(false);
  /** Search text of the workspace selector menu. */
  readonly workspaceSearch = signal("");
  /** Archived session ids known to this tab, seeded from the descriptors and updated by archives. */
  readonly archivedSessionIds = signal<Set<string>>(new Set());
  /** Session whose row menu is open, or `null`. */
  readonly rowMenuSessionId = signal<string | null>(null);
  /** Pending stop-and-archive confirmation, or `null` when none is open. */
  readonly archiveDialog = signal<IHarnessSessionArchiveRequest | null>(null);
  /** Whether an archive or unarchive request is in flight. */
  readonly archiveBusy = signal(false);
  /** Last stop-and-archive failure shown inside the confirmation. */
  readonly archiveError = signal<string | null>(null);
  /** Pending rename question, or `null` when none is open. */
  readonly renameDialog = signal<IHarnessSessionRenameRequest | null>(null);
  /** Whether a rename request is in flight. */
  readonly renameBusy = signal(false);
  /** Last rename failure shown beside the field. */
  readonly renameError = signal<string | null>(null);
  /** Pending delete question, or `null` when none is open. */
  readonly deleteDialog = signal<IHarnessSessionDeleteRequest | null>(null);
  /** Whether a delete request is in flight. */
  readonly deleteBusy = signal(false);
  /** Last delete failure shown inside the question. */
  readonly deleteError = signal<string | null>(null);
  /** Last row focus requested after an action moved or removed a row; the list component applies it. */
  readonly rowFocus = signal<IHarnessRowFocusRequest | null>(null);
  /** Installed applications offered by Open in, with their icons. */
  private readonly openInApps = signal<readonly IConversationOpenInApp[]>([]);
  private openInClient: OpenInAppClient | null = null;
  private openInLoaded = false;
  private openInLoading: Promise<void> | null = null;
  private marksReadScheduled = false;
  /** Load generation: a newer load wins and an older answer is ignored. */
  private loadSeq = 0;
  /** Mutations received since the latest load started, replayed onto its answer. */
  private loadMutations: SessionListMutation[] | null = null;
  /** Workspace of the last load; another one is read when it is chosen. */
  private loadedScope?: string | null;
  /** The list changed: what is on screen is read again, once for all the changes that came together. */
  protected readonly changed = new Subject<void>();
  /** Per-session sequence: a read answer older than a newer notice is discarded. */
  private readonly sessionEpoch = new Map<string, number>();
  private readonly pendingReads = new Set<string>();
  private readonly readsInFlight = new Set<string>();
  private readonly dirtyReads = new Set<string>();
  private readFlushScheduled = false;
  /** Reader of the row after a row on the screen, given by the list component for focus. */
  private rowNeighbor: ((sessionId: string) => string | null) | null = null;
  /** Row after the one whose delete question is open, remembered when the question opens. */
  private deleteNeighbor: string | null = null;
  private forkInFlight = false;

  /** Whether the list runs in scoped single-workspace mode. */
  readonly scoped = computed(() => this.workspaceId() !== null);
  /** Whether the scoped header title renders as a workspace selector. */
  readonly canSwitchWorkspace = computed(
    () => this.scoped() && this.workspaceOptions().length > 1
  );
  /** DOM id of the scoped workspace selector menu. */
  readonly workspaceMenuId = computed(() => `${this.uid()}-workspace-menu`);
  /** Description shown inside the stop-and-archive confirmation. */
  readonly archiveDescription = computed(() => {
    const request = this.archiveDialog();
    if (!request) return "";
    return this.translate.instant(
      "harness.sessionsList.archive.confirm.description",
      { title: request.title }
    );
  });
  /** Localized lines of the work the stop-and-archive confirmation stops, in server family order. */
  readonly archiveActivityLines = computed(() => {
    const request = this.archiveDialog();
    return request ? this.activityLines(request.activity) : [];
  });
  /** Whether the workspace setting allows deleting a conversation for good. */
  readonly canDeleteConversations = computed(() => this.preferences?.workspace()?.deleteConversations === true);
  /** Description of the delete question, naming the conversation. */
  readonly deleteDescription = computed(() => {
    const request = this.deleteDialog();
    if (!request) return "";
    return this.translate.instant("harness.sessionsList.delete.confirm.description", { title: request.title });
  });
  /** Localized lines of the work the delete question says stops. */
  readonly deleteActivityLines = computed(() => {
    const request = this.deleteDialog();
    return request ? this.activityLines(request.activity) : [];
  });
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
  readonly groups = computed<IHarnessSessionGroup[]>(() => this.groupsOf(this.sessions()));
  /** The scoped group, or `null` in all-workspaces mode. */
  readonly scopedGroup = computed<IHarnessSessionGroup | null>(() =>
    this.scoped() ? (this.groups()[0] ?? null) : null
  );
  /** Display title of the scoped workspace. */
  readonly scopedTitle = computed(() => this.scopedGroup()?.title ?? "");
  /** Every visible row across all groups. */
  readonly allRows = computed<IHarnessSessionRow[]>(() =>
    this.groups().flatMap((group) => group.rows)
  );
  /** What the search found, the most recent first; `null` until the server answers. */
  readonly searchResults = computed<{ results: IHarnessSessionRow[]; hasMore: boolean } | null>(() => {
    const found = this.found();
    if (!found) return null;
    const results = this.groupsOf([...found.rows])
      .flatMap((group) => group.rows)
      .sort(compareRowsByRecency);
    return { results, hasMore: found.total > found.rows.length };
  });
  /** Changes what the menu shows below Pinned and keeps the choice. */
  toggleSidebarView(): void {
    const view: HarnessSidebarView = this.sidebarView() === "files" ? "sessions" : "files";
    this.sidebarView.set(view);
    try {
      localStorage.setItem(SIDEBAR_VIEW_KEY, view);
    } catch {
      // No storage: the choice holds for this page only.
    }
  }

  /** Whether a search query is active. */
  readonly searching = computed(() => this.query().length > 0);
  /** Search toggle disabled when no session is available. */
  readonly searchDisabled = computed(() => this.allRows().length === 0);
  /** Uid-derived id of the inline search input. */
  readonly searchInputId = computed(() => `${this.uid()}-search`);

  constructor() {
    // The preferences service needs its API token; a list mounted by a host without it keeps
    // Delete off instead of failing to build.
    try {
      this.preferences = inject(HarnessPreferencesService, { optional: true });
    } catch {
      this.preferences = null;
    }
    try {
      this.updates = inject(HARNESS_UPDATES, { optional: true });
    } catch {
      this.updates = null;
    }
    effect(() => {
      const scope = this.workspaceId();
      untracked(() => {
        this.closeSearch();
        this.workspaceMenuOpen.set(false);
        this.rowMenuSessionId.set(null);
        // The first read waits for the inputs of the list; what was read of a workspace shows while it is read again.
        if (this.loadedScope !== scope) this.load(false);
        this.watchAgents(scope);
      });
    });
    effect(() => {
      const active = this.activeSessionId();
      const known = this.loading() || !active || [...this.pages().values()].some((pages) => pages.has(active));
      untracked(() => {
        if (known) this.openRow.update((row) => (active && row?.sessionId === active ? row : null));
        else if (this.openRow()?.sessionId !== active) this.readOpen(active);
      });
    });
    toObservable(this.query)
      .pipe(
        debounceTime(250),
        switchMap((search) => (search ? this.find(search) : of(null))),
        takeUntilDestroyed()
      )
      .subscribe((found) => this.found.set(found));
    // Not at each notice: a delete of many tells each one.
    this.changed.pipe(auditTime(300), takeUntilDestroyed()).subscribe(() => this.readAgain());
    const offNotice = this.notices?.onNotice((notice) => this.applyNotice(notice));
    const offConnected = this.notices?.onConnected(() => this.load(false));
    this.destroyRef.onDestroy(() => {
      offNotice?.();
      offConnected?.();
      this.agentsObservation?.();
      this.agentsObservation = null;
      this.approvals.release();
    });
  }

  /**
   * @description Gives the store the reader of the row that follows another one on the screen, for focus.
   * @param {function} reader - returns the session id of the next row in the list on screen, or `null`.
   * @return {void}
   */
  setRowNeighbor(reader: (sessionId: string) => string | null): void {
    this.rowNeighbor = reader;
  }

  /**
   * @description Gives the store the signals of the inputs and the outputs of its list.
   * @summary Called once by the list when it is created; the store reads the very signals of the
   * inputs (no copy) and emits the outputs of the list through the emitters.
   * @param {IHarnessWorkspacesListScope} scope - the signals of the list inputs.
   * @param {IHarnessWorkspacesListOutputs} outputs - the outputs of the list.
   * @return {void}
   */
  connect(scope: IHarnessWorkspacesListScope, outputs: IHarnessWorkspacesListOutputs): void {
    this.workspaceId = scope.workspaceId;
    this.workspaceOptions = scope.workspaceOptions;
    this.activeSessionId = scope.activeSessionId;
    this.searchResultLimit = scope.searchResultLimit;
    this.showOrchestration = scope.showOrchestration;
    this.headerActions = scope.headerActions;
    this.uid = scope.uid;
    this.outputs = outputs;
  }

  /** The groups of some conversations, with the workspaces, marks and states of the moment. */
  private groupsOf(sessions: IHarnessSessionListSession[]): IHarnessSessionGroup[] {
    const groups = deriveGroups({
      workspaces: this.workspaces(),
      sessions,
      workspaceId: this.workspaceId(),
      pinnedSessionIds: this.pinnedSessionIds(),
      unreadSessionIds: this.unreadSessionIds(),
      archivedSessionIds: [...this.archivedSessionIds()],
      liveStatuses: this.liveStatuses(),
      orderBy: "updated",
    });
    const byId = new Map(this.agents().map((agent) => [agent.agentId, agent]));
    if (!byId.size) return groups;
    return groups.map((group) => ({
      ...group,
      agentRows: group.agentRows.map((row) => {
        const agent = row.agentId ? byId.get(row.agentId) : undefined;
        if (!agent) return row;
        const title = agent.name || row.title;
        return {
          ...row,
          title,
          blank: title.trim().length === 0,
          agent: {
            state: agent.state,
            ...(agent.on ? { on: agent.on } : {}),
            ...(agent.paused ? { paused: agent.paused } : {}),
          },
        };
      }),
    }));
  }

  /**
   * Follows the agents of a workspace and reads them once when it is chosen.
   * @summary Observes the new workspace before leaving the old one, and stops on destroy.
   * @param {string|null} scope - workspace of the list, or `null` when it lists all of them.
   * @return {void}
   */
  private watchAgents(scope: string | null): void {
    const workspace = scope && scope.length ? scope : null;
    if (workspace === this.agentsWorkspace && (this.agentsObservation || !this.updates)) return;
    const previous = this.agentsObservation;
    this.agentsObservation = null;
    this.agentsWorkspace = workspace;
    this.agentsTurn += 1;
    this.agents.set([]);
    this.agentsError.set(null);
    if (!workspace) {
      previous?.();
      return;
    }
    let first = true;
    const stop = this.updates?.observe(AGENT_CONVERSATION_UPDATES, workspace, () => {
      if (first) {
        first = false;
        return;
      }
      if (this.agentsWorkspace === workspace) this.loadAgents();
    });
    this.agentsObservation = stop ?? null;
    previous?.();
    this.loadAgents();
  }

  /**
   * @description Read the agents of the workspace and what each does now
   * @summary An older answer never replaces a newer one; a failure keeps the rows and sets `agentsError`.
   * @return {void}
   * @method
   */
  loadAgents(): void {
    const scope = this.workspaceId();
    if (!scope) return;
    const turn = ++this.agentsTurn;
    this.api
      .agentConversations(scope)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (rows) => {
          if (turn !== this.agentsTurn || this.workspaceId() !== scope) return;
          this.agents.set(Array.isArray(rows) ? rows : []);
          this.agentsError.set(null);
        },
        error: (error: unknown) => {
          if (turn !== this.agentsTurn || this.workspaceId() !== scope) return;
          this.agentsError.set(harnessErrorMessage(error));
        },
      });
  }

  /**
   * @description Open the main conversation of an agent in the workspace of the list
   * @summary A `401` opens the approval question and repeats the request after the secret; cancel leaves
   * everything as it was. Another failure raises a toast. On success the conversation is selected and the list refreshed.
   * @param {string} agentId - agent to talk to.
   * @return {void}
   * @method
   */
  talkTo(agentId: string): void {
    const workspaceId = this.workspaceId();
    if (!workspaceId) return;
    const headers = this.approvals.headers();
    const request =
      headers.pin || headers.token
        ? this.api.openAgentConversation({ agentId, workspaceId }, headers)
        : this.api.openAgentConversation({ agentId, workspaceId });
    request.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (session) => {
        if (this.workspaceId() !== workspaceId) return;
        const sessionId = session?.sessionId;
        if (!sessionId) return;
        this.outputs?.sessionSelected.emit({ sessionId, workspaceId });
        this.refresh();
      },
      error: (error: unknown) => {
        void this.approvals
          .request(error, () => firstValueFrom(this.api.approvalAccess()), () => this.talkTo(agentId))
          .then((asked) => {
            if (!asked) void getNgxToast().error(harnessErrorMessage(error));
          });
      },
    });
  }

  /**
   * @description Open an empty room in the workspace of the list
   * @summary A `401` opens the approval question and repeats the request after the secret; cancel leaves
   * everything as it was. Another failure raises a toast. On success the room is selected and the list refreshed.
   * @return {void}
   * @method
   */
  newRoom(): void {
    const workspaceId = this.workspaceId();
    if (!workspaceId) return;
    const headers = this.approvals.headers();
    const request =
      headers.pin || headers.token
        ? this.api.createRoom({ workspaceId }, headers)
        : this.api.createRoom({ workspaceId });
    request.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (session) => {
        if (this.workspaceId() !== workspaceId) return;
        const sessionId = session?.sessionId;
        if (!sessionId) return;
        this.outputs?.sessionSelected.emit({ sessionId, workspaceId });
        this.refresh();
      },
      error: (error: unknown) => {
        void this.approvals
          .request(error, () => firstValueFrom(this.api.approvalAccess()), () => this.newRoom())
          .then((asked) => {
            if (!asked) void getNgxToast().error(harnessErrorMessage(error));
          });
      },
    });
  }

  /**
   * @description Change the agents of a room and who answers when nobody is named
   * @summary A `401` opens the approval question and repeats the request after the secret; cancel leaves
   * everything as it was. Another failure raises a toast. On success the list is refreshed.
   * @param {IHarnessSessionRow} row - the room to change.
   * @param {{ add?: string[]; remove?: string[]; lead?: string | null }} patch - agents to add and take out, and the lead.
   * @return {void}
   * @method
   */
  updateRoom(
    row: IHarnessSessionRow,
    patch: { add?: string[]; remove?: string[]; lead?: string | null }
  ): void {
    const workspaceId = this.workspaceId();
    const headers = this.approvals.headers();
    const request =
      headers.pin || headers.token
        ? this.api.updateRoom(row.sessionId, patch, headers)
        : this.api.updateRoom(row.sessionId, patch);
    request.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => {
        if (this.workspaceId() !== workspaceId) return;
        this.refresh();
      },
      error: (error: unknown) => {
        void this.approvals
          .request(error, () => firstValueFrom(this.api.approvalAccess()), () => this.updateRoom(row, patch))
          .then((asked) => {
            if (!asked) void getNgxToast().error(harnessErrorMessage(error));
          });
      },
    });
  }

  /** Sends the typed secret of the agents approval question and repeats the refused action. */
  submitAgentsApproval(typed: string): void {
    this.approvals.submit(typed);
  }

  /** Closes the agents approval question without repeating the action. */
  cancelAgentsApproval(): void {
    this.approvals.cancel();
  }

  /** Asks the server for one page of a workspace. */
  protected readPage(workspace: string, query: ISessionPageQuery): Observable<SessionPageAnswer> {
    return this.api.sessionsPage({ ...query, workspace });
  }

  /** The conversations read of a workspace; made the first time it is asked. */
  protected pagesOf(workspace: string): SessionPages {
    const known = this.pages().get(workspace);
    if (known) return known;
    const pages = new SessionPages((query) => this.readPage(workspace, query), this.destroyRef);
    this.pages.update((all) => new Map(all).set(workspace, pages));
    return pages;
  }

  /** The conversations read of a group, or nothing before its first read. */
  pagesFor(group: IHarnessSessionGroup): SessionPages | undefined {
    return this.pages().get(group.workspaceId ?? SESSION_NO_WORKSPACE);
  }

  /** A conversation as it was read, by the list or by the search. */
  sessionOf(sessionId: string): IHarnessSessionListSession | undefined {
    return [...this.sessions(), ...(this.found()?.rows ?? [])].find((row) => row.sessionId === sessionId);
  }

  /** Reads again what is on screen; the other workspaces are read when they are chosen. */
  protected readAgain(): void {
    const scope = this.workspaceId();
    for (const [workspace, pages] of this.pages()) {
      if (pages.loaded() && (scope === null || workspace === scope)) pages.reload();
    }
  }

  /** Reads the open conversation when no page has it; one that is archived, of another workspace or new is not shown. */
  private readOpen(sessionId: string): void {
    const scope = this.workspaceId();
    this.api
      .session(sessionId)
      .pipe(catchError(() => of(null)), takeUntilDestroyed(this.destroyRef))
      .subscribe((session) => {
        if (!session || this.activeSessionId() !== sessionId || this.workspaceId() !== scope) return;
        const accounted = this.workspaces().some(
          (workspace) => workspace.workspaceId === scope && workspace.sessionIds?.includes(sessionId)
        );
        if (scope === null || session.workspaceId === scope || accounted) this.openRow.set(session);
      });
  }

  /** Asks the server for the conversations whose title has a text, in the workspace of the list. */
  private find(search: string): Observable<{ rows: readonly SessionSummary[]; total: number } | null> {
    this.searchError.set(null);
    return this.api
      .sessionsPage({ page: 1, limit: this.searchResultLimit(), search, workspace: this.workspaceId() ?? undefined })
      .pipe(
        catchError((error: unknown) => {
          this.searchError.set(harnessErrorMessage(error));
          return of({ rows: [], total: 0 });
        })
      );
  }

  /**
   * @description Patch the list from one short notice
   * @summary A live notice changes the row's marks, a removed
   * session leaves the list, and a created or renamed one is read alone so only
   * that line changes; the whole list is never reloaded for one notice. Reads
   * are coalesced per session and a read older than a newer notice is dropped.
   * @param {HarnessNotice} notice - the notice of the tab.
   * @return {void}
   * @method
   */
  private applyNotice(notice: HarnessNotice): void {
    if (notice.type === "session-live") {
      this.liveStatuses.update((current) => applyLiveNotice(current, notice));
      return;
    }
    if (notice.type === "session-marks") {
      this.scheduleMarksRead();
      return;
    }
    if (notice.type === "session-removed") {
      const sessionId = notice.sessionId;
      this.sessionEpoch.set(sessionId, (this.sessionEpoch.get(sessionId) ?? 0) + 1);
      this.pendingReads.delete(sessionId);
      this.dirtyReads.delete(sessionId);
      this.commit({ kind: "archive", sessionId });
      return;
    }
    if (notice.type === "session-deleted") {
      const sessionId = notice.sessionId;
      this.sessionEpoch.set(sessionId, (this.sessionEpoch.get(sessionId) ?? 0) + 1);
      this.pendingReads.delete(sessionId);
      this.dirtyReads.delete(sessionId);
      this.commit({ kind: "delete", sessionId });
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
    }
  }

  /** Apply one mutation to the current signals and log it for a load in flight. */
  protected commit(mutation: SessionListMutation): void {
    this.applyMutation(mutation);
    if (this.loadMutations) this.loadMutations.push(mutation);
    else if (mutation.kind !== "restore") this.changed.next();
  }

  /** Apply one mutation to the current list signals. */
  private applyMutation(mutation: SessionListMutation): void {
    switch (mutation.kind) {
      case "archive":
        this.archivedSessionIds.update((current) =>
          mergeArchivedSessionIds(current, [mutation.sessionId])
        );
        this.dropRow(mutation.sessionId);
        return;
      case "delete":
        this.dropRow(mutation.sessionId);
        this.archivedSessionIds.update((current) => {
          if (!current.has(mutation.sessionId)) return current;
          const next = new Set(current);
          next.delete(mutation.sessionId);
          return next;
        });
        this.pinnedSessionIds.update((ids) => ids.filter((id) => id !== mutation.sessionId));
        this.unreadSessionIds.update((ids) => ids.filter((id) => id !== mutation.sessionId));
        if (this.rowMenuSessionId() === mutation.sessionId) this.rowMenuSessionId.set(null);
        if (this.archiveDialog()?.sessionId === mutation.sessionId) {
          this.archiveDialog.set(null);
          this.archiveError.set(null);
        }
        if (this.renameDialog()?.sessionId === mutation.sessionId) {
          this.renameDialog.set(null);
          this.renameError.set(null);
        }
        if (this.deleteDialog()?.sessionId === mutation.sessionId) {
          this.deleteDialog.set(null);
          this.deleteError.set(null);
          this.deleteNeighbor = null;
        }
        return;
      case "marks":
        this.pinnedSessionIds.set([...mutation.pinnedSessionIds]);
        this.unreadSessionIds.set([...mutation.unreadSessionIds]);
        return;
      case "upsert":
        this.putRow(mutation.row);
        return;
      case "restore":
        this.archivedSessionIds.update((current) =>
          withoutArchivedSessionId(current, mutation.sessionId)
        );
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

  /** Takes a conversation out of the rows read. */
  private dropRow(sessionId: string): void {
    for (const pages of this.pages().values()) pages.remove(sessionId);
    if (this.openRow()?.sessionId === sessionId) this.openRow.set(null);
  }

  /** Changes a row that was read, or puts a new one in the list of its workspace. */
  protected putRow(row: IHarnessSessionListSession): void {
    if (this.openRow()?.sessionId === row.sessionId) this.openRow.update((open) => ({ ...open, ...row }));
    const holder = [...this.pages().values()].find((pages) => pages.has(row.sessionId));
    const own = holder ?? this.pages().get(row.workspaceId || SESSION_NO_WORKSPACE);
    if (holder || !DELEGATED_SESSION_ORIGINS.has(row.origin ?? "")) own?.put(row);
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
    const settled = (): void => {
      this.readsInFlight.delete(sessionId);
      if (this.dirtyReads.delete(sessionId)) {
        this.pendingReads.add(sessionId);
        this.scheduleReadFlush();
      }
    };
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
        error: settled,
        complete: settled,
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
   * @description Close the workspace selector menu and emit the chosen workspace.
   * @param {IHarnessWorkspaceOption} option - chosen workspace option.
   * @return {void}
   * @method
   */
  handleSelectWorkspaceOption(option: IHarnessWorkspaceOption): void {
    this.workspaceMenuOpen.set(false);
    if (option.workspaceId)
      this.outputs?.workspaceSelected.emit({ workspaceId: option.workspaceId });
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
   * @description Toggle the Agents section fold.
   * @return {void}
   * @method
   */
  handleToggleAgents(): void {
    this.foldedAgents.update((folded) => !folded);
  }

  /**
   * @description Toggle the Orchestrations section fold.
   * @return {void}
   * @method
   */
  handleToggleOrchestrations(): void {
    this.foldedOrchestrations.update((folded) => !folded);
  }

  /** Whether the board plugin is active, so the orchestration link and button may show. */
  readonly orchestrationOn = computed(() => isPluginActive("board"));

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
      this.outputs?.workspaceSelected.emit({ workspaceId: group.workspaceId });
  }

  /**
   * @description "Show more" of one group: the next conversations now, and from there the scroll asks for the others.
   * @summary It stays so while the page is open. The button leaves, so the focus goes to the last row there was.
   * @param {IHarnessSessionGroup} group - the group.
   * @return {void}
   * @method
   */
  handleShowMore(group: IHarnessSessionGroup): void {
    const last = this.sessionRowsFor(group).at(-1)?.sessionId;
    this.pagesFor(group)?.showMore();
    if (last) this.requestRowFocus(last, null);
  }

  /**
   * @description Emit selection for a session row or search result.
   * @param {IHarnessSessionRow} row - the selected row.
   * @return {void}
   * @method
   */
  handleSelectSession(row: IHarnessSessionRow, event?: Event & { altKey?: boolean }): void {
    this.rowMenuSessionId.set(null);
    if (event?.altKey) {
      this.outputs?.sessionSplit?.emit({
        sessionId: row.sessionId,
        ...(row.workspaceId ? { workspaceId: row.workspaceId } : {}),
      });
      return;
    }
    this.outputs?.sessionSelected.emit({
      sessionId: row.sessionId,
      ...(row.workspaceId ? { workspaceId: row.workspaceId } : {}),
    });
  }

  /**
   * @description Toggle the row menu of one session row.
   * @param {IHarnessSessionRow} row - the row whose menu opens or closes.
   * @return {void}
   * @method
   */
  handleToggleRowMenu(row: IHarnessSessionRow): void {
    if (row.blank) return;
    const opening = this.rowMenuSessionId() !== row.sessionId;
    this.rowMenuSessionId.set(opening ? row.sessionId : null);
    if (opening) void this.loadOpenInApps();
  }

  /** Close the row menu. */
  closeRowMenu(): void {
    this.rowMenuSessionId.set(null);
  }

  /**
   * @description Rows of the menu of one session row.
   * @summary The rows come from `conversation-menu`, the one function where they are added; Delete
   * appears only while the workspace setting allows it and the applications of Open in only while
   * the open-in-app plugin is active.
   * @param {IHarnessSessionRow} row - the row the menu belongs to.
   * @return {readonly IHarnessListMenuItem[]} the rows, in menu order.
   */
  conversationMenu(row: IHarnessSessionRow): readonly IHarnessListMenuItem[] {
    const agentById = new Map(this.agents().map((agent) => [agent.agentId, agent]));
    const roomAgents = row.room
      ? row.room.members.map((id) => {
          const agent = agentById.get(id);
          return agent ? { id, name: agent.name, gone: false } : { id, name: id, gone: true };
        })
      : undefined;
    return conversationMenu(
      row,
      {
        archive: (target) => this.handleArchiveSession(target),
        pin: (target) => this.handlePinSession(target),
        unpin: (target) => this.handleUnpinSession(target),
        markUnread: (target) => this.handleMarkUnread(target),
        markRead: (target) => this.handleMarkRead(target),
        rename: (target) => this.handleRenameSession(target),
        fork: (target) => this.handleForkSession(target),
        export: (target) => this.handleExportSession(target),
        delete: (target) => this.handleDeleteSession(target),
        newWindow: (target) => this.openNewWindow(target),
        split: (target) => {
          this.closeRowMenu();
          this.outputs?.sessionSplit?.emit({
            sessionId: target.sessionId,
            ...(target.workspaceId ? { workspaceId: target.workspaceId } : {}),
          });
        },
        openInApp: (target, app) => this.launchOpenInApp(target, app),
        takeOut: (target, agentId) => this.updateRoom(target, { remove: [agentId] }),
        chooseLead: (target, agentId) => this.updateRoom(target, { lead: agentId }),
      },
      {
        canDelete: this.canDeleteConversations(),
        openInApps: isPluginActive("open-in-app") ? this.openInApps() : [],
        desktop: isDesktopApplication(),
        ...(roomAgents ? { roomAgents } : {}),
        roomAgentsError: this.agentsError() !== null,
      }
    );
  }

  /** Runs the chosen row; the menu already asked to close. */
  handleMenuItem(item: IHarnessMenuItem): void {
    void (item as IHarnessListMenuItem).run?.();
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
    this.closeRowMenu();
    if (this.archiveBusy() || row.archived) return;
    const sessionId = row.sessionId;
    this.archiveBusy.set(true);
    this.archiveError.set(null);
    this.api
      .archiveWorkspaceSession(sessionId, { stopActivity: false })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (value) => {
          this.archiveBusy.set(false);
          this.applyArchived(sessionId, value?.archivedSessionIds);
        },
        error: (error: unknown) => {
          this.archiveBusy.set(false);
          if (isActiveArchiveConflict(error)) {
            this.archiveError.set(null);
            this.archiveDialog.set({
              sessionId,
              title: this.rowTitle(row),
              activity:
                archiveActivityFromError(error) ?? this.descriptorActivity(sessionId),
            });
            return;
          }
          void getNgxToast().error(harnessErrorMessage(error));
        },
      });
  }

  /**
   * @description Confirms stopping the running work and archiving the session.
   * @summary Sends `stopActivity` for the pending confirmation. On success the
   * dialog closes and the list updates; a failure stays inside the dialog.
   * @return {void}
   * @method
   */
  confirmArchiveDialog(): void {
    const request = this.archiveDialog();
    if (!request || this.archiveBusy()) return;
    this.archiveBusy.set(true);
    this.archiveError.set(null);
    this.api
      .archiveWorkspaceSession(request.sessionId, { stopActivity: true })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (value) => {
          this.archiveBusy.set(false);
          this.archiveDialog.set(null);
          this.applyArchived(request.sessionId, value?.archivedSessionIds);
        },
        error: (error: unknown) => {
          this.archiveBusy.set(false);
          this.archiveError.set(harnessErrorMessage(error));
        },
      });
  }

  /**
   * @description Dismiss the pending stop-and-archive confirmation.
   * @return {void}
   * @method
   */
  dismissArchiveDialog(): void {
    if (this.archiveBusy()) return;
    this.archiveDialog.set(null);
    this.archiveError.set(null);
  }

  /**
   * @description Restore an archived session, from Settings > Archived conversations.
   * @param {IHarnessSessionRow} row - the archived row to restore.
   * @return {void}
   * @method
   */
  handleUnarchiveSession(row: IHarnessSessionRow): void {
    this.closeRowMenu();
    if (this.archiveBusy() || !row.archived) return;
    const sessionId = row.sessionId;
    this.archiveBusy.set(true);
    this.api
      .unarchiveWorkspaceSession(sessionId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (value) => {
          this.archiveBusy.set(false);
          const next = this.rowNeighbor?.(sessionId) ?? null;
          this.commit({ kind: "restore", sessionId });
          if (Array.isArray(value?.archivedSessionIds)) {
            this.archivedSessionIds.set(
              new Set(
                value.archivedSessionIds.filter(
                  (id): id is string => typeof id === "string" && id.length > 0
                )
              )
            );
          }
          this.outputs?.sessionUnarchived.emit({ sessionId });
          this.requestRowFocus(sessionId, next);
        },
        error: (error: unknown) => {
          this.archiveBusy.set(false);
          void getNgxToast().error(harnessErrorMessage(error));
        },
      });
  }

  /**
   * @description Pin one conversation from its row menu.
   * @summary The list changes at once; the server's pinned set replaces it when it answers and
   * a refusal puts the previous set back with a toast.
   * @param {IHarnessSessionRow} row - the conversation to pin.
   * @return {void}
   * @method
   */
  handlePinSession(row: IHarnessSessionRow): void {
    this.changePin(row, true);
  }

  /**
   * @description Unpin one conversation from its row menu.
   * @param {IHarnessSessionRow} row - the conversation to unpin.
   * @return {void}
   * @method
   */
  handleUnpinSession(row: IHarnessSessionRow): void {
    this.changePin(row, false);
  }

  /** Marks one conversation as unread from its row menu; the list changes at once. */
  handleMarkUnread(row: IHarnessSessionRow): void {
    this.changeUnread(row, true);
  }

  /** Marks one conversation as read from its row menu; the list changes at once. */
  handleMarkRead(row: IHarnessSessionRow): void {
    this.changeUnread(row, false);
  }

  private changePin(row: IHarnessSessionRow, pin: boolean): void {
    this.closeRowMenu();
    if (row.archived) return;
    const current = this.pinnedSessionIds();
    const had = current.includes(row.sessionId);
    const next = pin
      ? [row.sessionId, ...current.filter((id) => id !== row.sessionId)]
      : current.filter((id) => id !== row.sessionId);
    this.commitMarks({ pinnedSessionIds: next, unreadSessionIds: this.unreadSessionIds() });
    this.requestRowFocus(row.sessionId);
    (pin ? this.api.pinSession(row.sessionId) : this.api.unpinSession(row.sessionId))
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (value) => {
          this.commitMarks({
            pinnedSessionIds: stringIds(value?.pinnedSessionIds, next),
            unreadSessionIds: this.unreadSessionIds(),
          });
        },
        error: (error: unknown) => {
          this.undoMark("pinnedSessionIds", row.sessionId, had);
          this.requestRowFocus(row.sessionId);
          void getNgxToast().error(harnessErrorMessage(error));
        },
      });
  }

  private changeUnread(row: IHarnessSessionRow, unread: boolean): void {
    this.closeRowMenu();
    if (row.archived) return;
    const current = this.unreadSessionIds();
    const had = current.includes(row.sessionId);
    const next = unread
      ? [row.sessionId, ...current.filter((id) => id !== row.sessionId)]
      : current.filter((id) => id !== row.sessionId);
    this.commitMarks({ pinnedSessionIds: this.pinnedSessionIds(), unreadSessionIds: next });
    (unread ? this.api.markSessionUnread(row.sessionId) : this.api.markSessionRead(row.sessionId))
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (value) => {
          this.commitMarks({
            pinnedSessionIds: this.pinnedSessionIds(),
            unreadSessionIds: stringIds(value?.unreadSessionIds, next),
          });
        },
        error: (error: unknown) => {
          this.undoMark("unreadSessionIds", row.sessionId, had);
          void getNgxToast().error(harnessErrorMessage(error));
        },
      });
  }

  /** Undoes only the conversation of a refused mark on the present set, keeping the others. */
  private undoMark(
    kind: "pinnedSessionIds" | "unreadSessionIds",
    sessionId: string,
    wasMarked: boolean
  ): void {
    const restore = (ids: string[]): string[] => {
      const rest = ids.filter((id) => id !== sessionId);
      return wasMarked ? [sessionId, ...rest] : rest;
    };
    if (kind === "pinnedSessionIds") {
      this.commitMarks({
        pinnedSessionIds: restore(this.pinnedSessionIds()),
        unreadSessionIds: this.unreadSessionIds(),
      });
    } else {
      this.commitMarks({
        pinnedSessionIds: this.pinnedSessionIds(),
        unreadSessionIds: restore(this.unreadSessionIds()),
      });
    }
  }

  /** Applies a mark change now and replays it onto a load in flight. */
  private commitMarks(marks: { pinnedSessionIds: string[]; unreadSessionIds: string[] }): void {
    this.commit({ kind: "marks", ...marks });
  }

  /**
   * @description Open the rename question of one conversation.
   * @param {IHarnessSessionRow} row - the conversation to rename.
   * @return {void}
   * @method
   */
  handleRenameSession(row: IHarnessSessionRow): void {
    this.closeRowMenu();
    if (this.renameBusy()) return;
    this.renameError.set(null);
    this.renameDialog.set({ sessionId: row.sessionId, title: row.title });
  }

  /**
   * @description Save the title typed in the rename question.
   * @summary The server cleans and cuts the title; its kept title replaces the row. A refusal
   * stays in the question beside the field.
   * @param {string} title - the title typed by the person.
   * @return {void}
   * @method
   */
  confirmRenameDialog(title: string): void {
    const request = this.renameDialog();
    if (!request || this.renameBusy()) return;
    this.renameBusy.set(true);
    this.renameError.set(null);
    this.api
      .renameSession(request.sessionId, title)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (value) => {
          this.renameBusy.set(false);
          const kept = typeof value?.title === "string" ? value.title : title;
          this.renameDialog.set(null);
          const existing = this.sessions().find((entry) => entry.sessionId === request.sessionId);
          if (existing) this.commit({ kind: "upsert", row: { ...existing, title: kept } });
        },
        error: (error: unknown) => {
          this.renameBusy.set(false);
          this.renameError.set(harnessErrorMessage(error));
        },
      });
  }

  /**
   * @description Dismiss the pending rename question.
   * @return {void}
   * @method
   */
  dismissRenameDialog(): void {
    if (this.renameBusy()) return;
    this.renameDialog.set(null);
    this.renameError.set(null);
  }

  /**
   * @description Fork one conversation after its last finished turn and open the fork.
   * @summary The child is opened through the page as choosing a row does (`sessionSelected`);
   * a failure raises a toast.
   * @param {IHarnessSessionRow} row - the source conversation.
   * @return {void}
   * @method
   */
  handleForkSession(row: IHarnessSessionRow): void {
    this.closeRowMenu();
    if (row.archived || this.forkInFlight) return;
    this.forkInFlight = true;
    const reading = this.activeSessionId();
    const workspace = this.workspaceId();
    this.api
      .forkSession(row.sessionId)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => {
          this.forkInFlight = false;
        })
      )
      .subscribe({
        next: (value) => {
          if (this.activeSessionId() !== reading || this.workspaceId() !== workspace) return;
          const child = value?.sessionId;
          if (!child) {
            void getNgxToast().error(this.translate.instant("harness.sessionsList.session.forkFailed"));
            return;
          }
          this.outputs?.sessionSelected.emit({
            sessionId: child,
            ...(row.workspaceId ? { workspaceId: row.workspaceId } : {}),
          });
        },
        error: (error: unknown) => {
          void getNgxToast().error(harnessErrorMessage(error));
        },
      });
  }

  /**
   * @description Export one conversation through the workspace API export function.
   * @summary Both this row and the `/export` command call the one function given by
   * `HARNESS_WORKSPACE_API`; a failure raises a toast.
   * @param {IHarnessSessionRow} row - the conversation to export.
   * @return {void}
   * @method
   */
  handleExportSession(row: IHarnessSessionRow): void {
    this.closeRowMenu();
    if (typeof this.workspaceApi?.exportSession !== "function") return;
    void this.workspaceApi.exportSession(row.sessionId).catch((error) => {
      void getNgxToast().error(harnessErrorMessage(error));
    });
  }

  /**
   * @description Open the delete question of one conversation.
   * @summary Offered only while `deleteConversations` is on; the question opens with what the
   * workspace descriptor already knows runs for the conversation and sends the first press
   * without `stopActivity`.
   * @param {IHarnessSessionRow} row - the conversation to delete.
   * @return {void}
   * @method
   */
  handleDeleteSession(row: IHarnessSessionRow): void {
    this.closeRowMenu();
    if (!this.canDeleteConversations() || this.deleteBusy() || this.deleteDialog() !== null) return;
    this.deleteError.set(null);
    this.deleteNeighbor = this.rowNeighbor?.(row.sessionId) ?? null;
    this.deleteDialog.set({
      sessionId: row.sessionId,
      title: this.rowTitle(row),
      activity: this.descriptorActivity(row.sessionId),
      stopActivity: false,
    });
  }

  /**
   * @description Confirm the pending delete question.
   * @summary The first press sends no `stopActivity`; a `409` keeps the question open with the
   * activity the server reported and the next press sends `stopActivity: true`. A success, or a
   * `404` that says the conversation is already gone, removes the conversation (and what it
   * delegated) from the list for good.
   * @return {void}
   * @method
   */
  confirmDeleteDialog(): void {
    const request = this.deleteDialog();
    if (!request || this.deleteBusy()) return;
    this.deleteBusy.set(true);
    this.deleteError.set(null);
    this.api
      .deleteSession(request.sessionId, { stopActivity: request.stopActivity })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (value) => {
          this.deleteBusy.set(false);
          this.deleteDialog.set(null);
          this.applyDeleted(request.sessionId, value?.removed);
        },
        error: (error: unknown) => {
          this.deleteBusy.set(false);
          if (isActiveArchiveConflict(error)) {
            this.deleteDialog.set({
              ...request,
              activity: archiveActivityFromError(error) ?? this.descriptorActivity(request.sessionId),
              stopActivity: true,
            });
            this.deleteError.set(this.translate.instant("harness.sessionsList.delete.confirm.running"));
            return;
          }
          if (isNotFoundError(error)) {
            this.deleteDialog.set(null);
            this.deleteError.set(null);
            this.applyDeleted(request.sessionId);
            return;
          }
          this.deleteError.set(harnessErrorMessage(error));
        },
      });
  }

  /**
   * @description Dismiss the pending delete question.
   * @return {void}
   * @method
   */
  dismissDeleteDialog(): void {
    if (this.deleteBusy()) return;
    this.deleteDialog.set(null);
    this.deleteError.set(null);
    this.deleteNeighbor = null;
  }

  /** Removes each deleted conversation from the list, tells the host and moves the focus on. */
  protected applyDeleted(sessionId: string, removed?: readonly unknown[]): void {
    const next = this.deleteNeighbor;
    this.deleteNeighbor = null;
    const ids = new Set<string>([sessionId, ...stringIds(removed, [])]);
    for (const id of ids) {
      this.commit({ kind: "delete", sessionId: id });
      forgetRightPanelSession(id);
      this.outputs?.sessionDeleted?.emit({ sessionId: id });
    }
    this.requestRowFocus(sessionId, next);
  }

  /**
   * @description Asks the list to focus the row of a moved conversation, or the row after it, or the section
   * @param {string} sessionId - conversation whose row is tried first.
   * @param {string|null} [nextSessionId] - row after it on the screen, or `null`.
   * @return {void}
   * @method
   */
  requestRowFocus(sessionId: string, nextSessionId?: string | null): void {
    if (!sessionId) return;
    const next =
      nextSessionId === undefined ? (this.rowNeighbor?.(sessionId) ?? null) : nextSessionId;
    this.rowFocus.set({ sessionId, nextSessionId: next });
  }

  /** Opens the conversation in another window at its workspace address. */
  private openNewWindow(row: IHarnessSessionRow): void {
    this.closeRowMenu();
    const workspaceId = row.workspaceId ?? this.workspaceId() ?? undefined;
    if (!workspaceId) {
      void getNgxToast().error(this.translate.instant("harness.sessionsList.session.noWorkspace"));
      return;
    }
    const tree = this.router?.createUrlTree(["/workspace", workspaceId], {
      queryParams: { sessionId: row.sessionId },
    });
    const url =
      tree && this.router
        ? this.router.serializeUrl(tree)
        : `/workspace/${encodeURIComponent(workspaceId)}?sessionId=${encodeURIComponent(row.sessionId)}`;
    if (typeof window !== "undefined") window.open(url, "_blank", "noopener");
  }

  /** The client that lists and launches the applications of this computer. */
  private openInClientInstance(): OpenInAppClient {
    this.openInClient ??= new OpenInAppClient(this.apiBase, { token: this.apiToken?.(), reads: this.reads });
    return this.openInClient;
  }

  /** Asks the computer for its applications once, when a menu opens for the first time. */
  private loadOpenInApps(): Promise<void> {
    if (this.openInLoaded) return Promise.resolve();
    if (!isPluginActive("open-in-app")) return Promise.resolve();
    if (!this.openInLoading) this.openInLoading = this.fetchOpenInApps();
    return this.openInLoading;
  }

  private async fetchOpenInApps(): Promise<void> {
    try {
      const client = this.openInClientInstance();
      const apps = await client.apps();
      if (apps === undefined) return;
      const ordered = orderMenuApps(apps);
      const icons = await Promise.all(
        ordered.map(async (app) => {
          const icon = (await client.icon(app).catch(() => undefined)) ?? kindFallbackIcon(app.kind);
          return [app.id, icon] as const;
        })
      );
      const byId = new Map(icons);
      this.openInApps.set(
        ordered.map((app) => ({ app, icon: byId.get(app.id) ?? kindFallbackIcon(app.kind) }))
      );
      this.openInLoaded = true;
    } catch {
      // The list of applications is asked again the next time a menu opens.
    } finally {
      this.openInLoading = null;
    }
  }

  /** Opens the workspace folder in one application; a refusal names the application and reason. */
  private launchOpenInApp(row: IHarnessSessionRow, app: OpenInApp): void {
    this.closeRowMenu();
    const workspaceId = row.workspaceId ?? this.workspaceId() ?? undefined;
    if (!workspaceId) {
      void getNgxToast().error(this.translate.instant("harness.sessionsList.session.noWorkspace"));
      return;
    }
    const client = this.openInClientInstance();
    void client
      .launch(workspaceId, app.id)
      .then((reason) => {
        if (reason) void getNgxToast().error(formatLaunchFailure(app.name, reason));
      })
      .catch((error: unknown) => {
        void getNgxToast().error(formatLaunchFailure(app.name, harnessErrorMessage(error)));
      });
  }

  /** Asks for the marks baseline once for a burst of `session-marks` notices. */
  private scheduleMarksRead(): void {
    if (this.marksReadScheduled) return;
    this.marksReadScheduled = true;
    queueMicrotask(() => {
      this.marksReadScheduled = false;
      this.readMarks();
    });
  }

  private readMarks(): void {
    const baseline$ = this.baselineObservable();
    if (!baseline$) return;
    baseline$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (value) => {
        if (!value) return;
        this.commitMarks({
          pinnedSessionIds: stringIds(value.pinnedSessionIds, this.pinnedSessionIds()),
          unreadSessionIds: stringIds(value.unreadSessionIds, this.unreadSessionIds()),
        });
      },
      error: () => undefined,
    });
  }

  /** The baseline read of the list, with a fallback for a fake API that only answers workspaces. */
  private baselineObservable(): Observable<WorkspaceBaselineView> | null {
    if (typeof this.api.workspaceBaseline === "function") return this.api.workspaceBaseline();
    if (typeof this.api.workspaces !== "function") return null;
    return this.api.workspaces().pipe(
      map((items) => ({
        items,
        workspaceIds: items.map((workspace) => workspace.workspaceId),
        archivedSessionIds: items.flatMap((workspace) => workspace.activity?.archivedSessionIds ?? []),
        pinnedSessionIds: [],
        unreadSessionIds: [],
      }))
    );
  }

  /** DOM id of one session row menu. */
  rowMenuId(row: IHarnessSessionRow | string): string {
    const sessionId = typeof row === "string" ? row : row.sessionId;
    return `${this.uid()}-session-menu-${sessionId}`;
  }

  /** Accessible label of a session row menu trigger. */
  rowActionsLabel(row: IHarnessSessionRow): string {
    return this.translate.instant(
      "harness.sessionsList.session.actions.aria",
      { name: this.rowTitle(row) }
    );
  }

  /** Display title of one row. */
  rowTitle(row: IHarnessSessionRow): string {
    return row.blank
      ? this.translate.instant("harness.sessionsList.session.new")
      : row.title;
  }

  /** Activity the loaded workspace descriptor knows for a session. */
  private descriptorActivity(sessionId: string): WorkspaceSessionActivity[] {
    for (const workspace of this.workspaces()) {
      const active = workspace.activity?.activeSessions?.find(
        (entry) => entry.sessionId === sessionId
      );
      if (active?.activity?.length) return active.activity;
    }
    return [];
  }

  /** Applies a successful archive to this tab and tells the host to clean up. */
  private applyArchived(
    sessionId: string,
    archivedSessionIds?: readonly string[]
  ): void {
    const next = this.rowNeighbor?.(sessionId) ?? null;
    const ids = new Set<string>([sessionId]);
    for (const id of archivedSessionIds ?? []) {
      if (typeof id === "string" && id.length) ids.add(id);
    }
    for (const id of ids) this.commit({ kind: "archive", sessionId: id });
    forgetRightPanelSession(sessionId);
    this.outputs?.sessionArchived.emit({ sessionId });
    this.requestRowFocus(sessionId, next);
  }

  /** Localized activity lines shown in the stop-and-archive and delete confirmations. */
  private activityLines(
    activity: readonly WorkspaceSessionActivity[]
  ): { key: string; text: string }[] {
    return sessionActivityLines((key, params) => this.translate.instant(key, params), activity);
  }

  /**
   * @description Emit the new-session request for a workspace.
   * @param {string|null} workspaceId - workspace scope, or `null` when absent.
   * @return {void}
   * @method
   */
  handleNewSession(workspaceId: string | null | undefined): void {
    this.outputs?.newSession.emit(workspaceId ? { workspaceId } : {});
  }

  /**
   * @description Emit the workspace-selected output from the 4th header button when it has a target.
   * @param {string|null|undefined} workspaceId - target workspace id, or absent.
   * @return {void}
   * @method
   */
  handleWorkspaceSwitch(workspaceId: string | null | undefined): void {
    if (workspaceId) this.outputs?.workspaceSelected.emit({ workspaceId });
  }

  /**
   * @description Emit the orchestration click for a workspace.
   * @param {string} workspaceId - workspace whose pill was clicked.
   * @return {void}
   * @method
   */
  handleOrchestrationClick(workspaceId: string): void {
    this.outputs?.orchestrationClick.emit({ workspaceId });
  }

  /**
   * @description Open the orchestration page of the conversation named by a row.
   * @summary Uses the workspace of the row, or the scope of the list when the row names none; with no workspace the
   * person is told why it cannot open.
   * @param {IHarnessSessionRow} row - orchestration row whose link was used.
   * @return {void}
   * @method
   */
  openOrchestration(row: IHarnessSessionRow): void {
    const workspaceId = row.workspaceId ?? this.workspaceId() ?? undefined;
    if (!workspaceId) {
      void getNgxToast().error(this.translate.instant("harness.sessionsList.session.noWorkspace"));
      return;
    }
    void this.router?.navigate(["/orchestration", workspaceId], { queryParams: { sessionId: row.sessionId } });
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
   * @description Rows rendered by a group's sessions list.
   * @summary Scoped mode leaves out the pinned rows (Fixadas) and the orchestration rows
   * (Orchestrations); all-workspaces mode lists every row of the group.
   * @param {IHarnessSessionGroup} group - derived group.
   * @return {IHarnessSessionRow[]} rows for the group list.
   * @method
   */
  sessionRowsFor(group: IHarnessSessionGroup): IHarnessSessionRow[] {
    return this.scoped() ? group.unpinnedRows : group.rows;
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

  /** Reads the workspaces and the sessions; the archived section reads a page instead. */
  protected load(emitDone: boolean): void {
    const scope = this.workspaceId();
    this.loadedScope = scope;
    if (scope === "") return;
    const seq = ++this.loadSeq;
    const mutations: SessionListMutation[] = [];
    this.loadMutations = mutations;
    const newestBefore = untracked(() => newestLiveReading(this.liveStatuses()));
    this.loading.set(true);
    this.error.set(null);
    const emptyBaseline: WorkspaceBaselineView = {
      items: [],
      workspaceIds: [],
      archivedSessionIds: [],
      pinnedSessionIds: [],
      unreadSessionIds: [],
    };
    const baseline$ = (this.baselineObservable() ?? of(emptyBaseline)).pipe(shareReplay(1));
    const workspaces$ =
      scope !== null
        ? of([scope])
        : baseline$.pipe(map(({ items }) => [...items.map(({ workspaceId }) => workspaceId), SESSION_NO_WORKSPACE]));
    forkJoin({
      baseline: baseline$,
      answers: workspaces$.pipe(
        switchMap((workspaces) =>
          forkJoin(
            workspaces.map((workspace) => {
              const pages = this.pagesOf(workspace);
              const query = pages.current;
              return this.readPage(workspace, query).pipe(map((answer) => ({ pages, query, answer })));
            })
          )
        )
      ),
    })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: ({ baseline, answers }) => {
          if (seq !== this.loadSeq) return;
          if (this.loadMutations === mutations) this.loadMutations = null;
          const workspaces = Array.isArray(baseline?.items) ? baseline.items : [];
          this.workspaces.set(workspaces);
          for (const { pages, query, answer } of answers) pages.take(query, answer);
          this.pinnedSessionIds.set(stringIds(baseline?.pinnedSessionIds, []));
          this.unreadSessionIds.set(stringIds(baseline?.unreadSessionIds, []));
          const seededArchived = new Set<string>(stringIds(baseline?.archivedSessionIds, []));
          for (const workspace of workspaces) {
            for (const id of workspace.activity?.archivedSessionIds ?? []) {
              if (typeof id === "string" && id.length) seededArchived.add(id);
            }
          }
          this.archivedSessionIds.set(seededArchived);
          this.liveStatuses.update((current) =>
            dropLoadedLiveStates(current, this.workspaces(), newestBefore)
          );
          for (const mutation of mutations) this.applyMutation(mutation);
          if (mutations.length) this.changed.next();
          this.loading.set(false);
          if (emitDone) this.outputs?.refreshDone.emit();
        },
        error: (error: unknown) => {
          if (seq !== this.loadSeq) return;
          if (this.loadMutations === mutations) this.loadMutations = null;
          this.error.set(harnessErrorMessage(error));
          this.loading.set(false);
          if (emitDone) this.outputs?.refreshDone.emit();
        },
      });
  }

  /** Clears the query and collapses the search box; what it found goes at once. */
  closeSearch(): void {
    this.query.set("");
    this.queryInput.set("");
    this.found.set(null);
    this.searchExpanded.set(false);
  }

  /** Clears the query, keeping the search box open. */
  clearSearch(): void {
    this.query.set("");
    this.queryInput.set("");
    this.found.set(null);
  }
}
