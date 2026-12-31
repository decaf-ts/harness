/**
 * @module harness-board/ui/services/task.service
 * @description What the drawer reads of the open task: its thread by page, its evidence, its pull request and what is left to spend.
 * @summary Created with the board page. It reads the newest page of the thread, the evidence and
 * the cost projection (`taskCostLeft`) when a task opens and again when the `revision` (or, from
 * slice 13B, the `noteAt`) of the open task changes, keeping the older pages already read;
 * `earlier()` reads the page before; `retry()` reads again. A failure of `taskCostLeft` leaves
 * `left` as `null` and touches nothing else. It also reads the pull request of the task
 * (`taskPullRequest`) through `pullRequest`/`pullRequestReading`/`pullRequestFailed` when a task
 * with one opens and again when its `revision` or `pullRequestNow` changes; `retryPullRequest`
 * reads it again and `setPullRequest`/`failPullRequest` take the answer of an order for the open
 * task. `checkLog(run)` reads the whole log of one kept check run of the open task's workspace.
 * An answer that comes for a task that is no longer the open one is thrown away.
 */
import { DestroyRef, Injectable, inject, signal } from "@angular/core";
import { firstValueFrom } from "rxjs";
import { HarnessError } from "@decaf-ts/harness/shared";
import {
  HarnessUiApi,
  harnessErrorMessage,
} from "@decaf-ts/harness-core/ui/common";
import type {
  CheckRunLog,
  CostProjection,
  TaskEvidence,
  TaskMessageView,
  TaskPullRequestView,
  TaskView,
  WorkflowRunView,
} from "@decaf-ts/harness-core/ui/common";

/** How many rows one page of the thread asks for. */
const PAGE_LIMIT = 50;

/**
 * @description State of the thread and the evidence of the open task
 * @class DcfHarnessBoardTaskService
 * @category Harness UI
 */
@Injectable()
export class DcfHarnessBoardTaskService {
  private readonly api = inject(HarnessUiApi);
  private readonly destroyRef = inject(DestroyRef);

  /** Rows of the thread loaded so far, oldest first. */
  readonly rows = signal<readonly TaskMessageView[]>([]);
  /** Whether older rows exist before the loaded ones. */
  readonly more = signal(false);
  /** Evidence of the open task, or `null` before it is read. */
  readonly evidence = signal<TaskEvidence | null>(null);
  /** Run of the workflow of the open task, or `null` when it has none or the read failed. */
  readonly workflowRun = signal<WorkflowRunView | null>(null);
  /** Projection of the branch of the open task, or `null` when it was not read or the read failed. */
  readonly left = signal<CostProjection | null>(null);
  /** Whether the thread or the evidence is being read. */
  readonly reading = signal(false);
  /** Why the last reading failed, or `null`. */
  readonly failed = signal<string | null>(null);
  /** Pull request of the open task as the server answers it, or `null` before it is read. */
  readonly pullRequest = signal<TaskPullRequestView | null>(null);
  /** Whether the pull request of the open task is being read. */
  readonly pullRequestReading = signal(false);
  /** Why the last reading of the pull request failed, or `null`. */
  readonly pullRequestFailed = signal<string | null>(null);

  private current: TaskView | null = null;
  private openId: string | null = null;
  private request = 0;
  private pullRequestRequest = 0;
  private lastRevision: number | undefined;
  private lastNoteAt: unknown;
  private lastPullRequestNow: string | undefined;
  private destroyed = false;

  constructor() {
    this.destroyRef.onDestroy(() => {
      this.destroyed = true;
      this.request += 1;
      this.pullRequestRequest += 1;
    });
  }

  /**
   * @description Opens a task in the drawer, or reads it again when it changed
   * @summary A new task clears what was read and reads the newest page and
   * the evidence; the same task reads again when its `revision` or its
   * `noteAt` changed, keeping the older pages already read; `null` closes it.
   * @param {TaskView | null} task - the open task, or `null`.
   * @return {void}
   */
  open(task: TaskView | null): void {
    if (!task) {
      this.current = null;
      this.openId = null;
      this.request += 1;
      this.rows.set([]);
      this.more.set(false);
      this.evidence.set(null);
      this.workflowRun.set(null);
      this.left.set(null);
      this.reading.set(false);
      this.failed.set(null);
      this.lastRevision = undefined;
      this.lastNoteAt = undefined;
      this.resetPullRequest();
      return;
    }
    const noteAt = (task as unknown as { noteAt?: unknown }).noteAt;
    const pullRequestNow = this.pullRequestNowKey(task);
    if (task.id !== this.openId) {
      this.current = task;
      this.openId = task.id;
      this.rows.set([]);
      this.more.set(false);
      this.evidence.set(null);
      this.workflowRun.set(null);
      this.left.set(null);
      this.failed.set(null);
      this.lastRevision = task.revision;
      this.lastNoteAt = noteAt;
      this.resetPullRequest();
      this.lastPullRequestNow = pullRequestNow;
      void this.read();
      if (task.pullRequest) void this.readPullRequest();
      return;
    }
    this.current = task;
    const contentChanged = task.revision !== this.lastRevision || noteAt !== this.lastNoteAt;
    const reRead = contentChanged || pullRequestNow !== this.lastPullRequestNow;
    if (contentChanged) {
      this.lastRevision = task.revision;
      this.lastNoteAt = noteAt;
      void this.read();
    }
    if (reRead) {
      this.lastPullRequestNow = pullRequestNow;
      if (task.pullRequest) void this.readPullRequest();
      else this.resetPullRequest();
    }
  }

  /**
   * @description Reads the page before the loaded rows
   * @return {void}
   */
  earlier(): void {
    const id = this.openId;
    const first = this.rows()[0];
    if (!id || !first || !this.more() || this.reading()) return;
    this.reading.set(true);
    this.failed.set(null);
    const ticket = ++this.request;
    const before = first.id;
    void firstValueFrom(this.api.taskThread(id, { before, limit: PAGE_LIMIT }))
      .then((page) => {
        if (this.destroyed || ticket !== this.request || this.openId !== id) return;
        const current = [...this.rows()];
        const seen = new Set(current.map((row) => row.id));
        const older = page.rows.filter((row) => !seen.has(row.id));
        this.rows.set([...older, ...current]);
        this.more.set(page.more);
        this.reading.set(false);
      })
      .catch((error: unknown) => {
        if (this.destroyed || ticket !== this.request || this.openId !== id) return;
        this.reading.set(false);
        this.failed.set(harnessErrorMessage(error));
      });
  }

  /**
   * @description Reads the newest page of the thread and the evidence again
   * @return {void}
   */
  retry(): void {
    if (!this.openId) return;
    void this.read();
  }

  /**
   * @description Reads the pull request of the open task again
   * @return {void}
   */
  retryPullRequest(): void {
    const task = this.current;
    if (!task?.pullRequest) return;
    void this.readPullRequest();
  }

  /**
   * @description Draws the answer of an order on the pull request of the open task
   * @summary Dropped when the open task is another one.
   * @param {string} taskId - the task the answer belongs to.
   * @param {TaskPullRequestView} view - the answer of the server.
   * @return {void}
   */
  setPullRequest(taskId: string, view: TaskPullRequestView): void {
    if (this.openId !== taskId) return;
    this.pullRequestRequest += 1;
    this.pullRequest.set(view);
    this.pullRequestReading.set(false);
    this.pullRequestFailed.set(null);
  }

  /**
   * @description Says that an order on the pull request of the open task failed
   * @param {string} taskId - the task the failure belongs to.
   * @param {string} message - the failure text.
   * @return {void}
   */
  failPullRequest(taskId: string, message: string): void {
    if (this.openId !== taskId) return;
    this.pullRequestReading.set(false);
    this.pullRequestFailed.set(message);
  }

  /**
   * @description Reads the whole log of one kept run of a check of the open task
   * @summary The run belongs to the workspace of the task open in the drawer.
   * @param {string} run - id of the kept run.
   * @return {Promise<CheckRunLog>} the log and whether its beginning was cut.
   */
  async checkLog(run: string): Promise<CheckRunLog> {
    const task = this.current;
    if (!task?.workspaceId) throw new HarnessError("The task has no workspace", "TaskWorkspaceMissingError", 404);
    return firstValueFrom(this.api.workspaceCheckLog(task.workspaceId, run));
  }

  private resetPullRequest(): void {
    this.pullRequestRequest += 1;
    this.pullRequest.set(null);
    this.pullRequestReading.set(false);
    this.pullRequestFailed.set(null);
    this.lastPullRequestNow = undefined;
  }

  private pullRequestNowKey(task: TaskView): string {
    const brief = (task as unknown as { pullRequestNow?: unknown }).pullRequestNow;
    return brief === undefined ? "" : JSON.stringify(brief);
  }

  private async readPullRequest(): Promise<void> {
    const id = this.openId;
    if (!id) return;
    const ticket = ++this.pullRequestRequest;
    this.pullRequestReading.set(true);
    this.pullRequestFailed.set(null);
    try {
      const view = await firstValueFrom(this.api.taskPullRequest(id));
      if (this.destroyed || ticket !== this.pullRequestRequest || this.openId !== id) return;
      this.pullRequest.set(view);
      this.pullRequestReading.set(false);
    } catch (error: unknown) {
      if (this.destroyed || ticket !== this.pullRequestRequest || this.openId !== id) return;
      this.pullRequestReading.set(false);
      this.pullRequestFailed.set(harnessErrorMessage(error));
    }
  }

  private async read(): Promise<void> {
    const id = this.openId;
    const task = this.current;
    if (!id || !task) return;
    const ticket = ++this.request;
    this.reading.set(true);
    this.failed.set(null);
    try {
      const runId = task.workflowId ? task.runId : undefined;
      const [page, evidence, workflowRun, left] = await Promise.all([
        firstValueFrom(this.api.taskThread(id, { limit: PAGE_LIMIT })),
        firstValueFrom(this.api.taskEvidence(id)),
        runId
          ? firstValueFrom(this.api.workflowRun(runId)).catch(() => null)
          : Promise.resolve(null),
        firstValueFrom(this.api.taskCostLeft(id)).catch(() => null),
      ]);
      if (this.destroyed || ticket !== this.request || this.openId !== id) return;
      const existing = this.rows();
      const latestIds = new Set(page.rows.map((row) => row.id));
      const older = existing.filter((row) => !latestIds.has(row.id));
      const keptMore = older.length > 0 && existing.length > page.rows.length;
      this.rows.set([...older, ...page.rows]);
      this.more.set(keptMore ? this.more() : page.more);
      this.evidence.set(evidence);
      this.workflowRun.set(workflowRun);
      this.left.set(left);
      this.reading.set(false);
    } catch (error: unknown) {
      if (this.destroyed || ticket !== this.request || this.openId !== id) return;
      this.reading.set(false);
      this.failed.set(harnessErrorMessage(error));
    }
  }
}
