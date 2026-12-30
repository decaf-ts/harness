import "reflect-metadata";
import type { MaybeContextualArg } from "@decaf-ts/core";
import { Logging } from "@decaf-ts/logging";
import { COST_ROW_EVENT_TYPE } from "../../core/cost/CostService";
import type { CostRow } from "../../core/cost/CostRow";
import type { EventBus } from "../../core/events/EventBus";
import { TaskTransitionError } from "../../core/task/errors";
import type { TaskFlowService } from "../../core/task/TaskFlowService";
import type { TaskService } from "../../core/task/TaskService";
import type { TaskPriority, TaskView } from "../../core/task/types";
import {
  BUDGET_ALERT_CHANNEL,
  BUDGET_CHANGED_CHANNEL,
  type BudgetAlertRecord,
  type BudgetService,
} from "./BudgetService";

const log = Logging.for("HarnessBudgetWatch");

/** Order of the priorities of the tasks that wait for the budget. */
const PRIORITY_ORDER: Record<TaskPriority, number> = {
  critical: 0,
  high: 1,
  medium: 2,
  low: 3,
};

/**
 * @description Payload of `budget/alert` on the event bus
 * @summary One limit of one layer that reached its alert or its end.
 * @interface BudgetAlertPayload
 * @category Budget
 */
export interface BudgetAlertPayload {
  scope: "company" | "project";
  projectId?: string;
  name: string;
  limit: string;
  state: "warning" | "hard-stop";
  ask: boolean;
}

/**
 * @description Collaborators of {@link BudgetWatch}
 * @interface BudgetWatchDependencies
 * @category Budget
 */
export interface BudgetWatchDependencies {
  budget: Pick<BudgetService, "alertRecords" | "markAlerted">;
  bus: Pick<EventBus, "register" | "dispatch">;
  flow: Pick<TaskFlowService, "retry">;
  tasks: Pick<TaskService, "list">;
  /** Clock of the service; `Date.now` when absent. */
  now?: () => number;
}

/** Local midnight after an instant. */
function nextLocalMidnight(now: number): number {
  const date = new Date(now);
  return new Date(
    date.getFullYear(),
    date.getMonth(),
    date.getDate() + 1,
    0,
    0,
    0,
    0
  ).getTime();
}

function whyOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * @description Tells once when a budget limit reaches its alert or its end, and goes on
 * @summary Listens to `cost/row`; many calls of one tick make one look, at the
 * layer of the installation and at the ones of the projects of those calls,
 * nothing else. For each limit at `warning` or `hard-stop` whose value in
 * `alerted` is another one, stores the value first and then dispatches
 * `budget/alert`; from `hard-stop` back to `warning` in the same period nothing
 * is told. Listens to `budget/changed` to look at every layer again and to
 * start the tasks that waited in `todo` for the budget, by priority and then by
 * age, through `flow.retry(id, { by: "program" })`; a still-reached
 * `TaskTransitionError` is left. One `setTimeout` to the next local midnight
 * (`unref`) dispatches `budget/changed` and calls {@link resumeWaiting}, armed
 * again each time. A failure is logged and never touches a call.
 * @class BudgetWatch
 * @category Budget
 */
export class BudgetWatch {
  private readonly now: () => number;
  private stopCurrent?: () => void;
  private resuming: Promise<void> = Promise.resolve();

  constructor(private readonly deps: BudgetWatchDependencies) {
    this.now = deps.now ?? (() => Date.now());
  }

  /**
   * @description Start listening and arm the midnight timer
   * @summary Stops a previous start of this instance first.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @return {() => void} stops listening and clears the timers of this start.
   * @category Budget
   */
  start(...args: MaybeContextualArg<any>[]): () => void {
    this.stop();
    let stopped = false;
    let immediate: ReturnType<typeof setImmediate> | null = null;
    let midnight: ReturnType<typeof setTimeout> | null = null;
    let pendingAll = false;
    let pendingCost = false;
    const pendingProjects = new Set<string>();
    let running: Promise<void> | null = null;

    const warn = (message: string, error?: unknown): void => {
      log.warn(message, error === undefined ? undefined : { error: whyOf(error) });
    };

    const tell = async (record: BudgetAlertRecord): Promise<void> => {
      const value = `${record.period}:${record.state}`;
      if (record.alerted === value) return;
      if (
        record.state === "warning" &&
        record.alerted === `${record.period}:hard-stop`
      ) {
        return;
      }
      await this.deps.budget.markAlerted(
        record.scope,
        record.projectId ?? null,
        record.limit,
        value,
        ...args
      );
      const payload: BudgetAlertPayload = {
        scope: record.scope,
        ...(record.projectId ? { projectId: record.projectId } : {}),
        name: record.name,
        limit: record.limit,
        state: record.state,
        ask: record.ask,
      };
      await this.deps.bus.dispatch(BUDGET_ALERT_CHANNEL, payload, ...args);
    };

    const look = async (all: boolean, projects: string[]): Promise<void> => {
      const records = await this.deps.budget.alertRecords(
        all ? undefined : projects,
        ...args
      );
      for (const record of records) {
        if (stopped) return;
        try {
          await tell(record);
        } catch (error: unknown) {
          warn("Could not tell a budget alert", error);
        }
      }
    };

    const runLook = async (): Promise<void> => {
      if (stopped) return;
      if (running) return;
      const all = pendingAll;
      const fromCost = pendingCost;
      const projects = [...pendingProjects];
      pendingAll = false;
      pendingCost = false;
      pendingProjects.clear();
      if (!all && !fromCost) return;
      running = (async () => {
        try {
          await look(all, projects);
        } catch (error: unknown) {
          warn("The budget alert look failed", error);
        }
      })();
      await running;
      running = null;
      if (!stopped && (pendingAll || pendingCost)) schedule();
    };

    const schedule = (): void => {
      if (stopped || immediate) return;
      immediate = setImmediate(() => {
        immediate = null;
        void runLook();
      });
    };

    const onCost = (row: CostRow): void => {
      if (stopped) return;
      pendingCost = true;
      if (row?.projectId) pendingProjects.add(row.projectId);
      schedule();
    };

    const onChanged = (): void => {
      if (stopped) return;
      pendingAll = true;
      schedule();
      void this.resumeWaiting(...args).catch((error: unknown) =>
        warn("Could not start the tasks that waited for the budget", error)
      );
    };

    const armMidnight = (): void => {
      if (stopped) return;
      const now = this.now();
      const delay = Math.max(0, nextLocalMidnight(now) - now);
      midnight = setTimeout(() => {
        midnight = null;
        if (stopped) return;
        void (async () => {
          try {
            await this.deps.bus.dispatch(
              BUDGET_CHANGED_CHANNEL,
              { reason: "midnight" },
              ...args
            );
          } catch (error: unknown) {
            warn("Could not announce the new day", error);
          }
          try {
            await this.resumeWaiting(...args);
          } catch (error: unknown) {
            warn("Could not start the tasks that waited for the budget", error);
          }
          armMidnight();
        })();
      }, delay);
      (midnight as { unref?: () => void }).unref?.();
    };

    const stopCost = this.deps.bus.register(
      COST_ROW_EVENT_TYPE,
      "emit",
      onCost,
      ...args
    );
    const stopChanged = this.deps.bus.register(
      BUDGET_CHANGED_CHANNEL,
      "emit",
      onChanged,
      ...args
    );
    armMidnight();
    const stop = (): void => {
      if (stopped) return;
      stopped = true;
      stopCost();
      stopChanged();
      if (immediate) {
        clearImmediate(immediate);
        immediate = null;
      }
      if (midnight) {
        clearTimeout(midnight);
        midnight = null;
      }
    };
    this.stopCurrent = stop;
    return stop;
  }

  /**
   * @description Stop listening and clear the timers of the last start
   * @return {void}
   * @category Budget
   */
  stop(): void {
    const stop = this.stopCurrent;
    this.stopCurrent = undefined;
    stop?.();
  }

  /**
   * @description Start the tasks that wait in `todo` for the budget
   * @summary One pass at a time: each task in `todo` with `waiting.on`
   * `budget`, by priority and then by age, started again through
   * `flow.retry(id, { by: "program" })`. A limit still reached answers
   * `TaskTransitionError`, which is left; any other failure is logged. A task
   * `blocked` by the budget is not touched.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @return {Promise<void>} resolves when the pass ended.
   * @category Budget
   */
  resumeWaiting(...args: MaybeContextualArg<any>[]): Promise<void> {
    const pass = this.resuming.then(async () => {
      let tasks: TaskView[];
      try {
        tasks = await this.deps.tasks.list({ status: "todo" }, ...args);
      } catch (error: unknown) {
        log.warn("Could not read the tasks that waited for the budget", {
          error: whyOf(error),
        });
        return;
      }
      const waiting = tasks
        .filter((task) => task.waiting?.on === "budget")
        .sort((left, right) => {
          const priority =
            (PRIORITY_ORDER[left.priority] ?? 2) -
            (PRIORITY_ORDER[right.priority] ?? 2);
          if (priority !== 0) return priority;
          return (
            left.createdAt - right.createdAt ||
            left.id.localeCompare(right.id)
          );
        });
      for (const task of waiting) {
        try {
          await this.deps.flow.retry(task.id, { by: "program" }, ...args);
        } catch (error: unknown) {
          if (error instanceof TaskTransitionError) continue;
          log.warn("Could not start a task that waited for the budget", {
            taskId: task.id,
            error: whyOf(error),
          });
        }
      }
    });
    this.resuming = pass.catch(() => undefined);
    return pass;
  }
}
