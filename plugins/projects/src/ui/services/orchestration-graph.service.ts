/**
 * @module harness-projects/ui/services/orchestration-graph
 * @description Data and actions of the graph view of the orchestration page.
 * @summary The canvas draws this state; the service reads the graph of the workspace or the
 * conversation, follows the board updates, starts a ready task (asking for the PIN or the configured
 * credential when the server refuses with 401) and prepares the window "Plan again". It does nothing
 * until {@link DcfHarnessProjectsOrchestrationGraphService.load} is called, so a canvas used outside
 * the slot stays idle.
 */
import { DestroyRef, Injectable, computed, inject, signal } from "@angular/core";
import { takeUntilDestroyed } from "@angular/core/rxjs-interop";
import { Router } from "@angular/router";
import { firstValueFrom } from "rxjs";
import {
  DcfHarnessApprovalService,
  HARNESS_PAGE_UPDATES,
  HARNESS_WORKSPACE_PAGE,
  HarnessUiApi,
  harnessErrorMessage,
} from "@decaf-ts/harness-core/ui/common";
import type {
  PlanTask,
  TaskGraphNode,
  TaskGraphView,
  TaskView,
} from "@decaf-ts/harness-core/ui/common";
import type { AgentProfileView } from "@decaf-ts/harness/shared";
import { BOARD_UPDATES } from "@decaf-ts/harness/shared";
import type { ReplanAgent } from "../components/replan/theme";

const ENDED = new Set(["done", "cancelled"]);

/**
 * @description Data and actions of the graph view (`ngx-decaf-harness-graph-canvas` in view mode)
 * @class DcfHarnessProjectsOrchestrationGraphService
 * @category Harness UI
 */
@Injectable()
export class DcfHarnessProjectsOrchestrationGraphService {
  private readonly api = inject(HarnessUiApi);
  private readonly destroyRef = inject(DestroyRef);
  private readonly router = inject(Router, { optional: true });
  private readonly page = inject(HARNESS_WORKSPACE_PAGE, { optional: true });
  private readonly updates = inject(HARNESS_PAGE_UPDATES, { optional: true });

  /** The approval flow of the view: "Run now" of a wide agent asks for it. */
  readonly approval = inject(DcfHarnessApprovalService).owner();

  /** Workspace and conversation of the graph read. */
  readonly scope = signal<{ workspaceId: string | null; sessionId: string | null }>({
    workspaceId: null,
    sessionId: null,
  });
  /** Graph of the scope. */
  readonly view = signal<TaskGraphView | null>(null);
  /** Whether the first read is running. */
  readonly loading = signal(false);
  /** Failure of the reading or of an action, as text for the alert. */
  readonly error = signal<string | null>(null);
  /** Agent profiles, for the names of the nodes and the choices of the window. */
  readonly profiles = signal<readonly AgentProfileView[]>([]);
  /** Name of each agent by its id. */
  readonly agentNames = computed<Readonly<Record<string, string>>>(() =>
    Object.fromEntries(this.profiles().map((profile) => [profile.id, profile.name]))
  );
  /** Whether an action is being sent. */
  readonly busy = signal(false);

  /** Whether the window "Plan again" is open. */
  readonly replanOpen = signal(false);
  /** Main task of the orchestration, the one planned again. */
  readonly replanTask = signal<TaskView | null>(null);
  /** Agents the plan may choose. */
  readonly replanAgents = signal<readonly ReplanAgent[]>([]);
  /** Present subtasks that may change, the fill of the window. */
  readonly replanCurrent = signal<readonly PlanTask[]>([]);
  /** Titles of the present subtasks that may not change. */
  readonly replanKept = signal<readonly string[]>([]);

  /** Main task of the conversation's orchestration that did not end, when there is one. */
  readonly taskToPlan = computed<TaskGraphNode | null>(() => {
    const view = this.view();
    const sessionId = this.scope().sessionId;
    if (!view || !sessionId) return null;
    return (
      view.nodes.find(
        (node) => !node.parentId && node.sessionId === sessionId && !ENDED.has(node.status)
      ) ?? null
    );
  });

  private request = 0;
  private updatesObserved = false;
  private profilesAsked = false;
  private loaded = false;
  private stopUpdates: (() => void) | null = null;

  constructor() {
    this.destroyRef.onDestroy(() => {
      this.stopUpdates?.();
      this.approval.release();
    });
  }

  /**
   * @description Reads the graph of a workspace or a conversation and follows its changes
   * @param {string | null | undefined} workspaceId - workspace of the page.
   * @param {string | null | undefined} sessionId - orchestration conversation, or none for the workspace.
   * @return {void}
   * @method
   */
  load(workspaceId: string | null | undefined, sessionId: string | null | undefined): void {
    this.loaded = true;
    this.scope.set({ workspaceId: workspaceId ?? null, sessionId: sessionId ?? null });
    if (!this.updatesObserved && this.updates) {
      this.updatesObserved = true;
      this.stopUpdates = this.updates.observe(BOARD_UPDATES, "all", () => this.reload());
    }
    if (!this.profilesAsked) {
      this.profilesAsked = true;
      this.api
        .agents()
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe({
          next: (profiles) => this.profiles.set(profiles ?? []),
          error: () => this.profiles.set([]),
        });
    }
    this.read();
  }

  /**
   * @description Reads the graph again for the present scope
   * @return {void}
   * @method
   */
  reload(): void {
    this.read();
  }

  /**
   * @description Starts a ready task; a 401 asks for the approval credential first
   * @param {string} id - the task.
   * @param {() => void} done - runs when the server accepted the start.
   * @return {void}
   * @method
   */
  runNow(id: string, done: () => void): void {
    if (this.busy()) return;
    this.busy.set(true);
    this.error.set(null);
    const approval = this.approval.headers();
    const request =
      approval.pin || approval.token
        ? this.api.startTask(id, approval)
        : this.api.startTask(id);
    request.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => {
        this.busy.set(false);
        done();
      },
      error: (error: unknown) => {
        this.busy.set(false);
        this.error.set(harnessErrorMessage(error));
        void this.approval.request(
          error,
          () => firstValueFrom(this.api.approvalAccess()),
          () => this.runNow(id, done)
        );
      },
    });
  }

  /**
   * @description Opens the task in the drawer of the board view
   * @param {string} id - the task.
   * @return {void}
   * @method
   */
  openTask(id: string): void {
    void this.router?.navigate([], {
      queryParams: { task: id, view: null },
      queryParamsHandling: "merge",
    });
  }

  /**
   * @description Moves a task that did not begin under another one, or to the top
   * @summary Sends the move with the revision the page read; when it is stored the
   * answer of the server is read again and `done` runs. A refusal shows its reason
   * in the alert of the view and the graph is read again keeping the alert.
   * @param {string} id - the task to move.
   * @param {string | null} parentId - the new task above, or `null` for the top.
   * @param {number} revision - the revision the page read.
   * @param {() => void} [done] - runs when the move was stored.
   * @return {void}
   * @method
   */
  moveTask(
    id: string,
    parentId: string | null,
    revision: number,
    done?: () => void
  ): void {
    if (this.busy()) return;
    this.busy.set(true);
    this.error.set(null);
    this.api
      .moveTaskUnder(id, parentId, revision)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.busy.set(false);
          done?.();
          if (this.loaded) this.read();
        },
        error: (error: unknown) => {
          this.busy.set(false);
          this.error.set(harnessErrorMessage(error));
          if (this.loaded) this.read(true);
        },
      });
  }

  /**
   * @description Opens the window "Plan again" for the main task of the conversation
   * @summary Reads the tasks to tell the changeable subtasks from the ones that already started, and
   * the agents of the team (its root left out) or every profile when the conversation has no team.
   * @return {void}
   * @method
   */
  openReplan(): void {
    const node = this.taskToPlan();
    if (!node) return;
    const scope = this.scope();
    this.api
      .tasks()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (tasks) => {
          const list = tasks ?? [];
          const task = list.find((item) => item.id === node.id) ?? taskOfNode(node);
          this.replanTask.set(task);
          const subtasks = list.filter((item) => item.parentId === node.id);
          const parents = new Set(list.map((item) => item.parentId).filter(Boolean));
          const locked = (item: TaskView): boolean =>
            ENDED.has(item.status) ||
            Boolean(item.runId) ||
            Boolean(item.holder) ||
            parents.has(item.id) ||
            item.status === "in_progress" ||
            item.status === "in_review";
          this.replanKept.set(subtasks.filter(locked).map((item) => item.title));
          this.replanCurrent.set(
            subtasks.filter((item) => !locked(item)).map((item) => planTaskOf(item, this.needsOf(item.id)))
          );
          this.readReplanAgents(scope.sessionId, () => this.replanOpen.set(true));
        },
        error: (error: unknown) => this.error.set(harnessErrorMessage(error)),
      });
  }

  /** Closes the window "Plan again". */
  closeReplan(): void {
    this.replanOpen.set(false);
  }

  /** Reads the graph again after the plan was applied. */
  appliedReplan(): void {
    this.replanOpen.set(false);
    this.read();
  }

  private read(keepError = false): void {
    const request = ++this.request;
    if (!this.view()) this.loading.set(true);
    if (!keepError) this.error.set(null);
    const { workspaceId, sessionId } = this.scope();
    this.api
      .graph(null, workspaceId, sessionId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (view) => {
          if (request !== this.request) return;
          this.view.set(view);
          this.loading.set(false);
        },
        error: (error: unknown) => {
          if (request !== this.request) return;
          this.error.set(harnessErrorMessage(error));
          this.loading.set(false);
        },
      });
  }

  private readReplanAgents(sessionId: string | null, done: () => void): void {
    const session = this.page?.sessions().find((entry) => entry.sessionId === sessionId);
    const teamId = session?.orchestration?.teamId;
    if (!teamId) {
      this.replanAgents.set(this.profiles().map((profile) => ({ id: profile.id, name: profile.name })));
      done();
      return;
    }
    this.api
      .hierarchy(teamId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (hierarchy) => {
          const names = this.agentNames();
          const agents = (hierarchy?.nodes ?? [])
            .filter((item) => item.agentProfileId !== hierarchy.rootAgentId)
            .map((item) => ({
              id: item.agentProfileId,
              name: names[item.agentProfileId] ?? item.label ?? item.agentProfileId,
            }));
          this.replanAgents.set(agents.length ? agents : this.profiles().map((profile) => ({ id: profile.id, name: profile.name })));
          done();
        },
        error: () => {
          this.replanAgents.set(this.profiles().map((profile) => ({ id: profile.id, name: profile.name })));
          done();
        },
      });
  }

  /** Titles of the needs of a task, read from the graph edges (task → need). */
  private needsOf(taskId: string): string[] {
    const view = this.view();
    if (!view) return [];
    const titles = new Map(view.nodes.map((node) => [node.id, node.title]));
    return view.edges
      .filter((edge) => edge.kind === "depends" && edge.from === taskId)
      .map((edge) => titles.get(edge.to) ?? edge.to);
  }
}

function taskOfNode(node: TaskGraphNode): TaskView {
  return {
    id: node.id,
    title: node.title,
    status: node.status,
    priority: node.priority ?? "medium",
    source: "local",
    order: 0,
    createdAt: 0,
    updatedAt: 0,
    parentId: node.parentId,
    agentProfileId: node.agentProfileId,
    sessionId: node.sessionId,
    ...(node.estimate !== undefined ? { estimateMinutes: node.estimate } : {}),
  };
}

function planTaskOf(task: TaskView, needs: string[]): PlanTask {
  return {
    id: task.id,
    title: task.title,
    agentProfileId: task.agentProfileId,
    description: task.description,
    acceptance: task.acceptance,
    kind: task.kind === "code" || task.kind === "work" ? task.kind : undefined,
    writes: task.writeScopes,
    priority: task.priority,
    estimateMinutes: task.estimateMinutes,
    needs,
  };
}
