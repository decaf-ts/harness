/**
 * @module harness-terminal/ui/panel/terminal-panel.service
 * @description Keeps the terminal tabs of the right panel in line with the server.
 * @summary Watches the session on screen whether or not a terminal tab is mounted, so terminals the
 * agent opens and pinned ones get their guest tabs, and answers the panel's `restore` after a page
 * reload. Built when the plugin is turned on, and destroyed when it is turned off.
 */
import { DestroyRef, Injectable, computed, effect, inject, untracked } from "@angular/core";
import { takeUntilDestroyed } from "@angular/core/rxjs-interop";
import { catchError, of } from "rxjs";
import { TranslateService } from "@ngx-translate/core";
import {
  HARNESS_UI_API_BASE,
  HARNESS_UI_API_TOKEN,
  HARNESS_WORKSPACE_PAGE,
  HarnessUiApi,
} from "@decaf-ts/harness-core/ui/common";
import { HARNESS_UPDATES } from "@decaf-ts/harness-core/ui/shell";
import {
  DcfHarnessSidePanelStateService,
  setRightPanelGuests,
  updateRightPanelTabs,
} from "@decaf-ts/harness-side-panel/ui/shell";
import type {
  RightPanelEntry,
  RightPanelGuest,
  RightPanelRestoredTab,
  RightPanelTabContext,
} from "@decaf-ts/harness-side-panel/ui/shell";
import { terminalConnectionFor } from "../transport/terminal-live.connection";
import type { TerminalLiveConnection, TerminalListing } from "../transport/terminal-live.connection";
import { isBottomTerminal } from "../../shared/live";
import { TERMINAL_PTY_TRANSPORT } from "../transport/terminal-pty.transport";
import {
  TERMINAL_PANEL_ID,
  bindTerminalTabs,
  listedTerminals,
  newTerminalInstance,
  restoreTerminal,
  terminalBadge,
  terminalTabActions,
  terminalTabClosed,
  terminalTitle,
  terminalUnavailable,
} from "./terminal-tabs";

/** How long `restore` waits for the server's list before the panel asks again another time. */
const RESTORE_TIMEOUT_MS = 8000;

interface Scope {
  readonly sessionId?: string;
  readonly workspaceId?: string;
}

interface RestoreWaiter {
  readonly sessionId: string;
  done(listing: TerminalListing): void;
}

/** The running service's `restore`; the entry hooks are plain functions. */
let restoreTabs: NonNullable<RightPanelEntry["restore"]> = () => Promise.resolve([]);

/** The server side of the terminal tabs. */
@Injectable()
export class DcfHarnessTerminalPanelService {
  private readonly page = inject(HARNESS_WORKSPACE_PAGE);
  private readonly api = inject(HarnessUiApi, { optional: true });
  private readonly destroyRef = inject(DestroyRef);
  private readonly panels = inject(DcfHarnessSidePanelStateService);
  private readonly apiBaseUrl = inject(HARNESS_UI_API_BASE, { optional: true }) ?? "";
  private readonly apiToken = inject(HARNESS_UI_API_TOKEN, { optional: true });
  private readonly transport = inject(TERMINAL_PTY_TRANSPORT, { optional: true });
  private readonly updates = inject(HARNESS_UPDATES);
  private readonly translate = inject(TranslateService, { optional: true });
  /** Guest tabs by panel key; the panel drops any guest that is left out. */
  private readonly guests = new Map<string, readonly RightPanelGuest[]>();
  private readonly waiters = new Set<RestoreWaiter>();
  /** Titles of conversations read by id for the pinned terminals. */
  private readonly sessionTitles = new Map<string, string>();
  private readonly readingTitles = new Set<string>();
  private listing?: TerminalListing;
  private live?: TerminalLiveConnection;

  private readonly scope = computed<Scope>(
    () => ({
      sessionId:
        this.page.activeSessionId?.() ?? this.page.draftSessionId?.() ?? undefined,
      workspaceId: this.page.activeWorkspaceId?.() ?? undefined,
    }),
    { equal: (a, b) => a.sessionId === b.sessionId && a.workspaceId === b.workspaceId }
  );

  constructor() {
    restoreTabs = (context) => this.restore(context);
    effect(() => {
      const scope = this.scope();
      untracked(() => {
        const connection = this.connection();
        // Not `open`: turning the plugin off stopped the stream.
        connection.retry();
        connection.watch(scope);
      });
    });
    effect(() => {
      const listing = untracked(() => this.connection()).listed();
      const scope = this.scope();
      // The first list of a stream and a late one of the session left answer another scope.
      if (
        !listing ||
        listing.sessionId !== scope.sessionId ||
        listing.workspaceId !== scope.workspaceId
      ) {
        return;
      }
      untracked(() => this.apply(listing));
    });
    this.destroyRef.onDestroy(() => {
      this.live?.stop();
      setRightPanelGuests(TERMINAL_PANEL_ID, []);
    });
  }

  /**
   * @description The user terminals the server still holds for a session
   * @param {RightPanelTabContext} context - the session asked about, which is the one on screen.
   * @returns {Promise<RightPanelRestoredTab[]>} one tab per running terminal, oldest first.
   * @throws {Error} when no list arrives in time.
   */
  restore(context: RightPanelTabContext): Promise<readonly RightPanelRestoredTab[]> {
    const sessionId = context.sessionId;
    if (!sessionId) return Promise.resolve([]);
    return new Promise((resolve, reject) => {
      const tabs = (listing: TerminalListing): RightPanelRestoredTab[] =>
        listing.terminals
          .filter(
            (terminal) =>
              terminal.kind === "user" &&
              terminal.sessionId === sessionId &&
              !isBottomTerminal(terminal.id)
          )
          .map((terminal) => {
            restoreTerminal(terminal.id);
            return {
              instance: { key: terminal.id, title: terminalTitle(terminal) },
              // A program that ended comes back read-only: the tab shows its transcript and
              // starts a new shell only when the person asks for one.
              ...(terminal.state === "exited" ? { data: { restoredEnded: true } } : {}),
            };
          });
      const listed = this.connection().listed();
      if (listed?.sessionId === sessionId) return resolve(tabs(listed));
      const timer = setTimeout(() => {
        this.waiters.delete(waiter);
        reject(new Error("no terminal list from the server"));
      }, RESTORE_TIMEOUT_MS);
      const waiter: RestoreWaiter = {
        sessionId,
        done: (listing) => {
          clearTimeout(timer);
          resolve(tabs(listing));
        },
      };
      this.waiters.add(waiter);
    });
  }

  /** "bash (pinned from <conversation>)". */
  private pinnedTitle(name: string, sessionId: string | null): string {
    const source =
      this.sessionTitle(sessionId) ||
      this.translate?.instant("harness.workspace.rightPanel.terminal.anotherConversation");
    return (
      this.translate?.instant("harness.workspace.rightPanel.terminal.pinnedFrom", {
        name,
        session: source,
      }) ?? name
    );
  }

  /** Title of a conversation: the opened one, or read by id as the row of the side menu does. */
  private sessionTitle(sessionId: string | null): string | undefined {
    if (!sessionId) return undefined;
    const opened = this.page.sessions?.().find((entry) => entry.sessionId === sessionId)?.title;
    if (opened) return opened;
    const known = this.sessionTitles.get(sessionId);
    if (known) return known;
    this.readSessionTitle(sessionId);
    return undefined;
  }

  /** Reads one conversation by id; the pinned tabs take its title when it answers. */
  private readSessionTitle(sessionId: string): void {
    if (!this.api || typeof this.api.session !== "function" || this.readingTitles.has(sessionId)) return;
    this.readingTitles.add(sessionId);
    this.api
      .session(sessionId)
      .pipe(
        catchError(() => of(null)),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe((session) => {
        this.readingTitles.delete(sessionId);
        const title = session?.title;
        if (typeof title !== "string" || !title) return;
        this.sessionTitles.set(sessionId, title);
        queueMicrotask(() => {
          for (const terminal of this.listing?.terminals ?? []) {
            if (terminal.kind !== "user" || !terminal.pinned || terminal.sessionId !== sessionId) continue;
            updateRightPanelTabs({
              id: TERMINAL_PANEL_ID,
              map: (key) =>
                key === terminal.id
                  ? { instance: { key, title: this.pinnedTitle(terminalTitle(terminal), terminal.sessionId) } }
                  : undefined,
            });
          }
        });
      });
  }

  private connection(): TerminalLiveConnection {
    const connection = terminalConnectionFor(this.transport, this.updates, this.apiBaseUrl, this.apiToken?.());
    this.live = connection;
    bindTerminalTabs(connection, (sessionId) => this.panels.ended.has(sessionId));
    return connection;
  }

  private apply(listing: TerminalListing): void {
    this.listing = listing;
    listedTerminals(listing);
    const session = this.page.activeSessionId?.() ?? undefined;
    const panel = this.panels.key();
    // A draft's terminals move with it into its session: its old guests would show twice.
    for (const key of this.guests.keys()) {
      if (key.startsWith("draft:") && key !== panel) this.guests.delete(key);
    }
    this.guests.set(
      panel,
      listing.terminals.flatMap((terminal) => {
        const own =
          (terminal.sessionId ?? undefined) === listing.sessionId &&
          (!!listing.sessionId || (terminal.workspaceId ?? undefined) === listing.workspaceId);
        const agent = terminal.kind === "agent";
        if (agent ? !own : own || !terminal.pinned) return [];
        // A pinned one that ended has no tab outside its own session.
        if (!agent && terminal.state === "exited") return [];
        const title = terminalTitle(terminal);
        if (agent) return [{ key: terminal.id, title, sessionId: session }];
        // A pinned one looks like a view, and closing it ends it: the tab says whose it is.
        return [
          {
            key: terminal.id,
            title: this.pinnedTitle(title, terminal.sessionId),
            icon: "pin",
            sessionId: session,
          },
        ];
      })
    );
    setRightPanelGuests(TERMINAL_PANEL_ID, [...this.guests.values()].flat());
    for (const waiter of this.waiters) {
      if (waiter.sessionId !== listing.sessionId) continue;
      this.waiters.delete(waiter);
      waiter.done(listing);
    }
  }
}

/** The panel hooks of the terminal entry. */
export const TERMINAL_PANEL_HOOKS: Pick<
  RightPanelEntry,
  "newInstance" | "unavailable" | "closed" | "tabActions" | "badge" | "restore"
> = {
  newInstance: newTerminalInstance,
  unavailable: terminalUnavailable,
  closed: terminalTabClosed,
  tabActions: (key) => terminalTabActions(key),
  badge: (key) => terminalBadge(key),
  restore: (context) => restoreTabs(context),
};
