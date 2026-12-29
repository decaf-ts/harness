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
  /** How many there are in the server. */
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
   * @param {function(ISessionPageQuery): Observable<SessionPage<SessionSummary>>} read - asks the server for a page.
   * @param {DestroyRef} destroyRef - of the owner: an answer after it is dropped.
   */
  constructor(
    private readonly read: (query: ISessionPageQuery) => Observable<SessionPage<SessionSummary>>,
    destroyRef: DestroyRef
  ) {
    destroyRef.onDestroy(() => this.stop());
  }

  /** Drops the answer on its way. */
  stop(): void {
    this.asking?.unsubscribe();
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
    // ponytail: past 600 rows the list goes back to the first 600, and the scroll asks for the others again.
    const pages = Math.max(1, Math.ceil(this.rows().length / SESSIONS_PAGE));
    this.ask({ page: 1, limit: this.endless() ? Math.min(SESSION_PAGE_MAX, pages * SESSIONS_PAGE) : SESSIONS_FIRST });
  }

  /** Asks again for what failed. */
  retry(): void {
    this.ask(this.last);
  }

  /** Takes a row out at once; `reload` then fills its place. Says whether it was here. */
  remove(sessionId: string): boolean {
    const rows = this.rows().filter((row) => row.sessionId !== sessionId);
    if (rows.length === this.rows().length) return false;
    this.rows.set(rows);
    this.total.update((total) => Math.max(0, total - 1));
    return true;
  }

  private ask(query: ISessionPageQuery): void {
    this.stop();
    this.last = query;
    this.loading.set(true);
    this.error.set(null);
    this.asking = this.read(query).subscribe({
      next: ({ rows, total }) => {
        const before = query.page === 1 ? [] : this.rows();
        const known = new Set(before.map(({ sessionId }) => sessionId));
        const added = rows.filter(({ sessionId }) => !known.has(sessionId));
        this.rows.set([...before, ...added]);
        this.total.set(total);
        this.loaded.set(true);
        this.loading.set(false);
        // A row already here, or none at all, means that the order moved under the pages: they are read again.
        if (query.page > 1 && (added.length < rows.length || !added.length)) this.reload();
      },
      error: (error: unknown) => {
        this.loading.set(false);
        this.error.set(harnessErrorMessage(error));
      },
    });
  }
}
