/**
 * @module harness-workspaces/ui/services/archived.store
 * @description The archived conversations, by workspace.
 * @summary The server gives the workspaces with their totals; an open group reads its own conversations by page
 * ({@link SessionPages}). The server searches, filters, orders and counts. The actions, the questions and the notices are
 * those of {@link DcfHarnessWorkspacesListStore}: only what it reads is another. A change (a row restored or deleted
 * here, or a notice of another tab) is applied at once, and then the totals and the open groups are read again.
 */
import { Injectable, computed, signal } from "@angular/core";
import { takeUntilDestroyed, toObservable } from "@angular/core/rxjs-interop";
import type { ArchivedGroup } from "@decaf-ts/harness/shared";
import { harnessErrorMessage, type SessionSummary } from "@decaf-ts/harness-core/ui/common";
import { debounceTime, distinctUntilChanged, firstValueFrom, map, skip } from "rxjs";
import type { Observable, Subscription } from "rxjs";
import { timestampOf } from "../components/list/harness-session-list.model";
import type { IHarnessSessionListSession, IHarnessSessionRow } from "../components/list/harness-session-list.model";
import { isNotFoundError } from "../helpers/workspace-activity-model";
import { DcfHarnessWorkspacesListStore, type SessionListMutation } from "./session-list.store";
import { SessionPages, type ISessionPageQuery, type SessionPageAnswer } from "./session-pages";

/** Value of the filter that shows every workspace. */
export const ARCHIVED_ALL = "all";

/** One archived session as the row the actions of the store take. */
export function archivedRowOf(session: SessionSummary): IHarnessSessionRow {
  return {
    sessionId: session.sessionId,
    title: session.title || session.sessionId,
    blank: !session.title,
    createdAt: timestampOf(session.createdAt) || 0,
    updatedAt: timestampOf(session.updatedAt) || 0,
    workspaceId: session.workspaceId,
    pinned: false,
    archived: true,
    unread: false,
    status: "idle",
    running: false,
    waiting: false,
    depth: 0,
    forked: false,
    orchestration: !!session.orchestration,
    conversationId: session.sessionId,
  };
}

/** The set with the value, or without it when it was there. */
function toggled(set: ReadonlySet<string>, value: string): ReadonlySet<string> {
  const next = new Set(set);
  if (!next.delete(value)) next.add(value);
  return next;
}

/**
 * @description State of the archived conversations section
 * @class DcfHarnessArchivedStore
 * @extends DcfHarnessWorkspacesListStore
 */
@Injectable()
export class DcfHarnessArchivedStore extends DcfHarnessWorkspacesListStore {
  /** Text the title contains; the server searches every conversation, read or not. */
  readonly search = signal("");
  /** Id of a workspace, `SESSION_NO_WORKSPACE`, or {@link ARCHIVED_ALL}. */
  readonly workspace = signal(ARCHIVED_ALL);
  /** Every workspace with an archived conversation, also the ones the search leaves with none. */
  readonly archivedGroups = signal<readonly ArchivedGroup[]>([]);
  /** The groups to draw: the chosen workspace or all of them, without the empty ones. */
  readonly shown = computed(() => {
    const workspace = this.workspace();
    return this.archivedGroups().filter(
      (group) => group.total > 0 && (workspace === ARCHIVED_ALL || group.workspace === workspace)
    );
  });
  /** How many conversations the filter finds in the server. */
  readonly total = computed(() => this.shown().reduce((sum, group) => sum + group.total, 0));
  /** Search of the groups on screen: the one typed is applied when its answer comes. */
  private readonly applied = signal("");
  /** Whether a search or a workspace is on: its groups show open. */
  readonly filtered = computed(() => !!this.applied() || this.workspace() !== ARCHIVED_ALL);
  private readonly opened = signal<ReadonlySet<string>>(new Set());
  /** Groups closed by hand while a filter opens them all. */
  private readonly closed = signal<ReadonlySet<string>>(new Set());
  private asking?: Subscription;

  constructor() {
    super();
    toObservable(this.workspace)
      .pipe(takeUntilDestroyed())
      .subscribe(() => this.closed.set(new Set()));
    toObservable(this.search)
      .pipe(map((text) => text.trim()), distinctUntilChanged(), skip(1), debounceTime(250), takeUntilDestroyed())
      .subscribe(() => this.load());
  }

  /** Whether a group shows its conversations. */
  isOpen(workspace: string): boolean {
    return this.filtered() ? !this.closed().has(workspace) : this.opened().has(workspace);
  }

  /** Opens or closes a group. */
  toggle(workspace: string): void {
    (this.filtered() ? this.closed : this.opened).update((set) => toggled(set, workspace));
  }

  /** Only archived conversations, with the search of the groups on screen. */
  protected override readPage(workspace: string, query: ISessionPageQuery): Observable<SessionPageAnswer> {
    return this.api.archivedSessions({ ...query, workspace, search: this.applied() });
  }

  /** The conversations of a group. They are read when its end comes into view, so a search does not ask for every group at once. */
  override pagesOf(workspace: string): SessionPages {
    // Asked while the page is drawn, where no signal may change: the map itself takes the new one.
    const all = this.pages() as Map<string, SessionPages>;
    let own = all.get(workspace);
    if (!own) all.set(workspace, (own = new SessionPages((query) => this.readPage(workspace, query), this.destroyRef)));
    return own;
  }

  /** The conversation after one of its group, or the one before the last. */
  neighborOf(sessionId: string): string | null {
    for (const pages of this.pages().values()) {
      const rows = pages.rows();
      const at = rows.findIndex((row) => row.sessionId === sessionId);
      if (at >= 0) return (rows[at + 1] ?? rows[at - 1])?.sessionId ?? null;
    }
    return null;
  }

  /** Reads the totals, and again what is on screen of the open groups. */
  protected override load(): void {
    const search = this.search().trim();
    this.asking?.unsubscribe();
    this.loading.set(true);
    this.error.set(null);
    this.asking = this.api
      .archivedGroups(search)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (groups) => {
          this.loading.set(false);
          // The last conversation of the chosen workspace went away: its filter goes with it.
          if (!groups.some(({ workspace }) => workspace === this.workspace())) this.workspace.set(ARCHIVED_ALL);
          this.archivedGroups.set(groups);
          if (search !== this.applied()) {
            for (const pages of this.pages().values()) pages.stop();
            this.applied.set(search);
            this.closed.set(new Set());
            this.pages.set(new Map());
            return;
          }
          for (const [workspace, pages] of [...this.pages()]) {
            if (this.isOpen(workspace) && groups.some((group) => group.workspace === workspace && group.total)) pages.reload();
            else {
              pages.stop();
              (this.pages() as Map<string, SessionPages>).delete(workspace);
            }
          }
        },
        error: (error: unknown) => {
          this.loading.set(false);
          this.error.set(harnessErrorMessage(error));
        },
      });
  }

  /** Ids of every archived conversation of the chosen workspace, also those never read. The search never narrows it. */
  async idsToDelete(): Promise<string[]> {
    const workspace = this.workspace();
    return (await firstValueFrom(this.api.archivedSessionIds(workspace === ARCHIVED_ALL ? undefined : workspace))).ids;
  }

  /**
   * @description Delete archived conversations for good, one at a time
   * @summary The server refuses one that is no longer archived. A refusal or a failure does not stop the others.
   * @param {readonly string[]} ids - the conversations the question counted.
   * @return {Promise<{ deleted: number; left: number }>} how many were deleted and how many were left.
   */
  async deleteArchivedSessions(ids: readonly string[]): Promise<{ deleted: number; left: number }> {
    const gone = new Set<string>();
    let left = 0;
    for (const sessionId of new Set(ids)) {
      // The delete of a parent takes the conversations it delegated.
      if (gone.has(sessionId)) continue;
      try {
        const { removed } = await firstValueFrom(this.api.deleteSession(sessionId, { archivedOnly: true }));
        for (const id of [sessionId, ...(removed ?? [])]) gone.add(id);
        this.applyDeleted(sessionId, removed);
      } catch (error: unknown) {
        if (isNotFoundError(error)) {
          gone.add(sessionId);
          this.applyDeleted(sessionId);
        } else left += 1;
      }
    }
    return { deleted: new Set(ids).size - left, left };
  }

  /** The totals change with every row, so they are read again with the open groups. */
  protected override readAgain(): void {
    this.load();
  }

  /** A row that is not here is of a conversation in use, or of a group that reads it when it is opened. */
  protected override putRow(row: IHarnessSessionListSession): void {
    for (const pages of this.pages().values()) if (pages.has(row.sessionId)) pages.put(row);
  }

  /** Takes the change at once, as every list; a restored conversation leaves this one. */
  protected override commit(mutation: SessionListMutation): void {
    const gone = mutation.kind === "restore" || mutation.kind === "delete" ? mutation.sessionId : undefined;
    const holder = gone && [...this.pages()].find(([, pages]) => pages.has(gone));
    if (holder) {
      const [workspace, pages] = holder;
      pages.remove(gone);
      this.archivedGroups.update((groups) =>
        groups.map((group) => (group.workspace === workspace ? { ...group, total: Math.max(0, group.total - 1) } : group))
      );
    }
    super.commit(mutation);
    if (mutation.kind === "restore") this.changed.next();
  }
}
