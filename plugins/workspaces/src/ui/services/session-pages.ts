/**
 * @module harness-workspaces/ui/services/session-pages
 * @description One list of conversations the server gives by page: the first ones, then "Show more", then the scroll.
 * @summary It holds only the rows read. After a change it reads again, in one request, what is on screen, so the next page
 * neither repeats nor skips a row. What is read, and with which filter, is of the caller. A new filter is a new object.
 */
import { DestroyRef, computed, signal } from "@angular/core";
import { SESSION_PAGE_MAX, type SessionPage } from "@decaf-ts/harness/shared";
import { harnessErrorMessage, type SessionSummary } from "@decaf-ts/harness-core/ui/common";
import type { Observable, Subscription } from "rxjs";

/** What a list needs of a page; the menu also gets its pinned, orchestration and agent main ones, with page 1. */
export type SessionPageAnswer = SessionPage<SessionSummary> & {
  readonly pinned?: readonly SessionSummary[];
  readonly orchestrations?: readonly SessionSummary[];
  readonly agents?: readonly SessionSummary[];
};

/** Conversations a list shows before "Show more". */
export const SESSIONS_FIRST = 10;
/** Conversations of each page after it. */
export const SESSIONS_PAGE = 60;

/** The page to read. */
export interface ISessionPageQuery {
  readonly page: number;
  readonly limit: number;
}

/**
 * @description The rows read of one list, and how it reads the others
 * @class SessionPages
 */
export class SessionPages {
  /** The rows read, in the order of the server. */
  readonly rows = signal<readonly SessionSummary[]>([]);
  /** The pinned ones of the list, which the server gives apart. */
  readonly pinned = signal<readonly SessionSummary[]>([]);
  /** The orchestrations of the list, which the server gives apart. */
  readonly orchestrations = signal<readonly SessionSummary[]>([]);
  /** The main conversations of agents of the list, which the server gives apart. */
  readonly agents = signal<readonly SessionSummary[]>([]);
  /** How many there are in the server, without the pinned, orchestration and agent main ones. */
  readonly total = signal(0);
  /** Whether the first rows were read. */
  readonly loaded = signal(false);
  readonly loading = signal(false);
  /** Why the last page could not be read; the rows stay. */
  readonly error = signal<string | null>(null);
  /** Whether "Show more" was pressed: from there the scroll asks. */
  readonly endless = signal(false);
  /** How many are still in the server only. */
  readonly left = computed(() => Math.max(0, this.total() - this.rows().length));
  private asking?: Subscription;
  private last: ISessionPageQuery = { page: 1, limit: SESSIONS_FIRST };

  /**
   * @param {function(ISessionPageQuery): Observable<SessionPageAnswer>} read - asks the server for a page.
   * @param {DestroyRef} destroyRef - of the owner: an answer after it is dropped.
   */
  constructor(
    private readonly read: (query: ISessionPageQuery) => Observable<SessionPageAnswer>,
    destroyRef: DestroyRef
  ) {
    destroyRef.onDestroy(() => this.stop());
  }

  /** Drops the answer on its way. */
  stop(): void {
    this.asking?.unsubscribe();
    this.loading.set(false);
  }

  /** The page that has what is on screen. */
  get current(): ISessionPageQuery {
    // ponytail: past 600 rows the list goes back to the first 600, and the scroll asks for the others again.
    const pages = Math.max(1, Math.ceil(this.rows().length / SESSIONS_PAGE));
    return { page: 1, limit: this.endless() ? Math.min(SESSION_PAGE_MAX, pages * SESSIONS_PAGE) : SESSIONS_FIRST };
  }

  /** Reads the first rows, or the ones after those there are; nothing while a page is on its way. */
  more(): void {
    if (this.loading() || (this.loaded() && !this.left())) return;
    if (!this.loaded()) this.ask({ page: 1, limit: SESSIONS_FIRST });
    // After the first 10 this is page 1 again, of 60: the pages of the server start at a multiple of their size.
    else this.ask({ page: Math.floor(this.rows().length / SESSIONS_PAGE) + 1, limit: SESSIONS_PAGE });
  }

  /** "Show more": the next rows now, and the others as the scroll reaches them. */
  showMore(): void {
    this.endless.set(true);
    this.more();
  }

  /** Reads again what is on screen, in one request. */
  reload(): void {
    this.ask(this.current);
  }

  /** Asks again for what failed. */
  retry(): void {
    this.ask(this.last);
  }

  /** Whether the row was read, pinned, orchestration, agent main or not. */
  has(sessionId: string): boolean {
    return [...this.rows(), ...this.pinned(), ...this.orchestrations(), ...this.agents()].some(
      (row) => row.sessionId === sessionId
    );
  }

  /** Takes a row out at once; `reload` then fills its place. Says whether it was here. */
  remove(sessionId: string): boolean {
    if (!this.has(sessionId)) return false;
    const others = (rows: readonly SessionSummary[]) => rows.filter((row) => row.sessionId !== sessionId);
    const rows = others(this.rows());
    if (rows.length < this.rows().length) this.total.update((total) => Math.max(0, total - 1));
    this.rows.set(rows);
    this.pinned.update(others);
    this.orchestrations.update(others);
    this.agents.update(others);
    return true;
  }

  /** Changes a row that is here, or puts a new one first; an orchestration or an agent main one goes to its own list. */
  put(row: SessionSummary): void {
    if (!this.has(row.sessionId)) {
      if (row.orchestration) {
        this.orchestrations.update((rows) => [row, ...rows]);
        return;
      }
      if (row.agentMain) {
        this.agents.update((rows) => [row, ...rows]);
        return;
      }
      this.rows.update((rows) => [row, ...rows]);
      this.total.update((total) => total + 1);
      return;
    }
    const changed = (rows: readonly SessionSummary[]) =>
      rows.map((entry) => (entry.sessionId === row.sessionId ? { ...entry, ...row } : entry));
    this.rows.update(changed);
    this.pinned.update(changed);
    this.orchestrations.update(changed);
    this.agents.update(changed);
  }

  /** Takes the answer of a page that somebody else asked for, as the first load of a menu does. */
  take(query: ISessionPageQuery, { rows, total, pinned, orchestrations, agents }: SessionPageAnswer): void {
    this.stop();
    const before = query.page === 1 ? [] : this.rows();
    const known = new Set(before.map(({ sessionId }) => sessionId));
    const added = rows.filter(({ sessionId }) => !known.has(sessionId));
    this.rows.set([...before, ...added]);
    if (query.page === 1) {
      this.pinned.set(pinned ?? []);
      this.orchestrations.set(orchestrations ?? []);
      this.agents.set(agents ?? []);
    }
    this.total.set(total);
    this.error.set(null);
    this.loaded.set(true);
    // A row already here, or none at all, means that the order moved under the pages: they are read again.
    if (query.page > 1 && (added.length < rows.length || !added.length)) this.reload();
  }

  private ask(query: ISessionPageQuery): void {
    this.stop();
    this.last = query;
    this.loading.set(true);
    this.error.set(null);
    this.asking = this.read(query).subscribe({
      next: (answer) => this.take(query, answer),
      error: (error: unknown) => {
        this.loading.set(false);
        this.error.set(harnessErrorMessage(error));
      },
    });
  }
}
