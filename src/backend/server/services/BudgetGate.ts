import type { MaybeContextualArg } from "@decaf-ts/core";
import { Logging } from "@decaf-ts/logging";
import type { EventBus, EventHandler } from "../../core/events/EventBus";
import { SESSION_EVENT_CHANNEL } from "../../core/events/EventBus";
import {
  PROVIDER_CALL_CHANNEL,
  PROVIDER_ROUTE_CHANNEL,
  type ProviderCallPayload,
  type ProviderRoutePayload,
} from "../../core/agent/AgentLoopService";
import type { CostService } from "../../core/cost/CostService";
import type { InteractionService } from "../../core/interaction/InteractionService";
import type { ProjectService } from "../../core/project/ProjectService";
import type { SessionLogService } from "../../core/session/SessionLogService";
import { budgetReachedText, budgetText, type BudgetStop } from "../../core/task/budget";
import type { TaskFlowService } from "../../core/task/TaskFlowService";
import type { TaskService } from "../../core/task/TaskService";
import type { TaskView } from "../../core/task/types";
import type { Session, SessionEvent } from "../../../shared/session/models";
import { BudgetReachedError, LlmServiceError } from "../../../shared/errors";
import type { BudgetAskAbove, BudgetService } from "./BudgetService";
import type { CostReportService } from "./CostReportService";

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
  budget: Promise<
    Pick<BudgetService, "check" | "near"> &
      Partial<Pick<BudgetService, "askAbove">>
  >;
  interactions: Pick<InteractionService, "requestApproval">;
  cost: Pick<CostService, "priceFor">;
  sessions: Pick<SessionLogService, "getSession">;
  tasks: Pick<TaskService, "list">;
  projects: Pick<ProjectService, "projectOf">;
  /** Estimate of the next call of a conversation, for `askAbove`. */
  reports?: Promise<Pick<CostReportService, "nextCall">>;
  flow: TaskFlowService | (() => TaskFlowService);
}

/** An amount of money as it is shown in a sentence, in the currency of the estimate. */
function moneyText(amount: number, currency: string): string {
  const code = (currency || "USD").toUpperCase();
  try {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: code,
    }).format(amount);
  } catch {
    return `${amount.toFixed(2)} ${code}`;
  }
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

interface CallScope {
  session: Session;
  task?: TaskView;
  tasks: readonly TaskView[];
  projectId?: string;
}

async function resolveCallScope(
  payload: { sessionId: string },
  deps: BudgetGateDependencies,
  args: readonly MaybeContextualArg<any>[]
): Promise<CallScope | undefined> {
  const session = await deps.sessions.getSession(payload.sessionId, ...args);
  if (!session) return undefined;
  const tasks = await deps.tasks.list(
    { kinds: ["work", "code", "consult", "talk"] },
    ...args
  );
  const task = session.taskId
    ? tasks.find((entry) => entry.id === session.taskId)
    : openMainTask(session, tasks) ?? openConsult(session, tasks);
  const projectId =
    task?.projectId ??
    (await deps.projects.projectOf(
      { projectId: session.projectId, workspaceId: session.workspaceId },
      ...args
    ));
  return { session, tasks, task, projectId };
}

/**
 * @description Stop a model call whose scope reached a budget cap
 * @summary A `parallel` listener of `agent/provider-call`: before each call of
 * a provider it asks {@link BudgetService.check} for the project, the provider,
 * the agent, the run and the task of the conversation. A stop with `ask`
 * requests an approval (`budget_continue`) in the conversation; allowed, the
 * turn goes on without another limit check until its end; a question ended by
 * the turn signal throws {@link LlmServiceError} and does not block the task.
 * Denied or unavailable, or a stop with no `ask`, blocks the task of the
 * conversation, or ends its consult with the cap, through `flow.stopped`, and
 * throws {@link BudgetReachedError} in every conversation, so the turn fails
 * with the cap named; a reserve is not tried.
 * With no limit reached, when the effective layer sets `askAbove` and the
 * estimate of the next call from {@link CostReportService.nextCall} is known,
 * in the same currency and above it, it asks the same question with the reason
 * `This request may cost about <amount>.`; allowed, the turn is held until its
 * end; denied, the task stops as a limit that stops and the turn fails with
 * that text.
 * A `waterfall` listener of `agent/provider-route`, in the same file: when
 * {@link BudgetService.near} is true, names the first reserve of the payload
 * that costs less than the primary in the same currency and whose provider
 * gives no stop, through `use`.
 * A failure while reading the conversation, the tasks or the check never stops
 * the work: it logs a warning and the call goes on. Returns the disposer of
 * the listeners.
 * @param {EventBus} bus - the event bus.
 * @param {BudgetGateDependencies} deps - budget, interactions, cost, sessions, tasks, projects, reports and flow.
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
  /** Turns whose person allowed a limit reached with `ask`. */
  const allowedTurns = new Set<string>();
  const callHandler = async (payload: ProviderCallPayload): Promise<void> => {
    if (!payload?.sessionId || !payload.provider) return;
    if (payload.turnId && allowedTurns.has(payload.turnId)) return;
    let scope: CallScope | undefined;
    let stop:
      | Awaited<ReturnType<BudgetService["check"]>>
      | undefined;
    try {
      scope = await resolveCallScope(payload, deps, args);
      if (!scope) return;
      const budget = await deps.budget;
      stop = await budget.check(
        {
          ...(scope.projectId ? { projectId: scope.projectId } : {}),
          provider: payload.provider,
          ...(payload.agentId ? { agentId: payload.agentId } : {}),
          ...(payload.runId ? { runId: payload.runId } : {}),
          ...(scope.task ? { task: scope.task } : {}),
          tasks: scope.tasks,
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
    const stoppedTaskId = (): string | undefined =>
      scope!.session.taskId ??
      (scope!.task?.kind === "consult" &&
      scope!.task.sessionId === scope!.session.sessionId
        ? scope!.task.id
        : undefined);
    const stopTask = async (cap: BudgetStop): Promise<void> => {
      const taskId = stoppedTaskId();
      if (!taskId) return;
      try {
        await flowOf(deps).stopped(
          taskId,
          { ...cap, ask: false },
          ...args
        );
      } catch (error: unknown) {
        log.warn("Could not block the task stopped by a budget cap", {
          sessionId: payload.sessionId,
          taskId,
          error: error instanceof Error ? error.message : String(error),
        });
      }
    };
    if (stop) {
      if (stop.ask && payload.turnId) {
        let approved = false;
        try {
          const decision = await deps.interactions.requestApproval(
            {
              sessionId: payload.sessionId,
              toolName: "budget_continue",
              toolDescription: "Go on over the limit until the end of this turn",
              arguments: {
                cap: stop.cap,
                spent: stop.spent,
                limit: stop.limit,
              },
              reason: budgetText(stop),
              ...(payload.signal ? { signal: payload.signal } : {}),
            },
            ...args
          );
          approved = decision?.approved === true;
        } catch (error: unknown) {
          if (payload.signal?.aborted) {
            throw new LlmServiceError("LLM request was aborted");
          }
          log.warn("The question over the budget limit could not be asked; the call stops", {
            sessionId: payload.sessionId,
            error: error instanceof Error ? error.message : String(error),
          });
        }
        if (approved) {
          allowedTurns.add(payload.turnId);
          return;
        }
      }
      await stopTask(stop);
      throw new BudgetReachedError(budgetReachedText(stop));
    }
    let ask: { reason: string; cap: BudgetStop } | undefined;
    try {
      const budget = await deps.budget;
      const above: BudgetAskAbove | undefined =
        typeof budget.askAbove === "function"
          ? await budget.askAbove(
              {
                ...(scope!.projectId ? { projectId: scope!.projectId } : {}),
                provider: payload.provider,
                ...(payload.agentId ? { agentId: payload.agentId } : {}),
                ...(payload.runId ? { runId: payload.runId } : {}),
                ...(scope!.task ? { task: scope!.task } : {}),
                tasks: scope!.tasks,
              },
              ...args
            )
          : undefined;
      if (above) {
        const reports = deps.reports ? await deps.reports : undefined;
        const estimate = await reports?.nextCall(
          {
            sessionId: payload.sessionId,
            provider: payload.provider,
            model: payload.model,
          },
          ...args
        );
        if (
          estimate?.known &&
          estimate.currency.toUpperCase() === above.currency.toUpperCase() &&
          estimate.amount > above.amount
        ) {
          ask = {
            reason: `This request may cost about ${moneyText(estimate.amount, estimate.currency)}.`,
            cap: {
              cap: above.scope,
              ...(above.scope === "project" && scope!.projectId
                ? { name: scope!.projectId }
                : {}),
              spent: estimate.amount,
              limit: above.amount,
              unit: "money",
              currency: above.currency,
              priceUnknown: false,
              period: "month",
              ask: false,
            },
          };
        }
      }
    } catch (error: unknown) {
      log.warn("The estimate of the next call failed; the call goes on", {
        sessionId: payload.sessionId,
        error: error instanceof Error ? error.message : String(error),
      });
    }
    if (!ask) return;
    if (payload.turnId) {
      let approved = false;
      try {
        const decision = await deps.interactions.requestApproval(
          {
            sessionId: payload.sessionId,
            toolName: "budget_continue",
            toolDescription: "Go on over the limit until the end of this turn",
            arguments: {
              cap: ask.cap.cap,
              spent: ask.cap.spent,
              limit: ask.cap.limit,
            },
            reason: ask.reason,
            ...(payload.signal ? { signal: payload.signal } : {}),
          },
          ...args
        );
        approved = decision?.approved === true;
      } catch (error: unknown) {
        if (payload.signal?.aborted) {
          throw new LlmServiceError("LLM request was aborted");
        }
        log.warn("The question over the estimated cost could not be asked; the call stops", {
          sessionId: payload.sessionId,
          error: error instanceof Error ? error.message : String(error),
        });
      }
      if (approved) {
        allowedTurns.add(payload.turnId);
        return;
      }
    }
    await stopTask(ask.cap);
    throw new BudgetReachedError(ask.reason);
  };

  const routeHandler: EventHandler<ProviderRoutePayload> = async (
    payload,
    next
  ) => {
    let use: { provider: string; model: string } | undefined;
    try {
      if (
        payload?.sessionId &&
        payload.provider &&
        Array.isArray(payload.reserves) &&
        payload.reserves.length > 0
      ) {
        const scope = await resolveCallScope(payload, deps, args);
        if (scope) {
          const budget = await deps.budget;
          const near = await budget.near(
            {
              ...(scope.projectId ? { projectId: scope.projectId } : {}),
              provider: payload.provider,
              ...(payload.agentId ? { agentId: payload.agentId } : {}),
              ...(payload.runId ? { runId: payload.runId } : {}),
              ...(scope.task ? { task: scope.task } : {}),
              tasks: scope.tasks,
            },
            ...args
          );
          const primaryPrice = near
            ? deps.cost.priceFor(payload.provider, payload.model)
            : undefined;
          if (primaryPrice) {
            const primaryCurrency = String(
              primaryPrice.currency ?? "USD"
            ).toUpperCase();
            for (const reserve of payload.reserves) {
              const price = deps.cost.priceFor(reserve.provider, reserve.model);
              if (!price) continue;
              if (
                String(price.currency ?? "USD").toUpperCase() !==
                primaryCurrency
              ) {
                continue;
              }
              if (
                price.inputPerMillion > primaryPrice.inputPerMillion ||
                price.outputPerMillion > primaryPrice.outputPerMillion
              ) {
                continue;
              }
              if (
                !(
                  price.inputPerMillion < primaryPrice.inputPerMillion ||
                  price.outputPerMillion < primaryPrice.outputPerMillion
                )
              ) {
                continue;
              }
              const stop = await budget.check(
                {
                  ...(scope.projectId ? { projectId: scope.projectId } : {}),
                  provider: reserve.provider,
                  ...(payload.agentId ? { agentId: payload.agentId } : {}),
                  ...(payload.runId ? { runId: payload.runId } : {}),
                  ...(scope.task ? { task: scope.task } : {}),
                  tasks: scope.tasks,
                },
                ...args
              );
              if (stop) continue;
              use = { provider: reserve.provider, model: reserve.model };
              break;
            }
          }
        }
      }
    } catch (error: unknown) {
      log.warn("The cheaper model choice failed; the step goes on", {
        sessionId: payload?.sessionId,
        error: error instanceof Error ? error.message : String(error),
      });
    }
    return use ? await next({ ...payload, use }) : await next();
  };

  const stopTurnEnd = bus.register<SessionEvent>(
    SESSION_EVENT_CHANNEL,
    "emit",
    (event) => {
      if (event?.type !== "turn/end") return;
      const turnId = event.payload?.turnId;
      if (typeof turnId === "string") allowedTurns.delete(turnId);
    },
    ...args
  );
  const stopCall = bus.register(
    PROVIDER_CALL_CHANNEL,
    "parallel",
    callHandler,
    ...args
  );
  const stopRoute = bus.register(
    PROVIDER_ROUTE_CHANNEL,
    "waterfall",
    routeHandler,
    ...args
  );
  return () => {
    stopCall();
    stopRoute();
    stopTurnEnd();
  };
}
