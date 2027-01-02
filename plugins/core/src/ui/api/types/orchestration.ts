import type { HarnessCostRow } from "../cost-types";
import type { CostLine, TaskStatus } from "./tasks";

/**
 * @description One task of an orchestration in its usage
 * @summary Every task of the orchestration, also one with no call; `reports`
 * is how many reports its agent ended (rows `report` of its thread) and
 * `rounds` its review rounds.
 * @interface OrchestrationUsageTask
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface OrchestrationUsageTask {
  taskId: string;
  title: string;
  status: TaskStatus;
  reports: number;
  rounds: number;
}

/**
 * @description What an orchestration spent, by task, by agent and by model
 * @summary `rows` are the stored calls of the lead and of the tasks, once
 * each, with the `taskId` of each call resolved to its task and added up; a
 * row with no `taskId` is of a lead whose conversation has no main task yet.
 * `finished` counts the tasks `done` that have no subtask; `costPerFinished` is
 * the total by that number, only when it is above 0 and every price is known.
 * @interface OrchestrationUsage
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface OrchestrationUsage {
  rows: HarnessCostRow[];
  tasks: OrchestrationUsageTask[];
  finished: number;
  costPerFinished?: { amount: number; currency: string };
}

/**
 * @description One past orchestration of a workspace, as the page History lists it
 * @summary `state` comes from its last main task: `done` when it ended, `waits`
 * when it is `in_review` or `blocked` waiting for the person, any other or none
 * `open`. `total` counts the tasks that are not divided and not cancelled; `done`
 * of them are `done`. `teamName` is absent when the team was deleted; `cost` is
 * absent when the orchestration made no call.
 * @interface OrchestrationRow
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface OrchestrationRow {
  sessionId: string;
  title: string;
  teamName?: string;
  createdAt: number;
  archived: boolean;
  state: "open" | "waits" | "done";
  done: number;
  total: number;
  cost?: CostLine;
}

/**
 * @description One page of the past orchestrations of a workspace
 * @interface OrchestrationPage
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface OrchestrationPage {
  rows: OrchestrationRow[];
  total: number;
}
