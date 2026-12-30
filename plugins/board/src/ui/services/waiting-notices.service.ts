/**
 * @module harness-board/ui/services/waiting-notices
 * @description Notice of the system when a task starts to wait for the person and the page is not in front.
 * @summary It does nothing while the page is in front. When the page leaves the front, with the
 * notice permission granted and the `taskNotices` setting on, it reads the board, keeps what
 * already waits, and follows the board changes (`hidden: true`) one reading at a time. Each task
 * that starts to wait gives one notice with its title and the waiting text; more than three at
 * once give one. A click focuses the window and opens the card. Back in front, it stops
 * observing, so no connection is held for who does not use it. A `Notification` constructor
 * that throws ends it until the page is loaded again.
 */
import { Injectable, inject } from "@angular/core";
import { Router } from "@angular/router";
import { TranslateService } from "@ngx-translate/core";
import { firstValueFrom } from "rxjs";
import { HARNESS_PAGE_UPDATES, HarnessUiApi } from "@decaf-ts/harness-core/ui/common";
import type { BoardView, TaskView } from "@decaf-ts/harness-core/ui/common";
import { BOARD_UPDATES } from "@decaf-ts/harness/shared";
import { waitsForPerson } from "../helpers/waiting";

/** Most tasks that start to wait at once that still give one notice each. */
const MOST_ONE_BY_ONE = 3;

/** Tasks of a board view, in column order. */
function tasksOf(view: BoardView | null | undefined): TaskView[] {
  return (view?.columns ?? []).flatMap((column) => column.tasks ?? []);
}

/** Key of a task that waits: its id with the message or the reason it waits for. */
function keyOf(task: TaskView): string {
  return `${task.id}:${task.waiting?.messageId ?? task.waiting?.why ?? ""}`;
}

/**
 * @description Notice of the system for a task that starts to wait for the person
 * @summary Started and stopped by the board plugin, so it holds in every page of the application.
 * @class DcfHarnessBoardWaitingNoticesService
 * @category Harness UI
 */
@Injectable()
export class DcfHarnessBoardWaitingNoticesService {
  private readonly api = inject(HarnessUiApi);
  private readonly router = inject(Router);
  private readonly translate = inject(TranslateService);
  private readonly updates = inject(HARNESS_PAGE_UPDATES, { optional: true });

  private stopListeners?: () => void;
  private stopObserve?: () => void;
  private known = new Set<string>();
  private checkingLeave = false;
  private reading = false;
  private again = false;
  private broken = false;

  /**
   * @description Start following the page leaving and returning to the front
   * @summary Returns the disposer that removes the listeners and stops observing.
   * @return {() => void} stops the service.
   * @method
   */
  start(): () => void {
    if (this.stopListeners) return this.stopListeners;
    const onVisibility = (): void => this.checkFront();
    const onBlur = (): void => void this.leaveFront();
    const onFocus = (): void => this.checkFront();
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("blur", onBlur);
    window.addEventListener("focus", onFocus);
    const stop = (): void => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("blur", onBlur);
      window.removeEventListener("focus", onFocus);
      this.stopObserving();
      this.stopListeners = undefined;
    };
    this.stopListeners = stop;
    return stop;
  }

  /** Whether the page is in front: visible and focused. */
  private inFront(): boolean {
    return document.visibilityState === "visible" && document.hasFocus();
  }

  /** The page is in front again: stop observing; hidden: start watching. */
  private checkFront(): void {
    if (this.broken) return;
    if (this.inFront()) {
      this.stopObserving();
      return;
    }
    void this.leaveFront();
  }

  /** The page left the front: with permission and the setting on, read the board and follow it. */
  private async leaveFront(): Promise<void> {
    if (this.broken || this.inFront() || this.stopObserve || this.checkingLeave) return;
    const notice = globalThis.Notification;
    if (typeof notice === "undefined" || notice.permission !== "granted") return;
    this.checkingLeave = true;
    try {
      const settings = await firstValueFrom(this.api.agentsSettings());
      if (!settings?.taskNotices || !this.stillAway()) return;
      const view = await firstValueFrom(this.api.board());
      if (!this.stillAway()) return;
      this.known = new Set(tasksOf(view).filter(waitsForPerson).map(keyOf));
      this.observe();
    } catch {
      // A failed read leaves the page as it was.
    } finally {
      this.checkingLeave = false;
    }
  }

  /** Whether the page is still away and the service still works. */
  private stillAway(): boolean {
    return !this.broken && !this.inFront();
  }

  /** Follow the board changes while the page is not in front, keeping the connection while hidden. */
  private observe(): void {
    if (!this.updates || this.stopObserve || this.broken) return;
    this.stopObserve = this.updates.observe(
      BOARD_UPDATES,
      "all",
      () => {
        void this.refresh();
      },
      { hidden: true }
    );
  }

  /** Stop following the board changes. */
  private stopObserving(): void {
    this.stopObserve?.();
    this.stopObserve = undefined;
    this.again = false;
  }

  /** Read the board again, one reading at a time and one more when others came meanwhile. */
  private async refresh(): Promise<void> {
    if (this.broken || !this.stopObserve) return;
    if (this.reading) {
      this.again = true;
      return;
    }
    this.reading = true;
    try {
      do {
        this.again = false;
        const view = await firstValueFrom(this.api.board());
        if (this.broken || !this.stopObserve) return;
        this.announce(view);
      } while (this.again && !this.broken && this.stopObserve);
    } catch {
      // A failed read gives no notice.
    } finally {
      this.reading = false;
    }
  }

  /** Give one notice for each task that started to wait, or one for more than three. */
  private announce(view: BoardView | null | undefined): void {
    const tasks = tasksOf(view);
    const waiting = tasks.filter(waitsForPerson);
    const fresh = waiting.filter((task) => !this.known.has(keyOf(task)));
    this.known = new Set(waiting.map(keyOf));
    if (!fresh.length) return;
    if (fresh.length > MOST_ONE_BY_ONE) {
      const many = String(
        this.translate.instant("harness.board.notice.many", { n: fresh.length })
      );
      this.tell(many, { tag: "tasks" });
      return;
    }
    for (const task of fresh) {
      const shown = this.tell(
        task.title,
        { body: this.waitingText(task), tag: `task-${task.id}` },
        (notice) => {
          notice.onclick = () => {
            window.focus();
            void this.openTask(task, tasks);
          };
        }
      );
      if (!shown) break;
    }
  }

  /** Title body text of the waiting state of a task, never its question or report. */
  private waitingText(task: TaskView): string {
    const waiting = task.waiting;
    const key = task.approvalWaiting
      ? "approval"
      : waiting?.who === "person"
        ? "person"
        : waiting?.on ?? "";
    return key ? String(this.translate.instant(`harness.board.waiting.${key}`)) : "";
  }

  /** Show one notice; a constructor that throws ends the service until the page is loaded again. */
  private tell(
    title: string,
    options: NotificationOptions,
    attach?: (notice: Notification) => void
  ): boolean {
    try {
      const notice = new globalThis.Notification(title, options);
      attach?.(notice);
      return true;
    } catch {
      this.broken = true;
      this.stopObserving();
      return false;
    }
  }

  /** The top task of the task, walking the parents of the board. */
  private mainOf(task: TaskView, tasks: readonly TaskView[]): TaskView | undefined {
    const byId = new Map(tasks.map((entry) => [entry.id, entry]));
    const seen = new Set<string>([task.id]);
    let main = task;
    let parentId = task.parentId;
    while (parentId && !seen.has(parentId)) {
      seen.add(parentId);
      const parent = byId.get(parentId);
      if (!parent) break;
      main = parent;
      parentId = parent.parentId;
    }
    return main;
  }

  /** Open the card of the task in its orchestration, with the conversation of the main task when it has one. */
  private async openTask(task: TaskView, tasks: readonly TaskView[]): Promise<void> {
    const main = this.mainOf(task, tasks);
    const workspaceId = task.workspaceId ?? main?.workspaceId ?? "";
    if (!workspaceId) return;
    const query: string[] = [];
    const sessionId = main?.sessionId;
    if (sessionId) query.push(`sessionId=${encodeURIComponent(sessionId)}`);
    query.push(`task=${encodeURIComponent(task.id)}`);
    await this.router.navigateByUrl(
      `/orchestration/${encodeURIComponent(workspaceId)}?${query.join("&")}`
    );
  }
}
