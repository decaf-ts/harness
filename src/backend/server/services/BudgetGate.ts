import type { MaybeContextualArg } from "@decaf-ts/core";
import { Logging } from "@decaf-ts/logging";
import type { EventBus } from "../../core/events/EventBus";
import {
  PROVIDER_CALL_CHANNEL,
  type ProviderCallPayload,
} from "../../core/agent/AgentLoopService";
import type { ProjectService } from "../../core/project/ProjectService";
import type { SessionLogService } from "../../core/session/SessionLogService";
import { budgetReachedText } from "../../core/task/budget";
import type { TaskFlowService } from "../../core/task/TaskFlowService";
import type { TaskService } from "../../core/task/TaskService";
import type { TaskView } from "../../core/task/types";
import type { Session } from "../../../shared/session/models";
import { BudgetReachedError } from "../../../shared/errors";
import type { BudgetService } from "./BudgetService";

const log = Logging.for("HarnessBudgetGate");

/**
 * @description Collaborators of the budget gate
 * @summary `budget` is a promise because the gate is registered before the
 * bundles mount, while the Nest application exists only later; `flow` may be a
 * getter for the same reason.
 * @interface BudgetGateDependencies
 * @category Budget
 */
export interface BudgetGateDependencies {
  budget: Promise<Pick<BudgetService, "check">>;
  sessions: Pick<SessionLogService, "getSession">;
  tasks: Pick<TaskService, "list">;
  projects: Pick<ProjectService, "listByWorkspace">;
  flow: TaskFlowService | (() => TaskFlowService);
}

function flowOf(deps: BudgetGateDependencies): TaskFlowService {
  return typeof deps.flow === "function"
    ? (deps.flow as () => TaskFlowService)()
    : deps.flow;
}

function openMainTask(
  session: Session,
  tasks: readonly TaskView[]
): TaskView | undefined {
  return tasks
    .filter(
      (task) =>
        task.sessionId === session.sessionId &&
        !task.runId &&
        task.status !== "done" &&
        task.status !== "cancelled"
    )
    .sort(
      (left, right) =>
        right.createdAt - left.createdAt || right.id.localeCompare(left.id)
    )[0];
}

function openConsult(
  session: Session,
  tasks: readonly TaskView[]
): TaskView | undefined {
  return tasks.find(
    (task) =>
      task.kind === "consult" &&
      task.sessionId === session.sessionId &&
      task.status !== "done" &&
      task.status !== "cancelled"
  );
}

/**
 * @description Stop a model call whose scope reached a budget cap
 * @summary A `parallel` listener of `agent/provider-call`: before each call of
 * a provider it asks {@link BudgetService.check} for the project, the provider
 * and the task of the conversation. On a stop it blocks the task of the
 * conversation, or ends its consult with the cap, through `flow.stopped`, and
 * throws {@link BudgetReachedError} in every conversation, so the turn fails
 * with the cap named; a reserve is not tried.
 * A failure while reading the conversation, the tasks or the check never stops
 * the work: it logs a warning and the call goes on. Returns the disposer of the
 * listener.
 * @param {EventBus} bus - the event bus.
 * @param {BudgetGateDependencies} deps - budget, sessions, tasks, projects and flow.
 * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
 * @returns {function(): void} stops listening.
 * @function registerBudgetGate
 * @category Budget
 */
export function registerBudgetGate(
  bus: EventBus,
  deps: BudgetGateDependencies,
  ...args: MaybeContextualArg<any>
): () => void {
  const handler = async (payload: ProviderCallPayload): Promise<void> => {
    if (!payload?.sessionId || !payload.provider) return;
    let session: Session | undefined;
    let task: TaskView | undefined;
    let stop:
      | Awaited<ReturnType<BudgetService["check"]>>
      | undefined;
    try {
      session = await deps.sessions.getSession(payload.sessionId, ...args);
      if (!session) return;
      const tasks = await deps.tasks.list(
        { kinds: ["work", "code", "consult"] },
        ...args
      );
      task = session.taskId
        ? tasks.find((entry) => entry.id === session!.taskId)
        : openMainTask(session, tasks) ?? openConsult(session, tasks);
      let projectId = task?.projectId ?? session.projectId;
      if (!projectId && session.workspaceId) {
        const projects = await deps.projects.listByWorkspace(
          session.workspaceId,
          ...args
        );
        if (projects.length === 1) projectId = projects[0].id;
      }
      const budget = await deps.budget;
      stop = await budget.check(
        {
          ...(projectId ? { projectId } : {}),
          provider: payload.provider,
          ...(task ? { task } : {}),
          tasks,
        },
        ...args
      );
    } catch (error: unknown) {
      log.warn("The budget check failed; the model call goes on", {
        sessionId: payload.sessionId,
        error: error instanceof Error ? error.message : String(error),
      });
      return;
    }
    if (!stop) return;
    const stoppedTaskId =
      session.taskId ??
      (task?.kind === "consult" && task.sessionId === session.sessionId
        ? task.id
        : undefined);
    if (stoppedTaskId) {
      try {
        await flowOf(deps).stopped(stoppedTaskId, stop, ...args);
      } catch (error: unknown) {
        log.warn("Could not block the task stopped by a budget cap", {
          sessionId: payload.sessionId,
          taskId: stoppedTaskId,
          error: error instanceof Error ? error.message : String(error),
        });
      }
    }
    throw new BudgetReachedError(budgetReachedText(stop));
  };
  return bus.register(PROVIDER_CALL_CHANNEL, "parallel", handler, ...args);
}
