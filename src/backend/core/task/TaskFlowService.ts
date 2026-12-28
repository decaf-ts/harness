import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { Service, service, type MaybeContextualArg } from "@decaf-ts/core";
import { withHarnessContext } from "../context";
import type { AgenticRunService } from "../agentic/AgenticRunService";
import type { AgenticRunView } from "../agentic/types";
import type { AgentProfileService } from "../studio/AgentProfileService";
import type { SessionLogService } from "../session/SessionLogService";
import type { PermissionPresetService } from "../interaction/PermissionPresetService";
import { TaskTransitionError } from "./errors";
import type { TaskService } from "./TaskService";
import { readStatusLine } from "./statusLine";
import type { TaskPriority, TaskStatus, TaskView, TaskWaiting } from "./types";

/** How many tasks of one requester run at once, until slice 5 reads the team. */
const TASKS_AT_ONCE = 3;
/** Failures in a row before a task waits for the person. */
const MAX_FAILURES = 3;
/** Statuses a run may be started from. */
const CLAIMABLE: readonly TaskStatus[] = [
  "backlog",
  "todo",
  "blocked",
  "in_review",
  "in_progress",
];

const PROMPT_END = [
  "Work only on this task. When you stop, write a full report: what you did, how you verified it, what is left. End with one line, the last one:",
  "STATUS: DONE",
  "STATUS: BLOCKED - <who or what unblocks it, and why>",
  "STATUS: QUESTION - <what you need to know>",
].join("\n");

const MISSING_STATUS_PROMPT =
  "Your report has no status line. Do no more work. Repeat only the last line: STATUS: DONE, STATUS: BLOCKED - <reason> or STATUS: QUESTION - <reason>.";

const PRIORITY_ORDER: Record<TaskPriority, number> = {
  critical: 0,
  high: 1,
  medium: 2,
  low: 3,
};

/**
 * @description Collaborators of {@link TaskFlowService}
 * @interface TaskFlowDependencies
 * @category Tasks
 */
export interface TaskFlowDependencies {
  tasks: TaskService;
  runs: Pick<
    AgenticRunService,
    "start" | "continueRun" | "cancel" | "get" | "onRunEnd"
  >;
  profiles: Pick<AgentProfileService, "getStored" | "runtimeForRun">;
  sessions: SessionLogService;
  /** The owner of the human check of a wide agent, when wired. */
  permissions?: Pick<PermissionPresetService, "approveAgentStart">;
}

/**
 * @description Who ordered one change of a task
 * @summary `by` is `person`, `program`, or the id of an agent profile; `approve` is the
 * human check of a wide agent start.
 * @interface TaskOrder
 * @category Tasks
 */
export interface TaskOrder {
  by: string;
  approve?: () => Promise<unknown>;
}

/**
 * @description Where {@link TaskFlowService.assign} sends a task
 * @summary `agent` starts the agent in the queue of the task; `workflow` and `chat` run the
 * start the caller gives once the old route and run are stopped; `null` unassigns the task.
 * @typedef {object} TaskAssignTarget
 * @category Tasks
 */
export type TaskAssignTarget =
  | {
      kind: "agent";
      agentProfileId: string;
      /** Waits for the new run to finish before answering, as the start does. */
      wait?: boolean;
    }
  | {
      kind: "workflow";
      workflowId: string;
      /** Runs with the other checks of the change, before the old run is cancelled or anything is written; a throw leaves the task as it was. */
      check?: () => Promise<void>;
      /** Starts the workflow run and answers the run id to store on the task. */
      start: (task: TaskView) => Promise<{ runId: string }>;
    }
  | {
      kind: "chat";
      /** Creates the conversation and answers its session id to store on the task. */
      start: (task: TaskView) => Promise<{ sessionId: string }>;
    }
  | null;

/**
 * @description Decides what happens next to a task after a run ends or a person acts on it
 * @summary The only place that changes who has a task ({@link assign}). Starts a task on its
 * agent, continues the conversation when the run ended or was cut, reads the status line of
 * the report, retries a failed run, starts the tasks that waited for the ones that ended and
 * cancels the open tasks below a cancelled one. Two kinds of queue, never one inside the other:
 * one queue for each task, for what changes that one task, and one choosing queue for the whole
 * service, which reads, counts, chooses and claims and nothing else. `next()` enters the
 * choosing queue and starts each claimed task afterwards, in its own queue. No model is called
 * to decide any of it.
 * @class TaskFlowService
 * @extends Service
 * @category Tasks
 */
@service("harness-task-flow")
export class TaskFlowService extends Service {
  private deps!: TaskFlowDependencies;
  private readonly taskQueues = new Map<string, Promise<void>>();
  private choosing: Promise<void> = Promise.resolve();
  private readonly missingAsked = new Set<string>();
  private readonly cancelledByFlow = new Set<string>();

  /**
   * @description Store the collaborators and listen to the end of every run
   * @param {TaskFlowDependencies} deps - task store, runs, profiles, session log and permissions.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {function(): void} stops listening to the ends of runs.
   * @category Tasks
   * @memberOf module:harness/core/task
   */
  initialize(
    deps: TaskFlowDependencies,
    ...args: MaybeContextualArg<any>
  ): () => void {
    const { log } = this.logCtx(withHarnessContext(args), this.initialize);
    this.deps = deps;
    this.missingAsked.clear();
    this.cancelledByFlow.clear();
    const stop = deps.runs.onRunEnd((view) => {
      if (!view.taskId) return;
      const taskId = view.taskId;
      this.follow(this.enqueueTask(taskId, () => this.ended(view)));
    });
    log.info("Initialized task flow");
    return () => {
      stop();
    };
  }

  /**
   * @description Start a task on its agent, or continue the conversation of its run
   * @param {string} taskId - the task.
   * @param {TaskOrder & { force?: boolean }} order - who asks, the human check and a forced restart.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<TaskView>} the task settled in progress, or blocked when the program failed to start it.
   * @throws {TaskTransitionError} (409) when the task has no agent, has open needs, is held or was moved before the claim.
   * @category Tasks
   * @memberOf module:harness/core/task
   */
  async start(
    taskId: string,
    order: TaskOrder & { force?: boolean },
    ...args: MaybeContextualArg<any>
  ): Promise<TaskView> {
    await this.logCtx(args, "start", true);
    const id = String(taskId ?? "");
    return this.enqueueTask(id, () => this.startNow(id, order, ...args));
  }

  /**
   * @description Move a task through the flow
   * @summary To `in_progress` starts it, `done` from `in_review` approves it, `cancelled` cancels it;
   * leaving `in_progress` by hand to `todo` or `blocked` cancels its run first, and to `in_review`
   * lets the end of the run store only its report; any other move goes through the task store.
   * @param {string} taskId - the task.
   * @param {TaskStatus} status - the target status.
   * @param {TaskOrder} order - who asks.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<TaskView>} the moved task.
   * @category Tasks
   * @memberOf module:harness/core/task
   */
  async move(
    taskId: string,
    status: TaskStatus,
    order: TaskOrder,
    ...args: MaybeContextualArg<any>
  ): Promise<TaskView> {
    await this.logCtx(args, "move", true);
    const id = String(taskId ?? "");
    const moved = await this.enqueueTask(id, () =>
      this.moveNow(id, status, order, ...args)
    );
    if (status === "cancelled") {
      await this.cancelBelow(id, order, ...args);
      void this.follow(this.next(...args));
    } else if (status === "done") {
      void this.follow(this.next(...args));
    }
    return moved;
  }

  /**
   * @description Cancel a task, its run and the open tasks below it
   * @summary Stores the cancellation of the task in its own queue, then cancels each open
   * child in its own queue, deepest first, one after the other, and chooses what starts next.
   * @param {string} taskId - the task.
   * @param {TaskOrder & { reason?: string }} order - who asks and the reason of the stop.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<TaskView>} the cancelled task.
   * @category Tasks
   * @memberOf module:harness/core/task
   */
  async cancel(
    taskId: string,
    order: TaskOrder & { reason?: string },
    ...args: MaybeContextualArg<any>
  ): Promise<TaskView> {
    await this.logCtx(args, "cancel", true);
    const id = String(taskId ?? "");
    const cancelled = await this.enqueueTask(id, () =>
      this.cancelNow(id, order, ...args)
    );
    await this.cancelBelow(id, order, ...args);
    void this.follow(this.next(...args));
    return cancelled;
  }

  /**
   * @description Try a blocked or reviewed task again
   * @summary Only from `blocked` or `in_review` with no holder; resets the attempts and starts it.
   * @param {string} taskId - the task.
   * @param {TaskOrder} order - who asks.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<TaskView>} the task settled in progress, or blocked when the program failed to start it.
   * @throws {TaskTransitionError} (409) when the task is not blocked or in review, or has a holder.
   * @category Tasks
   * @memberOf module:harness/core/task
   */
  async retry(
    taskId: string,
    order: TaskOrder,
    ...args: MaybeContextualArg<any>
  ): Promise<TaskView> {
    await this.logCtx(args, "retry", true);
    const id = String(taskId ?? "");
    return this.enqueueTask(id, () => this.retryNow(id, order, ...args));
  }

  /**
   * @description Approve a task in review
   * @summary Only from `in_review` and with no open child; cancels a run still active, closes the task with a `status`
   * row in the thread and starts what waited.
   * @param {string} taskId - the task.
   * @param {TaskOrder & { note?: string }} order - who approves and an optional note.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<TaskView>} the done task.
   * @throws {TaskTransitionError} (409) when the task is not in review.
   * @category Tasks
   * @memberOf module:harness/core/task
   */
  async approve(
    taskId: string,
    order: TaskOrder & { note?: string },
    ...args: MaybeContextualArg<any>
  ): Promise<TaskView> {
    await this.logCtx(args, "approve", true);
    const id = String(taskId ?? "");
    const approved = await this.enqueueTask(id, () =>
      this.approveNow(id, order, ...args)
    );
    void this.follow(this.next(...args));
    return approved;
  }

  /**
   * @description Give a task to an agent, a workflow or a chat, or take it away
   * @summary The only place that changes who has a task. In the queue of the task: it reads
   * the task and refuses a closed one; checks what may refuse (the agent exists, the open
   * needs of an agent start, the human check of a wide agent, the check a workflow target
   * gives); stops what the task had (an active run is cancelled, a claim not yet started is lost); writes the new route once,
   * with `runId` and `sessionId` clear, `todo` when the old status was `in_progress`,
   * `blocked` or `in_review`, and a new holder for an agent (the old one is gone); then starts
   * an agent as {@link start} (waiting for its run when the target asks to), runs the start
   * given for a workflow or a chat and stores the run or session it answers. A refusal
   * leaves the old route, run and holder as they were.
   * @param {string} taskId - the task.
   * @param {TaskAssignTarget} target - the agent, workflow or chat to give it to, or `null` to unassign.
   * @param {TaskOrder} order - who asks and the human check.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<TaskView>} the task with its new route.
   * @throws {TaskTransitionError} (409) when the task is done or cancelled, or a check refuses the change.
   * @category Tasks
   * @memberOf module:harness/core/task
   */
  async assign(
    taskId: string,
    target: TaskAssignTarget,
    order: TaskOrder,
    ...args: MaybeContextualArg<any>
  ): Promise<TaskView> {
    await this.logCtx(args, "assign", true);
    const id = String(taskId ?? "");
    return this.enqueueTask(id, () => this.assignNow(id, target, order, ...args));
  }

  private enqueueTask<T>(taskId: string, work: () => Promise<T>): Promise<T> {
    return this.serial(this.taskQueues, taskId, work);
  }

  private serial<T>(
    queues: Map<string, Promise<void>>,
    key: string,
    work: () => Promise<T>
  ): Promise<T> {
    const previous = queues.get(key) ?? Promise.resolve();
    const result = previous.then(work, work);
    const tail = result.then(
      () => undefined,
      () => undefined
    );
    queues.set(key, tail);
    void tail.then(() => {
      if (queues.get(key) === tail) queues.delete(key);
    });
    return result;
  }

  private choose<T>(work: () => Promise<T>): Promise<T> {
    const previous = this.choosing;
    const result = previous.then(work, work);
    this.choosing = result.then(
      () => undefined,
      () => undefined
    );
    return result;
  }

  private follow(work: Promise<unknown>): void {
    void work.catch((error: unknown) => {
      const { log } = this.logCtx(withHarnessContext([]), this.follow);
      log.error("Task flow step failed", error);
    });
  }

  /** Cancels a run and remembers it as the flow's own only when the run was active. */
  private async cancelRun(
    runId: string,
    reason: string | undefined,
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    const result = await this.deps.runs.cancel(runId, reason, ...args);
    if (result?.cancelled) this.cancelledByFlow.add(runId);
  }

  private async assignNow(
    taskId: string,
    target: TaskAssignTarget,
    order: TaskOrder,
    ...args: MaybeContextualArg<any>
  ): Promise<TaskView> {
    const task = await this.deps.tasks.get(taskId, ...args);
    if (task.status === "done" || task.status === "cancelled") {
      throw new TaskTransitionError(
        `Task "${taskId}" cannot be claimed from ${task.status}`
      );
    }
    const approveOnce = this.memoizedApproval(order);
    if (target?.kind === "agent") {
      const runtime = await this.deps.profiles.runtimeForRun(
        target.agentProfileId,
        undefined,
        ...args
      );
      await this.assertNoOpenNeeds(taskId, ...args);
      await this.checkApproval(order, runtime.approvalMode, approveOnce);
    }
    if (target?.kind === "workflow" && target.check) {
      await target.check();
    }
    if (task.runId) {
      await this.cancelRun(task.runId, undefined, ...args);
    }
    const agentTarget = target?.kind === "agent";
    const reset =
      task.status === "in_progress" ||
      task.status === "blocked" ||
      task.status === "in_review"
        ? "todo"
        : undefined;
    // An agent route claims the task in the same write, so the choosing queue never sees a
    // free slot while the new run starts; every other target frees it here.
    const holder = agentTarget ? `flow-${randomUUID()}` : null;
    await this.deps.tasks.settle(
      taskId,
      {
        agentProfileId: target?.kind === "agent" ? target.agentProfileId : null,
        workflowId: target?.kind === "workflow" ? target.workflowId : null,
        sessionId: null,
        runId: null,
        holder,
        ...(reset ? { status: reset } : {}),
      },
      ...args
    );
    if (!target) return this.deps.tasks.get(taskId, ...args);
    if (target.kind === "agent") {
      return this.runStart(
        taskId,
        order,
        holder as string,
        target.wait === true,
        ...args
      );
    }
    const fresh = await this.deps.tasks.get(taskId, ...args);
    if (target.kind === "workflow") {
      const started = await target.start(fresh);
      return this.deps.tasks.setRoute(
        taskId,
        { runId: started.runId },
        ...args
      );
    }
    const started = await target.start(fresh);
    return this.deps.tasks.setRoute(
      taskId,
      { sessionId: started.sessionId },
      ...args
    );
  }

  private async startNow(
    taskId: string,
    order: TaskOrder & { force?: boolean },
    ...args: MaybeContextualArg<any>
  ): Promise<TaskView> {
    return this.runStart(taskId, order, undefined, false, ...args);
  }

  private memoizedApproval(
    order: TaskOrder
  ): (() => Promise<unknown>) | undefined {
    const approve = order.approve;
    if (!approve) return undefined;
    let called: Promise<unknown> | undefined;
    return () => {
      called ??= approve();
      return called;
    };
  }

  private approveFor(
    task: TaskView,
    order: TaskOrder,
    approveOnce: (() => Promise<unknown>) | undefined
  ): (() => Promise<unknown>) | undefined {
    if (order.by === "person") return approveOnce;
    if (task.requesterSessionId) return undefined;
    return async () => {
      throw new TaskTransitionError(
        "This agent has a wider mode: start it yourself"
      );
    };
  }

  private assertAgent(task: TaskView): void {
    if (!task.agentProfileId) {
      throw new TaskTransitionError("Choose an agent first");
    }
  }

  private async assertNoOpenNeeds(
    taskId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    const open = (await this.deps.tasks.dependenciesOf(taskId, ...args)).filter(
      (need) => need.status !== "done"
    );
    if (open.length > 0) {
      throw new TaskTransitionError(
        `Waits for: ${open.map((need) => need.title).join(", ")}`
      );
    }
  }

  private async checkApproval(
    order: TaskOrder,
    mode: string | undefined,
    approve: (() => Promise<unknown>) | undefined
  ): Promise<void> {
    if (order.by !== "person" || !approve || !mode) return;
    const permissions =
      this.deps.permissions ??
      Service.get<PermissionPresetService>("harness-permissions");
    await permissions.approveAgentStart(
      mode as Parameters<PermissionPresetService["approveAgentStart"]>[0],
      approve
    );
  }

  private async runStart(
    taskId: string,
    order: TaskOrder & { force?: boolean },
    preclaimed: string | undefined,
    wait: boolean,
    ...args: MaybeContextualArg<any>
  ): Promise<TaskView> {
    const task = await this.deps.tasks.get(taskId, ...args);
    const originalStatus = task.status;
    const fallbackStatus: TaskStatus =
      originalStatus === "in_progress" ? "todo" : originalStatus;
    const force = Boolean(order.force) && !preclaimed;
    const approveOnce = this.memoizedApproval(order);
    let holder = preclaimed;

    if (preclaimed) {
      if (
        (task.status !== "todo" && task.status !== "backlog") ||
        task.holder !== preclaimed
      ) {
        return task;
      }
    } else {
      this.assertAgent(task);
      if (force) {
        // Every check that may refuse happens before the old run is cancelled or any field cleared.
        const runtime = await this.deps.profiles.runtimeForRun(
          task.agentProfileId!,
          undefined,
          ...args
        );
        await this.assertNoOpenNeeds(taskId, ...args);
        await this.checkApproval(order, runtime.approvalMode, approveOnce);
        const current = await this.deps.tasks.get(taskId, ...args);
        if (!CLAIMABLE.includes(current.status)) {
          throw new TaskTransitionError(
            `Task "${taskId}" cannot be claimed from ${current.status}`
          );
        }
        holder = `flow-${randomUUID()}`;
        if (current.runId) {
          await this.cancelRun(current.runId, undefined, ...args);
        }
        await this.deps.tasks.settle(
          taskId,
          {
            holder,
            runId: null,
            sessionId: null,
            ...(current.status === "in_progress" ? { status: "todo" } : {}),
            expectedHolder: current.holder ?? null,
          },
          ...args
        );
      } else {
        holder = `flow-${randomUUID()}`;
        await this.deps.tasks.claim(
          taskId,
          { holder, from: ["backlog", "todo", "blocked", "in_review"] },
          ...args
        );
      }
    }

    try {
      if (preclaimed) this.assertAgent(task);
      if (!force) {
        await this.deps.profiles.runtimeForRun(
          task.agentProfileId!,
          undefined,
          ...args
        );
        await this.assertNoOpenNeeds(taskId, ...args);
      }
      const fresh = await this.deps.tasks.get(taskId, ...args);
      if (
        fresh.holder !== holder ||
        fresh.status === "done" ||
        fresh.status === "cancelled"
      ) {
        return fresh;
      }
      if (preclaimed && fresh.status !== "todo" && fresh.status !== "backlog") {
        return fresh;
      }
      this.assertAgent(fresh);
      const prompt = await this.promptOf(fresh, ...args);
      let started: { runId: string; rootSessionId: string };
      if (force || !fresh.runId) {
        const approve = this.approveFor(fresh, order, approveOnce);
        started = await this.deps.runs.start(
          {
            taskId,
            rootAgentId: fresh.agentProfileId!,
            prompt,
            label: fresh.title,
            ...(wait ? { wait: true } : {}),
            ...(fresh.workspaceId ? { workspaceId: fresh.workspaceId } : {}),
            ...(fresh.requesterSessionId
              ? { parentSessionId: fresh.requesterSessionId }
              : {}),
            ...(fresh.projectId ? { projectId: fresh.projectId } : {}),
            ...(approve ? { approve } : {}),
          },
          ...args
        );
      } else {
        started = await this.deps.runs.continueRun(
          fresh.runId,
          {
            prompt,
            messageId: `task-${randomUUID()}`,
            source: { kind: "task", taskId },
          },
          ...args
        );
      }
      const after = await this.deps.tasks.get(taskId, ...args);
      if (after.status === "cancelled") {
        await this.cancelRun(started.runId, undefined, ...args);
        return await this.deps.tasks.settle(
          taskId,
          { runId: started.runId },
          ...args
        );
      }
      return await this.deps.tasks.settle(
        taskId,
        {
          runId: started.runId,
          sessionId: started.rootSessionId,
          status: "in_progress",
        },
        ...args
      );
    } catch (error: unknown) {
      return this.failStart(taskId, order, fallbackStatus, error, ...args);
    }
  }

  /** One private method leaves a failed start out of `in_progress` and free. */
  private async failStart(
    taskId: string,
    order: TaskOrder,
    fallbackStatus: TaskStatus,
    error: unknown,
    ...args: MaybeContextualArg<any>
  ): Promise<TaskView> {
    const reason = error instanceof Error ? error.message : String(error);
    try {
      await this.deps.tasks.say(
        { taskId, kind: "warning", author: order.by, text: reason },
        ...args
      );
    } catch {
      // A failed warning never hides why the start failed.
    }
    if (order.by === "person") {
      await this.deps.tasks.settle(
        taskId,
        {
          status: fallbackStatus === "in_progress" ? "todo" : fallbackStatus,
          holder: null,
        },
        ...args
      );
      throw error;
    }
    if (fallbackStatus === "backlog") {
      await this.deps.tasks.settle(taskId, { status: "todo" }, ...args);
    }
    return await this.deps.tasks.settle(
      taskId,
      {
        status: "blocked",
        holder: null,
        waiting: {
          on: "person",
          who: "person",
          why: `It could not start: ${reason}`,
        },
      },
      ...args
    );
  }

  private async promptOf(
    task: TaskView,
    ...args: MaybeContextualArg<any>
  ): Promise<string> {
    const lines: string[] = [`Title: ${task.title}`];
    if (task.description) lines.push("", task.description);
    if (task.acceptance?.length) {
      lines.push("", "Criteria:");
      for (const item of task.acceptance) lines.push(`- ${item}`);
    }
    const done = (await this.deps.tasks.dependenciesOf(task.id, ...args)).filter(
      (need) => need.status === "done"
    );
    if (done.length) {
      lines.push("", "Done needs:");
      for (const need of done) {
        const thread = await this.deps.tasks
          .thread(need.id, ...args)
          .catch(() => []);
        const report = [...thread]
          .reverse()
          .find((row) => row.kind === "report");
        const line = this.lastStatusLineOf(report?.text ?? "");
        lines.push(`- ${need.title}${line ? `: ${line}` : ""}`);
      }
    }
    lines.push("", PROMPT_END);
    return lines.join("\n");
  }

  private lastStatusLineOf(text: string): string {
    return (
      text
        .split(/\r?\n/)
        .map((line) => line.trim())
        .reverse()
        .find((line) => line.length > 0) ?? ""
    );
  }

  private async ended(
    view: AgenticRunView,
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    const taskId = view.taskId;
    if (!taskId) return;
    const byFlow =
      view.status === "cancelled"
        ? this.cancelledByFlow.delete(view.runId)
        : false;
    const task = await this.deps.tasks.get(taskId, ...args);
    if (task.runId !== view.runId) return;
    const rowId = `report-${view.runId}-${view.turn}`;
    const thread = await this.deps.tasks.thread(taskId, ...args);
    if (thread.some((row) => row.id === rowId)) return;
    const current = await this.deps.runs.get(view.runId, ...args);
    if (view.turn < current.turn) return;
    try {
      await this.deps.tasks.say(
        {
          id: rowId,
          taskId,
          kind: "report",
          author: view.rootAgentId,
          text: view.content ?? view.error ?? "",
        },
        ...args
      );
    } catch (error: unknown) {
      const { log } = (await this.logCtx(args, "ended", true)).for(this.ended);
      log.error("Could not store the report of a task run", error);
    }
    if (task.status !== "in_progress") return;
    const holder = task.holder;
    if (view.status === "done") {
      const ending = readStatusLine(view.content ?? "");
      if (ending.status === "done") {
        await this.deps.tasks.settle(
          taskId,
          {
            status: "in_review",
            holder: null,
            waiting: {
              on: "person",
              who: "person",
              why: "Ready for approval",
            },
            attempts: 0,
          },
          ...args
        );
        return;
      }
      if (ending.status === "blocked" || ending.status === "question") {
        const waiting: TaskWaiting =
          ending.status === "blocked"
            ? { on: "external", who: "person", why: ending.reason }
            : { on: "person", who: "person", why: ending.reason };
        await this.deps.tasks.settle(
          taskId,
          {
            status: ending.status === "blocked" ? "blocked" : "in_review",
            holder: null,
            waiting,
          },
          ...args
        );
        return;
      }
      if (!this.missingAsked.has(view.runId)) {
        this.missingAsked.add(view.runId);
        await this.continueTask(
          task,
          view.runId,
          MISSING_STATUS_PROMPT,
          holder,
          ...args
        );
        return;
      }
      await this.failed(task, "The report has no status line", ...args);
      return;
    }
    if (view.status === "error") {
      await this.failed(task, view.error ?? "The run failed", ...args);
      return;
    }
    if (view.status === "cancelled") {
      if (byFlow) return;
      if (this.deps.sessions.isClosing()) return;
      await this.deps.tasks.settle(
        taskId,
        {
          status: "blocked",
          holder: null,
          waiting: {
            on: "person",
            who: "person",
            why: "Stopped from its conversation",
          },
        },
        ...args
      );
      return;
    }
    await this.failed(task, view.error ?? "The run stopped", ...args);
  }

  private async continueTask(
    task: TaskView,
    runId: string,
    prompt: string,
    holder: string | undefined,
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    const fresh = await this.deps.tasks.get(task.id, ...args);
    if (
      !holder ||
      fresh.holder !== holder ||
      fresh.status !== "in_progress" ||
      fresh.runId !== runId
    ) {
      return;
    }
    try {
      await this.deps.runs.continueRun(
        runId,
        {
          prompt,
          messageId: `task-${randomUUID()}`,
          source: { kind: "task", taskId: task.id },
        },
        ...args
      );
    } catch (error: unknown) {
      const reason = error instanceof Error ? error.message : String(error);
      await this.deps.tasks.settle(
        task.id,
        {
          status: "blocked",
          holder: null,
          waiting: {
            on: "person",
            who: "person",
            why: `It could not continue: ${reason}`,
          },
        },
        ...args
      );
    }
  }

  private async failed(
    task: TaskView,
    why: string,
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    const attempts = (task.attempts ?? 0) + 1;
    if (attempts < MAX_FAILURES && task.runId) {
      await this.deps.tasks.settle(task.id, { attempts }, ...args);
      await this.continueTask(
        task,
        task.runId,
        `The last run stopped: ${why}. Check what is already done, do not repeat it, and go on.`,
        task.holder,
        ...args
      );
      return;
    }
    await this.deps.tasks.settle(
      task.id,
      {
        attempts,
        status: "blocked",
        holder: null,
        waiting: {
          on: "person",
          who: "person",
          why: `Failed ${MAX_FAILURES} times: ${why}`,
        },
      },
      ...args
    );
  }

  private async moveNow(
    taskId: string,
    status: TaskStatus,
    order: TaskOrder,
    ...args: MaybeContextualArg<any>
  ): Promise<TaskView> {
    const task = await this.deps.tasks.get(taskId, ...args);
    if (status === "in_progress") {
      return this.startNow(taskId, order, ...args);
    }
    if (status === "done" && task.status === "in_review") {
      return this.approveNow(taskId, order, ...args);
    }
    if (status === "cancelled") {
      return this.cancelNow(taskId, order, ...args);
    }
    if (
      task.status === "in_progress" &&
      (status === "todo" || status === "blocked" || status === "in_review")
    ) {
      if (status !== "in_review" && task.runId) {
        await this.cancelRun(task.runId, undefined, ...args);
      }
      if (task.holder) {
        await this.deps.tasks.release(taskId, task.holder, ...args);
      }
      return this.deps.tasks.transition(taskId, status, ...args);
    }
    return this.deps.tasks.transition(taskId, status, ...args);
  }

  private async cancelNow(
    taskId: string,
    order: TaskOrder & { reason?: string },
    ...args: MaybeContextualArg<any>
  ): Promise<TaskView> {
    const task = await this.deps.tasks.get(taskId, ...args);
    if (task.status === "done") {
      return this.deps.tasks.transition(taskId, "cancelled", ...args);
    }
    if (task.status === "cancelled") return task;
    if (task.runId) {
      await this.cancelRun(task.runId, order.reason, ...args);
    }
    return this.deps.tasks.transition(taskId, "cancelled", ...args);
  }

  private async cancelBelow(
    taskId: string,
    order: TaskOrder & { reason?: string },
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    const below = await this.descendants(taskId, ...args);
    for (const childId of below) {
      await this.enqueueTask(childId, async () => {
        const child = await this.deps.tasks.get(childId, ...args);
        if (child.status === "done" || child.status === "cancelled") return;
        await this.cancelNow(childId, order, ...args);
      });
    }
  }

  private async descendants(
    taskId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<string[]> {
    const graph = await this.deps.tasks.graph({}, ...args);
    const dependents = new Map<string, string[]>();
    for (const edge of graph.edges) {
      if (edge.kind !== "decomposes") continue;
      const list = dependents.get(edge.from) ?? [];
      list.push(edge.to);
      dependents.set(edge.from, list);
    }
    const depth = new Map<string, number>();
    const queue: Array<{ id: string; depth: number }> = [{ id: taskId, depth: 0 }];
    while (queue.length > 0) {
      const current = queue.shift()!;
      for (const nextId of dependents.get(current.id) ?? []) {
        if (depth.has(nextId) || nextId === taskId) continue;
        depth.set(nextId, current.depth + 1);
        queue.push({ id: nextId, depth: current.depth + 1 });
      }
    }
    return [...depth.entries()]
      .sort((left, right) => right[1] - left[1])
      .map(([id]) => id);
  }

  private async retryNow(
    taskId: string,
    order: TaskOrder,
    ...args: MaybeContextualArg<any>
  ): Promise<TaskView> {
    const task = await this.deps.tasks.get(taskId, ...args);
    if (
      (task.status !== "blocked" && task.status !== "in_review") ||
      task.holder
    ) {
      throw new TaskTransitionError(
        `Task "${taskId}" cannot be retried from ${task.status}${task.holder ? " while it is held" : ""}`
      );
    }
    await this.deps.tasks.settle(taskId, { attempts: 0 }, ...args);
    return this.startNow(taskId, order, ...args);
  }

  private async approveNow(
    taskId: string,
    order: TaskOrder & { note?: string },
    ...args: MaybeContextualArg<any>
  ): Promise<TaskView> {
    const task = await this.deps.tasks.get(taskId, ...args);
    if (task.status !== "in_review") {
      throw new TaskTransitionError(
        `Task "${taskId}" cannot be approved from ${task.status}`
      );
    }
    await this.deps.tasks.assertCompletable(taskId, ...args);
    if (task.runId) {
      await this.cancelRun(task.runId, undefined, ...args);
    }
    const approved = await this.deps.tasks.transition(
      taskId,
      "done",
      ...args
    );
    await this.deps.tasks.say(
      {
        taskId,
        kind: "status",
        author: order.by,
        text: order.note
          ? `Approved by ${order.by}: ${order.note}`
          : `Approved by ${order.by}`,
      },
      ...args
    );
    return approved;
  }

  private async next(...args: MaybeContextualArg<any>): Promise<void> {
    const claimed = await this.choose(async () => {
      const tasks = await this.deps.tasks.list({}, ...args);
      const graph = await this.deps.tasks.graph({}, ...args);
      const nodes = new Map(graph.nodes.map((node) => [node.id, node]));
      const needs = new Map<string, string[]>();
      for (const edge of graph.edges) {
        if (edge.kind !== "depends") continue;
        const list = needs.get(edge.from) ?? [];
        list.push(edge.to);
        needs.set(edge.from, list);
      }
      for (const task of tasks) {
        if (task.status !== "todo") continue;
        const ids = needs.get(task.id) ?? [];
        if (!ids.length) continue;
        const cancelled = ids
          .map((id) => nodes.get(id))
          .find((node) => node?.status === "cancelled");
        if (!cancelled) continue;
        try {
          await this.deps.tasks.settle(
            task.id,
            {
              status: "blocked",
              waiting: {
                on: "task",
                who: cancelled.id,
                why: `${cancelled.title} was cancelled`,
              },
            },
            ...args
          );
        } catch (error: unknown) {
          if (!(error instanceof TaskTransitionError)) throw error;
        }
      }
      const running = new Map<string, number>();
      for (const task of tasks) {
        if (task.status !== "in_progress" && !task.holder) continue;
        const requester = task.requesterSessionId ?? "";
        running.set(requester, (running.get(requester) ?? 0) + 1);
      }
      const candidates = tasks
        .filter((task) => {
          if (task.status !== "todo" || !task.agentProfileId) return false;
          const ids = needs.get(task.id) ?? [];
          if (!ids.length) return false;
          return ids.every((id) => {
            const node = nodes.get(id);
            return node?.status === "done";
          });
        })
        .sort((left, right) => {
          const priority =
            PRIORITY_ORDER[left.priority] - PRIORITY_ORDER[right.priority];
          if (priority !== 0) return priority;
          return left.createdAt - right.createdAt;
        });
      const picked: Array<{ taskId: string; holder: string }> = [];
      for (const task of candidates) {
        const requester = task.requesterSessionId ?? "";
        if ((running.get(requester) ?? 0) >= TASKS_AT_ONCE) continue;
        const holder = `flow-${randomUUID()}`;
        try {
          await this.deps.tasks.claim(task.id, { holder, from: ["todo"] }, ...args);
        } catch (error: unknown) {
          if (error instanceof TaskTransitionError) continue;
          throw error;
        }
        running.set(requester, (running.get(requester) ?? 0) + 1);
        picked.push({ taskId: task.id, holder });
      }
      return picked;
    });
    for (const entry of claimed) {
      void this.follow(
        this.enqueueTask(entry.taskId, () =>
          this.runStart(
            entry.taskId,
            { by: "program" },
            entry.holder,
            false,
            ...args
          )
        )
      );
    }
  }
}
