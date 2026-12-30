import "reflect-metadata";
import type { MaybeContextualArg } from "@decaf-ts/core";
import { Logging } from "@decaf-ts/logging";
import { HarnessError, SessionNotFoundError } from "../../../shared/errors";
import { computeCost } from "../../core/ai/pricing";
import type { CostRow } from "../../core/cost/CostRow";
import type { CostService } from "../../core/cost/CostService";
import { dayRange } from "../../core/cost/days";
import { projectCost } from "../../core/task/cost";
import type { CostProjection } from "../../../shared/tasks/cost";
import type { ProjectService } from "../../core/project/ProjectService";
import type { SessionLogService } from "../../core/session/SessionLogService";
import type { AgentProfileService } from "../../core/studio/AgentProfileService";
import type { TaskService } from "../../core/task/TaskService";
import { TASK_KINDS } from "../../core/task/types";

const log = Logging.for("HarnessCostReport");

/** One project named in the cost readings. */
export interface CostReportProjectName {
  name: string;
  billingCode?: string;
}

/**
 * @description Names of the projects, tasks and agents that have calls in a range of days
 * @summary Answer of `GET /ai/cost/names`: one entry for each id that appears in
 * the calls of the range and has a row; an id with no row has no entry.
 * @interface CostReportNames
 * @category Cost
 */
export interface CostReportNames {
  projects: Record<string, CostReportProjectName>;
  tasks: Record<string, string>;
  agents: Record<string, string>;
}

/** Amount of money in one currency. */
export interface CostReportSpend {
  amount: number;
  currency: string;
}

/** One conversation of a range of days, with what it cost. */
export interface CostReportSessionLine {
  sessionId: string;
  title?: string;
  deleted: boolean;
  workspaceId?: string;
  projectId?: string;
  calls: number;
  inputTokens: number;
  outputTokens: number;
  spend: CostReportSpend[];
  priceUnknown: boolean;
  /** Moment of its last call. */
  lastAt: number;
}

/** One page of conversations and how many the range has. */
export interface CostReportSessionsPage {
  rows: CostReportSessionLine[];
  total: number;
}

/** One agent of a range of days, with what it cost and what trying again cost. */
export interface CostReportAgentLine {
  agentId?: string;
  name?: string;
  calls: number;
  inputTokens: number;
  outputTokens: number;
  spend: CostReportSpend[];
  priceUnknown: boolean;
  /** Tasks `done` that have a call of that agent in those days. */
  finishedTasks: number;
  /** Spend of the agent in tasks over its finished tasks; only with one currency and one finished task or more. */
  costPerFinished?: CostReportSpend;
  /** Different pairs of task and try above 1. */
  retries: number;
  /** Spend of the calls with a try above 1. */
  retrySpend: CostReportSpend[];
}

/** Answer of the agents report. */
export interface CostReportAgents {
  agents: CostReportAgentLine[];
}

/** One project and currency of the statement of a month. */
export interface CostReportStatementLine {
  projectId?: string;
  name?: string;
  billingCode?: string;
  currency: string;
  calls: number;
  inputTokens: number;
  outputTokens: number;
  cost: number;
  callsWithoutPrice: number;
}

/** Total of one currency in the statement of a month. */
export interface CostReportStatementTotal {
  currency: string;
  calls: number;
  cost: number;
  callsWithoutPrice: number;
}

/** Answer of the statement of a month. */
export interface CostReportStatement {
  month: string;
  lines: CostReportStatementLine[];
  totals: CostReportStatementTotal[];
}

/**
 * @description Scope of the estimate of the next call of a conversation
 * @summary The conversation, the provider and the model of the call about to be made.
 * @interface CostReportNextCallInput
 * @category Cost
 */
export interface CostReportNextCallInput {
  sessionId: string;
  provider: string;
  model: string;
}

/**
 * @description About what the next call of a conversation may cost
 * @summary `known` is false when the model has no registered price or the
 * conversation has no stored call; else `amount` and `currency` are the estimate.
 * @typedef {Object} CostReportNextCall
 * @category Cost
 */
export type CostReportNextCall =
  | { known: false }
  | { known: true; amount: number; currency: string };

/** Query of the conversations report. */
export interface CostReportSessionsQuery {
  from?: unknown;
  to?: unknown;
  projectId?: unknown;
  page?: unknown;
  limit?: unknown;
}

/** Query of the agents report. */
export interface CostReportRangeQuery {
  from?: unknown;
  to?: unknown;
}

/** Most conversations one page holds. */
const SESSIONS_PAGE_MAX = 100;

/** Conversations one page holds when `limit` is absent. */
const SESSIONS_PAGE_SIZE = 50;

/** Collaborators of {@link CostReportService}. */
export interface CostReportDependencies {
  cost?: () => Pick<CostService, "groups" | "saved" | "all" | "priceFor"> | undefined;
  projects?: () => Pick<ProjectService, "list"> | undefined;
  tasks?: () => Pick<TaskService, "list"> | undefined;
  profiles?: () => Pick<AgentProfileService, "list"> | undefined;
  sessions?: () => Pick<SessionLogService, "getSession"> | undefined;
}

const messageOf = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

/** A whole number from a query value, between 1 and `max`. */
function pageNumber(value: unknown, name: string, max: number, absent: number): number {
  if (value === undefined || value === null || value === "") return absent;
  const number = Number(value);
  if (Number.isInteger(number) && number >= 1 && number <= max) return number;
  throw new HarnessError(`"${name}" must be a whole number from 1 to ${max}`, "ValidationError", 400);
}

/** Sums of money by currency, sorted by currency. */
function spendByCurrency(rows: readonly CostRow[]): CostReportSpend[] {
  const totals = new Map<string, number>();
  for (const row of rows) {
    totals.set(row.currency, (totals.get(row.currency) ?? 0) + row.totalCost);
  }
  return [...totals.entries()]
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([currency, amount]) => ({ amount, currency }));
}

function invalidDays(): HarnessError {
  return new HarnessError(
    "`from` and `to` must be real days as YYYY-MM-DD, and `from` cannot be after `to`",
    "ValidationError",
    400
  );
}

/** A month as `YYYY-MM`, from year 1000 to 2999. */
const MONTH = /^(1\d{3}|2\d{3})-(0[1-9]|1[0-2])$/;

function invalidMonth(): HarnessError {
  return new HarnessError(
    "`month` must be a real month as YYYY-MM, not after the present one",
    "ValidationError",
    400
  );
}

/** First and last days of a month, or `undefined` when it is not real or is after the present month. */
function statementRange(month: unknown, now: Date = new Date()): { from: string; to: string } | undefined {
  if (typeof month !== "string") return undefined;
  const text = month.trim();
  if (!MONTH.test(text)) return undefined;
  const current = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  if (text > current) return undefined;
  const [year, monthNumber] = text.split("-").map(Number);
  const last = new Date(year, monthNumber, 0).getDate();
  const from = `${text}-01`;
  const to = `${text}-${String(last).padStart(2, "0")}`;
  return dayRange(from, to) ? { from, to } : undefined;
}

/**
 * @description Reads with the calls, for the screens: the names of the ids the calls hold
 * @class CostReportService
 * @category Cost
 */
export class CostReportService {
  constructor(private readonly deps: CostReportDependencies) {}

  /**
   * @description Names of the projects, tasks and agents that have calls in a range of local days
   * @summary Reads the equal calls of the range with {@link CostService.groups},
   * keeps the ids that are there, and looks each up in its owner: project
   * (`name` and `billingCode` when set), task (`title`) and agent (`name`). An
   * id with no row is left out. A lookup that fails is logged and leaves its
   * ids unnamed.
   * @param {unknown} from - first day, `YYYY-MM-DD`.
   * @param {unknown} to - last day, included, `YYYY-MM-DD`.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @return {Promise<CostReportNames>} the names by id.
   * @throws {HarnessError} (400) when a day is missing or not real, or `from` is after `to`.
   * @category Cost
   */
  async names(
    from: unknown,
    to: unknown,
    ...args: MaybeContextualArg<any>[]
  ): Promise<CostReportNames> {
    if (!dayRange(from, to)) {
      throw new HarnessError(
        "`from` and `to` must be real days as YYYY-MM-DD, and `from` cannot be after `to`",
        "ValidationError",
        400
      );
    }
    const groups = this.cost()?.groups(from, to, ...args);
    const rows = groups ? await groups : [];
    const projectIds = new Set<string>();
    const taskIds = new Set<string>();
    const agentIds = new Set<string>();
    for (const row of rows) {
      if (row.projectId) projectIds.add(row.projectId);
      if (row.taskId) taskIds.add(row.taskId);
      if (row.agentId) agentIds.add(row.agentId);
    }
    const projects: Record<string, CostReportProjectName> = {};
    const tasks: Record<string, string> = {};
    const agents: Record<string, string> = {};
    if (projectIds.size) {
      try {
        const list = this.deps.projects?.();
        const views = list ? await list.list(...args) : [];
        for (const view of views) {
          if (!projectIds.has(view.id)) continue;
          projects[view.id] = {
            name: view.name,
            ...(view.billingCode ? { billingCode: view.billingCode } : {}),
          };
        }
      } catch (error: unknown) {
        log.warn("Could not read the project names of the cost calls", {
          error: messageOf(error),
        });
      }
    }
    if (taskIds.size) {
      try {
        const list = this.deps.tasks?.();
        const views = list ? await list.list({ kinds: TASK_KINDS }, ...args) : [];
        for (const view of views) {
          if (taskIds.has(view.id)) tasks[view.id] = view.title;
        }
      } catch (error: unknown) {
        log.warn("Could not read the task names of the cost calls", {
          error: messageOf(error),
        });
      }
    }
    if (agentIds.size) {
      try {
        const list = this.deps.profiles?.();
        const views = list ? await list.list(...args) : [];
        for (const view of views) {
          if (agentIds.has(view.id)) agents[view.id] = view.name;
        }
      } catch (error: unknown) {
        log.warn("Could not read the agent names of the cost calls", {
          error: messageOf(error),
        });
      }
    }
    return { projects, tasks, agents };
  }

  /**
   * @description Conversations of a range of local days with what each one cost, the most expensive first
   * @summary One line for each conversation with a stored call that has a `sessionId` in those days;
   * `projectId` keeps the calls of one project. The most expensive first by the first amount,
   * then the last used, then the id; the page is cut after the sum. Only the conversations
   * of the page are read for their title and workspace; one with no row is `deleted`.
   * @param {CostReportSessionsQuery} query - days (`from`, `to`), optional `projectId`, `page` and `limit`.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @return {Promise<CostReportSessionsPage>} the page of conversations and how many the range has.
   * @throws {HarnessError} (400) when a day is missing or not real, `from` is after `to`, or `page` or `limit` is not a whole number in range.
   * @category Cost
   */
  async sessions(
    query: CostReportSessionsQuery,
    ...args: MaybeContextualArg<any>[]
  ): Promise<CostReportSessionsPage> {
    const from = query?.from;
    const to = query?.to;
    if (!dayRange(from, to)) throw invalidDays();
    const projectId =
      typeof query?.projectId === "string" && query.projectId.trim() ? query.projectId.trim() : undefined;
    const page = pageNumber(query?.page, "page", Number.MAX_SAFE_INTEGER, 1);
    const limit = pageNumber(query?.limit, "limit", SESSIONS_PAGE_MAX, SESSIONS_PAGE_SIZE);
    const service = this.cost();
    const rows = service ? await service.saved(from, to, undefined, ...args) : [];
    const bySession = new Map<
      string,
      { rows: CostRow[]; projectId?: string }
    >();
    for (const row of rows) {
      if (!row.sessionId) continue;
      if (projectId && row.projectId !== projectId) continue;
      const entry = bySession.get(row.sessionId) ?? { rows: [] };
      entry.rows.push(row);
      if (!entry.projectId && row.projectId) entry.projectId = row.projectId;
      bySession.set(row.sessionId, entry);
    }
    const sorted = [...bySession.entries()]
      .map(([sessionId, entry]) => {
        const spend = spendByCurrency(entry.rows);
        return {
          sessionId,
          entry,
          spend,
          lastAt: entry.rows.reduce((latest, row) => Math.max(latest, row.createdAt), 0),
        };
      })
      .sort((left, right) => {
        const amount = (right.spend[0]?.amount ?? 0) - (left.spend[0]?.amount ?? 0);
        if (amount !== 0) return amount;
        if (right.lastAt !== left.lastAt) return right.lastAt - left.lastAt;
        return left.sessionId.localeCompare(right.sessionId);
      });
    const total = sorted.length;
    const pageEntries = sorted.slice((page - 1) * limit, page * limit);
    const lines: CostReportSessionLine[] = [];
    for (const { sessionId, entry, spend, lastAt } of pageEntries) {
      let session:
        | { title?: string; workspaceId?: string; projectId?: string }
        | undefined;
      try {
        const sessions = this.deps.sessions?.();
        session = sessions ? await sessions.getSession(sessionId, ...args) : undefined;
      } catch (error: unknown) {
        // A conversation deleted for good still has its calls: the line stays, marked deleted.
        if (!(error instanceof SessionNotFoundError)) throw error;
      }
      const title = typeof session?.title === "string" && session.title.trim() ? session.title : undefined;
      const workspaceId =
        typeof session?.workspaceId === "string" && session.workspaceId
          ? session.workspaceId
          : undefined;
      const lineProject = entry.projectId ?? session?.projectId;
      lines.push({
        sessionId,
        ...(title ? { title } : {}),
        deleted: !session,
        ...(workspaceId ? { workspaceId } : {}),
        ...(lineProject ? { projectId: lineProject } : {}),
        calls: entry.rows.length,
        inputTokens: entry.rows.reduce((sum, row) => sum + (row.inputTokens ?? 0), 0),
        outputTokens: entry.rows.reduce((sum, row) => sum + (row.outputTokens ?? 0), 0),
        spend,
        priceUnknown: entry.rows.some((row) => row.priceKnown === false),
        lastAt,
      });
    }
    return { rows: lines, total };
  }

  /**
   * @description Agents of a range of local days with what each one cost, its finished tasks and what trying again cost
   * @summary One line for each `agentId`; calls with no agent are one line with no `agentId`.
   * `finishedTasks` counts the tasks `done` that have a call of that agent in those days;
   * `costPerFinished` is the spend of the agent in tasks, the ones that did not end included,
   * over its finished tasks, only with one currency and one finished task or more;
   * `retries` counts different pairs of task and try above 1 and `retrySpend` is what those calls cost.
   * @param {CostReportRangeQuery} query - days (`from`, `to`).
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @return {Promise<CostReportAgentLine[]>} one line for each agent, the most expensive first.
   * @throws {HarnessError} (400) when a day is missing or not real, or `from` is after `to`.
   * @category Cost
   */
  async agents(
    query: CostReportRangeQuery,
    ...args: MaybeContextualArg<any>[]
  ): Promise<CostReportAgentLine[]> {
    const from = query?.from;
    const to = query?.to;
    if (!dayRange(from, to)) throw invalidDays();
    const service = this.cost();
    const rows = service ? await service.saved(from, to, undefined, ...args) : [];
    const byAgent = new Map<string, CostRow[]>();
    for (const row of rows) {
      const key = row.agentId ?? "";
      const list = byAgent.get(key);
      if (list) list.push(row);
      else byAgent.set(key, [row]);
    }
    if (!byAgent.size) return [];
    const taskIds = new Set<string>();
    for (const row of rows) if (row.taskId) taskIds.add(row.taskId);
    const doneTasks = new Set<string>();
    if (taskIds.size) {
      try {
        const tasks = this.deps.tasks?.();
        const views = tasks ? await tasks.list({ kinds: TASK_KINDS }, ...args) : [];
        for (const view of views) {
          if (view.status === "done" && taskIds.has(view.id)) doneTasks.add(view.id);
        }
      } catch (error: unknown) {
        log.warn("Could not read the task states of the cost report", {
          error: messageOf(error),
        });
      }
    }
    const names = new Map<string, string>();
    if ([...byAgent.keys()].some((key) => key)) {
      try {
        const profiles = this.deps.profiles?.();
        const views = profiles ? await profiles.list(...args) : [];
        for (const view of views) names.set(view.id, view.name);
      } catch (error: unknown) {
        log.warn("Could not read the agent names of the cost report", {
          error: messageOf(error),
        });
      }
    }
    const lines: CostReportAgentLine[] = [...byAgent.entries()].map(([agentId, calls]) => {
      const spend = spendByCurrency(calls);
      const finishedSet = new Set<string>();
      const retryPairs = new Set<string>();
      const retryRows: CostRow[] = [];
      for (const row of calls) {
        if (row.taskId && doneTasks.has(row.taskId)) finishedSet.add(row.taskId);
        if (typeof row.attempt === "number" && row.attempt > 1) {
          retryRows.push(row);
          if (row.taskId) retryPairs.add(`${row.taskId}::${row.attempt}`);
        }
      }
      const finishedTasks = finishedSet.size;
      const taskSpend = calls
        .filter((row) => row.taskId)
        .reduce((sum, row) => sum + row.totalCost, 0);
      const costPerFinished =
        spend.length === 1 && finishedTasks >= 1
          ? { amount: taskSpend / finishedTasks, currency: spend[0].currency }
          : undefined;
      const name = agentId ? names.get(agentId) : undefined;
      return {
        ...(agentId ? { agentId } : {}),
        ...(name ? { name } : {}),
        calls: calls.length,
        inputTokens: calls.reduce((sum, row) => sum + (row.inputTokens ?? 0), 0),
        outputTokens: calls.reduce((sum, row) => sum + (row.outputTokens ?? 0), 0),
        spend,
        priceUnknown: calls.some((row) => row.priceKnown === false),
        finishedTasks,
        ...(costPerFinished ? { costPerFinished } : {}),
        retries: retryPairs.size,
        retrySpend: spendByCurrency(retryRows),
      };
    });
    return lines.sort((left, right) => {
      const amount = (right.spend[0]?.amount ?? 0) - (left.spend[0]?.amount ?? 0);
      if (amount !== 0) return amount;
      return (left.agentId ?? "\uffff").localeCompare(right.agentId ?? "\uffff");
    });
  }

  /**
   * @description Statement of a month: one line for each project and currency, with the total of each currency
   * @summary Adds up the stored calls of the first to the last day of `month`. One line for each pair of
   * project and currency, named after the project with its billing code when set; the calls with no
   * project come last. `totals` has one entry for each currency of the calls, the sum of the lines.
   * @param {unknown} month - the month as `YYYY-MM`, not after the present one.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @return {Promise<CostReportStatement>} the lines, by project name with the calls of no project last, and the totals by currency.
   * @throws {HarnessError} (400) when `month` is missing, not a real month, or after the present month.
   * @category Cost
   */
  async statement(
    month: unknown,
    ...args: MaybeContextualArg<any>[]
  ): Promise<CostReportStatement> {
    const range = statementRange(month);
    if (!range) throw invalidMonth();
    const text = String(month).trim();
    const service = this.cost();
    const rows = service ? await service.saved(range.from, range.to, undefined, ...args) : [];
    const projectIds = new Set<string>();
    for (const row of rows) if (row.projectId) projectIds.add(row.projectId);
    const projects = new Map<string, CostReportProjectName>();
    if (projectIds.size) {
      try {
        const list = this.deps.projects?.();
        const views = list ? await list.list(...args) : [];
        for (const view of views) {
          if (!projectIds.has(view.id)) continue;
          projects.set(view.id, {
            name: view.name,
            ...(view.billingCode ? { billingCode: view.billingCode } : {}),
          });
        }
      } catch (error: unknown) {
        log.warn("Could not read the project names of the cost statement", {
          error: messageOf(error),
        });
      }
    }
    const lines = new Map<string, CostReportStatementLine>();
    const totals = new Map<string, CostReportStatementTotal>();
    for (const row of rows) {
      const projectKey = row.projectId ?? "";
      const lineKey = `${projectKey}\u0000${row.currency}`;
      let line = lines.get(lineKey);
      if (!line) {
        const project = row.projectId ? projects.get(row.projectId) : undefined;
        line = {
          ...(row.projectId ? { projectId: row.projectId } : {}),
          ...(project
            ? {
                name: project.name,
                ...(project.billingCode ? { billingCode: project.billingCode } : {}),
              }
            : {}),
          currency: row.currency,
          calls: 0,
          inputTokens: 0,
          outputTokens: 0,
          cost: 0,
          callsWithoutPrice: 0,
        };
        lines.set(lineKey, line);
      }
      line.calls += 1;
      line.inputTokens += row.inputTokens ?? 0;
      line.outputTokens += row.outputTokens ?? 0;
      line.cost += row.totalCost;
      if (row.priceKnown === false) line.callsWithoutPrice += 1;
      let total = totals.get(row.currency);
      if (!total) {
        total = { currency: row.currency, calls: 0, cost: 0, callsWithoutPrice: 0 };
        totals.set(row.currency, total);
      }
      total.calls += 1;
      total.cost += row.totalCost;
      if (row.priceKnown === false) total.callsWithoutPrice += 1;
    }
    const ordered = [...lines.values()].sort((left, right) => {
      const leftNone = !left.projectId;
      const rightNone = !right.projectId;
      if (leftNone !== rightNone) return leftNone ? 1 : -1;
      const name = (left.name ?? left.projectId ?? "").localeCompare(right.name ?? right.projectId ?? "");
      if (name !== 0) return name;
      return left.currency.localeCompare(right.currency);
    });
    return {
      month: text,
      lines: ordered,
      totals: [...totals.values()].sort((left, right) => left.currency.localeCompare(right.currency)),
    };
  }

  /**
   * @description About what the next call of a conversation may cost
   * @summary `{ known: false }` when the provider and model have no registered
   * price or the conversation has no stored call. Else the last call of the
   * conversation gives the size of the request (`inputTokens` plus the cache
   * tokens); the cache tokens are priced at the cache rates when the last call
   * had the same provider and model and that rate is known, else at the input
   * rate; the mean of the `outputTokens` of the last ten calls is priced at the
   * output rate. Both through {@link computeCost}.
   * @param {CostReportNextCallInput} input - the conversation, provider and model of the next call.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @return {Promise<CostReportNextCall>} the estimate, or that it is not known.
   * @category Cost
   */
  async nextCall(
    input: CostReportNextCallInput,
    ...args: MaybeContextualArg<any>[]
  ): Promise<CostReportNextCall> {
    const service = this.cost();
    const price = service?.priceFor?.(input.provider, input.model);
    if (!service || !price) return { known: false };
    const rows = service.all
      ? await service.all(...args)
      : [];
    const calls = rows
      .filter((row) => row.sessionId === input.sessionId)
      .sort(
        (left, right) =>
          left.createdAt - right.createdAt ||
          (left.id < right.id ? -1 : left.id > right.id ? 1 : 0)
      );
    if (!calls.length) return { known: false };
    const last = calls[calls.length - 1];
    const recent = calls.slice(-10);
    const meanOutputTokens =
      recent.reduce((sum, row) => sum + (row.outputTokens ?? 0), 0) /
      recent.length;
    const sameModel =
      last.provider === input.provider && last.model === input.model;
    let inputTokens = last.inputTokens ?? 0;
    let cacheReadTokens = 0;
    let cacheWriteTokens = 0;
    const cacheRead = last.cacheReadTokens ?? 0;
    const cacheWrite = last.cacheWriteTokens ?? 0;
    if (sameModel && typeof price.cacheReadPerMillion === "number") {
      cacheReadTokens = cacheRead;
    } else {
      inputTokens += cacheRead;
    }
    if (sameModel && typeof price.cacheWritePerMillion === "number") {
      cacheWriteTokens = cacheWrite;
    } else {
      inputTokens += cacheWrite;
    }
    const computed = computeCost(
      {
        inputTokens,
        outputTokens: meanOutputTokens,
        cacheReadTokens,
        cacheWriteTokens,
      },
      price
    );
    return {
      known: true,
      amount: computed.totalCost,
      currency: computed.currency,
    };
  }

  /**
   * @description About what the work at and below a task may still spend
   * @summary `projectCost(taskId, tasks, rows, Date.now())` over every task
   * (`tasks.list({})`) and every stored call (`CostService.all`), with no
   * calculation of its own. An unknown task is `404`.
   * @param {string} taskId - the task at the top of the branch.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @return {Promise<CostProjection>} the projection of the branch of the task.
   * @throws {HarnessError} `NotFoundError` (404) when the task is unknown.
   * @category Cost
   */
  async leftOf(
    taskId: string,
    ...args: MaybeContextualArg<any>[]
  ): Promise<CostProjection> {
    const list = this.deps.tasks?.();
    const tasks = list ? await list.list({}, ...args) : [];
    if (!tasks.some((task) => task.id === taskId)) {
      throw new HarnessError(
        `Task "${taskId}" was not found`,
        "NotFoundError",
        404
      );
    }
    const service = this.cost();
    const rows = service?.all ? await service.all(...args) : [];
    return projectCost(taskId, tasks, rows, Date.now());
  }

  private cost(): Pick<CostService, "groups" | "saved" | "all" | "priceFor"> | undefined {
    try {
      return this.deps.cost?.();
    } catch {
      return undefined;
    }
  }
}
