import type { CostRow } from "../cost/CostRow";
import { foldGroups, type CostGroup } from "../cost/days";
import { sumCost, taskOfRow } from "./cost";
import { OFF_BOARD_KINDS, type TaskStatus, type TaskView } from "./types";

/**
 * @description What an orchestration spent, by task, by agent and by model
 * @summary `rows` are the calls of the lead and of the tasks of the
 * orchestration, once each, with the `taskId` of each call set to the one of
 * {@link taskOfRow} (the calls of the lead before its first main task go to
 * that one, with its own calls and not the ones below it) and added up by
 * {@link foldGroups}.
 * @interface OrchestrationUsage
 * @category Tasks
 */
export interface OrchestrationUsage {
  /** The calls equal in day, task, agent, provider, model, currency and known price, added up (`foldGroups`). */
  rows: CostGroup[];
  /** Every task of the orchestration, also one with no call. A row of `rows` with no `taskId` is of a lead whose conversation has no main task yet. */
  tasks: {
    taskId: string;
    title: string;
    status: TaskStatus;
    reports: number;
    rounds: number;
  }[];
  finished: number;
  costPerFinished?: { amount: number; currency: string };
}

/**
 * @description What an orchestration spent, by task, by agent and by model
 * @summary The calls that count are the ones of the lead conversation or of
 * one of the tasks, once each. Each call takes the `taskId` of
 * {@link taskOfRow}, so the sum by task, by agent, by model and the total are
 * the same number. `finished` counts the tasks `done` that have no subtask;
 * `costPerFinished` is the total by that number, only when it is above 0 and
 * every price is known.
 * @param {object} input - the lead conversation, the stored calls, the tasks of the orchestration and their report counts.
 * @param {string} input.sessionId - conversation of the lead.
 * @param {readonly CostRow[]} input.rows - every stored call (`CostService.all`).
 * @param {readonly TaskView[]} input.tasks - the tasks of the orchestration (`TaskService.list`).
 * @param {ReadonlyMap<string, number>} input.reports - reports of each task (`TaskService.countReports`).
 * @return {OrchestrationUsage} the grouped calls, the tasks, the finished count and the cost of each finished task.
 * @function orchestrationUsage
 * @category Tasks
 */
export function orchestrationUsage(input: {
  sessionId: string;
  rows: readonly CostRow[];
  tasks: readonly TaskView[];
  reports: ReadonlyMap<string, number>;
}): OrchestrationUsage {
  const { sessionId, rows, tasks, reports } = input;
  const taskIds = new Set(tasks.map((task) => task.id));
  const counted: CostRow[] = [];
  const seen = new Set<CostRow>();
  for (const row of rows) {
    const ofLead = Boolean(sessionId) && row.sessionId === sessionId;
    const ofTask = Boolean(row.taskId) && taskIds.has(row.taskId as string);
    if (!ofLead && !ofTask) continue;
    if (seen.has(row)) continue;
    seen.add(row);
    counted.push(row);
  }
  const normalized = counted.map(
    (row) =>
      ({
        createdAt: row.createdAt,
        projectId: row.projectId,
        taskId: taskOfRow(row, tasks),
        agentId: row.agentId,
        provider: row.provider,
        model: row.model,
        currency: row.currency,
        priceKnown: row.priceKnown,
        inputTokens: row.inputTokens,
        outputTokens: row.outputTokens,
        cacheReadTokens: row.cacheReadTokens,
        cacheWriteTokens: row.cacheWriteTokens,
        totalCost: row.totalCost,
      }) as CostRow
  );
  const carded = tasks.filter(
    (task) => !OFF_BOARD_KINDS.includes(task.kind ?? "work")
  );
  const parents = new Set(
    carded
      .map((task) => task.parentId)
      .filter((id): id is string => Boolean(id))
  );
  const finished = carded.filter(
    (task) => task.status === "done" && !parents.has(task.id)
  ).length;
  const line = sumCost(counted);
  const costPerFinished =
    finished > 0 && line.priceKnown
      ? { amount: line.cost / finished, currency: line.currency ?? "USD" }
      : undefined;
  return {
    rows: foldGroups(normalized),
    tasks: carded.map((task) => ({
      taskId: task.id,
      title: task.title,
      status: task.status,
      reports: reports.get(task.id) ?? 0,
      rounds: task.rounds ?? 0,
    })),
    finished,
    ...(costPerFinished ? { costPerFinished } : {}),
  };
}
