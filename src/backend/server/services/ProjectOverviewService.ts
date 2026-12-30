import "reflect-metadata";
import { basename } from "node:path";
import { Logging } from "@decaf-ts/logging";
import type { MaybeContextualArg } from "@decaf-ts/core";
import { HarnessError } from "../../../shared/errors";
import {
  needsPerson,
  type ProjectDetail,
  type ProjectHealth,
  type ProjectHealthReason,
  type ProjectLine,
  type ProjectMoney,
  type ProjectTaskRow,
  type ProjectsOverview,
} from "../../../shared/projects";
import { dayRange, localDay, type CostGroup } from "../../core/cost/days";
import type { CostService } from "../../core/cost/CostService";
import type { ProjectView } from "../../core/project/models";
import type { ProjectService } from "../../core/project/ProjectService";
import type { IntegrationBindingService } from "../../core/scoping/IntegrationBindingService";
import type { SessionLogService } from "../../core/session/SessionLogService";
import type { AgentProfileService } from "../../core/studio/AgentProfileService";
import type { TaskChecksService } from "../../core/task/checks/TaskChecksService";
import type { TaskService } from "../../core/task/TaskService";
import type { TaskStatus, TaskView } from "../../core/task/types";
import type { WorkspaceRegistry } from "../../core/workspace/WorkspaceRegistry";
import type { WorkspaceView } from "../../core/workspace/types";
import type { HarnessBudgetView } from "../models/budget.model";
import type { BudgetService } from "./BudgetService";

const log = Logging.for("HarnessProjectOverview");

/** Statuses of a task that is still open. */
const OPEN_STATUSES: readonly TaskStatus[] = [
  "backlog",
  "todo",
  "in_progress",
  "in_review",
  "blocked",
];

/** Most rows one page of `taskPage` may hold. */
const TASK_PAGE_MAX = 100;

/** Rows one page of `taskPage` holds when `limit` is absent. */
const TASK_PAGE_SIZE = 50;

/** Collaborators of {@link ProjectOverviewService}. */
export interface ProjectOverviewDependencies {
  projects: Pick<ProjectService, "list" | "get">;
  tasks: Pick<TaskService, "list" | "page">;
  checks: Pick<TaskChecksService, "last">;
  workspaces: Pick<WorkspaceRegistry, "get">;
  budget: {
    get(
      options: { scope?: unknown; projectId?: unknown },
      ...args: MaybeContextualArg<any>
    ): Promise<HarnessBudgetView>;
  };
  cost?: () => Pick<CostService, "groups"> | undefined;
  profiles?: Pick<AgentProfileService, "list">;
  sessions?: Pick<SessionLogService, "listSessions" | "isTurnRunning">;
  integrations?: Pick<IntegrationBindingService, "list">;
}

interface Period {
  from: string;
  to: string;
  start: number;
  end: number;
}

function whyOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function textOf(value: unknown): string | undefined {
  return typeof value === "string" && value.trim().length
    ? value.trim()
    : undefined;
}

/** `7`, `30`, or absent for the month; anything else is `400`. */
function daysOf(value: unknown): 7 | 30 | undefined {
  if (value === undefined || value === null || value === "") return undefined;
  const number = typeof value === "number" ? value : Number(value);
  if (number === 7) return 7;
  if (number === 30) return 30;
  throw new HarnessError(
    "`days` must be 7 or 30",
    "ValidationError",
    400
  );
}

function wholeNumber(
  value: unknown,
  name: string,
  min: number,
  max: number,
  absent: number
): number {
  if (value === undefined || value === null || value === "") return absent;
  const number = Number(value);
  if (Number.isInteger(number) && number >= min && number <= max) {
    return number;
  }
  throw new HarnessError(
    `"${name}" must be a whole number from ${min} to ${max}`,
    "ValidationError",
    400
  );
}

/** The local days the table looks at: the last `days` days, or the month. */
function periodOf(days: 7 | 30 | undefined, now: number): Period {
  const today = new Date(now);
  const to = localDay(now);
  const from =
    days === undefined
      ? `${to.slice(0, 7)}-01`
      : localDay(
          new Date(
            today.getFullYear(),
            today.getMonth(),
            today.getDate() - (days - 1)
          ).getTime()
        );
  const range = dayRange(from, to);
  if (!range) {
    throw new HarnessError(
      "Could not resolve the period",
      "ValidationError",
      400
    );
  }
  return { from, to, start: range.start, end: range.end };
}

function addMoney(map: Map<string, number>, group: CostGroup): void {
  if (group.priceKnown !== false || group.totalCost > 0) {
    map.set(group.currency, (map.get(group.currency) ?? 0) + group.totalCost);
  }
}

function moneyList(map: Map<string, number>): ProjectMoney[] {
  return [...map.entries()]
    .sort((left, right) => left[0].localeCompare(right[0]))
    .map(([currency, amount]) => ({ amount, currency }));
}

/**
 * @description The numbers of every project, added up by the server
 * @summary One reading gives the Projects page its totals and one line for
 * each project: tasks, folders, agents, spend of the month and budget; the
 * health and its reasons. A second reading, `days` and `agentId`, changes only
 * the table period of each line. Also gives one project in detail and one
 * page of the tasks of all projects. The failing checks are asked once for
 * each registered folder of a project that is not archived through
 * `TaskChecksService.last`; nothing is counted here again.
 * @class ProjectOverviewService
 * @category Projects
 */
export class ProjectOverviewService {
  constructor(private readonly deps: ProjectOverviewDependencies) {}

  /**
   * @description Read the totals and the line of each project
   * @param {{ days?: unknown; agentId?: unknown }} [query] - table period (`7`, `30`, absent for the month) and agent filter.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @return {Promise<ProjectsOverview>} the totals and the project lines, pinned first, then by name, archived last.
   * @throws {HarnessError} `ValidationError` (400) when `days` is not 7 or 30.
   * @category Projects
   */
  async overview(
    query: { days?: unknown; agentId?: unknown } = {},
    ...args: MaybeContextualArg<any>
  ): Promise<ProjectsOverview> {
    const now = Date.now();
    const days = daysOf(query?.days);
    const agentId = textOf(query?.agentId);
    const period = periodOf(days, now);
    const month = periodOf(undefined, now);
    const projects = await this.deps.projects.list(...args);
    const tasks = await this.deps.tasks.list({}, ...args);
    const agentNames = await this.agentNames(args);
    const periodGroups = await this.groupsOf(period, args);
    const monthGroups =
      period.from === month.from
        ? periodGroups
        : await this.groupsOf(month, args);
    const filteredGroups = agentId
      ? periodGroups.filter((group) => group.agentId === agentId)
      : periodGroups;
    const folders = await this.foldersOf(projects, args);
    const budgets = await Promise.all(
      projects.map((project) =>
        this.deps.budget.get(
          { scope: "project", projectId: project.id },
          ...args
        )
      )
    );
    const checkCache = new Map<string, Promise<number>>();
    const lines: ProjectLine[] = [];
    for (let index = 0; index < projects.length; index += 1) {
      const project = projects[index];
      const projectFolders = folders.get(project.id) ?? [];
      const failedChecks =
        project.archivedAt !== undefined
          ? 0
          : (
              await Promise.all(
                projectFolders
                  .filter((entry): entry is { id: string; view: WorkspaceView } =>
                    entry.view !== undefined
                  )
                  .map((entry) =>
                    this.failedChecksOf(entry.id, checkCache, args)
                  )
              )
            ).reduce((total, count) => total + count, 0);
      lines.push(
        this.lineOf({
          project,
          projectTasks: tasks.filter((task) => task.projectId === project.id),
          folders: projectFolders,
          failedChecks,
          budget: budgets[index],
          groups: filteredGroups.filter(
            (group) => group.projectId === project.id
          ),
          period,
          agentId,
          agentNames,
        })
      );
    }
    lines.sort(
      (left, right) =>
        Number(left.archivedAt !== undefined) -
          Number(right.archivedAt !== undefined) ||
        Number(right.pinned) - Number(left.pinned) ||
        left.name.localeCompare(right.name) ||
        left.id.localeCompare(right.id)
    );
    const monthSpend = new Map<string, number>();
    let monthPriceUnknown = false;
    for (const group of monthGroups) {
      addMoney(monthSpend, group);
      if (group.priceKnown === false) monthPriceUnknown = true;
    }
    const budgetLeft = new Map<string, number>();
    let budgeted = 0;
    for (const line of lines) {
      const budget = line.budget;
      if (!budget) continue;
      budgeted += 1;
      budgetLeft.set(
        budget.currency,
        (budgetLeft.get(budget.currency) ?? 0) + budget.left
      );
    }
    return {
      totals: {
        active: lines.filter(
          (line) =>
            line.pausedAt === undefined && line.archivedAt === undefined
        ).length,
        paused: lines.filter(
          (line) =>
            line.pausedAt !== undefined && line.archivedAt === undefined
        ).length,
        archived: lines.filter((line) => line.archivedAt !== undefined).length,
        openTasks: lines.reduce((total, line) => total + line.openTasks, 0),
        running: tasks.filter((task) => task.status === "in_progress").length,
        blocked: tasks.filter((task) => task.status === "blocked").length,
        attention: this.attentionRows(tasks, projects, undefined).length,
        spend: moneyList(monthSpend),
        priceUnknown: monthPriceUnknown,
        budgetLeft: moneyList(budgetLeft),
        budgeted,
      },
      projects: lines,
    };
  }

  /**
   * @description Read one project with its folders, last tasks, last conversations and integrations
   * @param {string} id - the project id.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @return {Promise<ProjectDetail>} the project line and what it holds.
   * @throws {HarnessError} (404) when the project does not exist.
   * @category Projects
   */
  async detail(
    id: string,
    ...args: MaybeContextualArg<any>
  ): Promise<ProjectDetail> {
    const project = await this.deps.projects.get(id, ...args);
    const overview = await this.overview({}, ...args);
    const line = overview.projects.find((entry) => entry.id === project.id);
    if (!line) {
      throw new HarnessError(
        `Project "${project.id}" was not found`,
        "ValidationError",
        404
      );
    }
    const folderList = (await this.foldersOf([project], args))
      .get(project.id)!
      .map((entry, index) => ({
        id: entry.id,
        title: entry.view?.title ?? entry.id,
        ...(entry.view?.path !== undefined ? { path: entry.view.path } : {}),
        main: index === 0,
        missing: entry.view === undefined,
      }));
    const agentNames = await this.agentNames(args);
    const tasks = (await this.deps.tasks.list({ projectId: project.id }, ...args))
      .sort(
        (left, right) =>
          right.updatedAt - left.updatedAt || left.id.localeCompare(right.id)
      )
      .slice(0, 8)
      .map((task) =>
        this.taskRow(task, new Map([[project.id, project.name]]), agentNames)
      );
    const folders = new Set(project.workspaceIds);
    const sessions = this.deps.sessions
      ? await this.deps.sessions.listSessions(...args)
      : [];
    const conversations = sessions
      .filter(
        (session) =>
          session.workspaceId !== undefined &&
          folders.has(session.workspaceId) &&
          !session.origin &&
          !session.taskId
      )
      .map((session) => ({
        id: session.sessionId,
        title: session.title,
        folderId: session.workspaceId as string,
        updatedAt: new Date(session.updatedAt as unknown as number | Date).getTime(),
        running: this.deps.sessions?.isTurnRunning(session.sessionId) ?? false,
      }))
      .sort(
        (left, right) =>
          right.updatedAt - left.updatedAt || left.id.localeCompare(right.id)
      )
      .slice(0, 8);
    const bindings = this.deps.integrations
      ? await this.deps.integrations.list("project", project.id, undefined, ...args)
      : [];
    return {
      ...line,
      ...(project.defaultBranch !== undefined
        ? { branch: project.defaultBranch }
        : {}),
      folderList,
      tasks,
      conversations,
      integrations: bindings
        .filter((binding) => binding.enabled !== false)
        .map((binding) => ({ provider: binding.provider })),
    };
  }

  /**
   * @description Read one page of the tasks of all projects
   * @param {{ view?: unknown; projectId?: unknown; page?: unknown; limit?: unknown }} query - view (`open` or `attention`), optional project, page from 1 and rows per page (1 to 100, 50 when absent).
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @return {Promise<{ rows: ProjectTaskRow[]; total: number }>} the rows of the page and the total of the filter.
   * @throws {HarnessError} `ValidationError` (400) when `view`, `page` or `limit` is not valid.
   * @category Projects
   */
  async taskPage(
    query: {
      view?: unknown;
      projectId?: unknown;
      page?: unknown;
      limit?: unknown;
    } = {},
    ...args: MaybeContextualArg<any>
  ): Promise<{ rows: ProjectTaskRow[]; total: number }> {
    const view = query?.view;
    if (view !== "open" && view !== "attention") {
      throw new HarnessError(
        "view must be open or attention",
        "ValidationError",
        400
      );
    }
    const page = wholeNumber(
      query?.page,
      "page",
      1,
      Number.MAX_SAFE_INTEGER,
      1
    );
    const limit = wholeNumber(
      query?.limit,
      "limit",
      1,
      TASK_PAGE_MAX,
      TASK_PAGE_SIZE
    );
    const projectId = textOf(query?.projectId);
    const projects = await this.deps.projects.list(...args);
    const agentNames = await this.agentNames(args);
    const names = new Map(projects.map((project) => [project.id, project.name]));
    if (view === "open") {
      const result = await this.deps.tasks.page(
        {
          statuses: OPEN_STATUSES,
          ...(projectId ? { projectId } : {}),
        },
        page,
        limit,
        ...args
      );
      return {
        rows: result.rows.map((task) => this.taskRow(task, names, agentNames)),
        total: result.total,
      };
    }
    const tasks = await this.deps.tasks.list({}, ...args);
    const attention = this.attentionRows(tasks, projects, projectId);
    const start = (page - 1) * limit;
    return {
      rows: attention
        .slice(start, start + limit)
        .map((task) => this.taskRow(task, names, agentNames)),
      total: attention.length,
    };
  }

  /** The tasks that need the person, without the kind `list`, ordered by last change then id. */
  private attentionRows(
    tasks: readonly TaskView[],
    projects: readonly ProjectView[],
    projectId: string | undefined
  ): TaskView[] {
    const archived = new Set(
      projects
        .filter((project) => project.archivedAt !== undefined)
        .map((project) => project.id)
    );
    return tasks
      .filter((task) => {
        if ((task.kind ?? "work") === "list") return false;
        if (!needsPerson(task)) return false;
        if (projectId) return task.projectId === projectId;
        return (
          task.projectId === undefined || !archived.has(task.projectId)
        );
      })
      .sort(
        (left, right) =>
          right.updatedAt - left.updatedAt || left.id.localeCompare(right.id)
      );
  }

  /** One line of the overview for a project. */
  private lineOf(input: {
    project: ProjectView;
    projectTasks: readonly TaskView[];
    folders: Array<{ id: string; view: WorkspaceView | undefined }>;
    failedChecks: number;
    budget: Awaited<ReturnType<BudgetService["get"]>>;
    groups: readonly CostGroup[];
    period: Period;
    agentId: string | undefined;
    agentNames: Map<string, string>;
  }): ProjectLine {
    const {
      project,
      projectTasks,
      folders,
      failedChecks,
      budget,
      groups,
      period,
      agentId,
      agentNames,
    } = input;
    const open = projectTasks.filter(
      (task) => task.status !== "done" && task.status !== "cancelled"
    );
    const blocked = projectTasks.filter((task) => task.status === "blocked");
    const waiting = projectTasks.filter(
      (task) => task.waiting?.who === "person"
    );
    const changed = (task: TaskView): boolean =>
      task.updatedAt >= period.start &&
      task.updatedAt < period.end &&
      (agentId === undefined || task.agentProfileId === agentId);
    const running = projectTasks.filter(
      (task) => task.status === "in_progress" && changed(task)
    ).length;
    const blockedPeriod = blocked.filter(changed).length;
    const registered = folders
      .map((entry) => entry.view)
      .filter((view): view is WorkspaceView => view !== undefined);
    const mainView = folders[0]?.view;
    const agentRows = new Map<
      string,
      { id: string; name: string; open: number; running: number }
    >();
    for (const task of open) {
      if (!task.agentProfileId) continue;
      const row = agentRows.get(task.agentProfileId) ?? {
        id: task.agentProfileId,
        name: agentNames.get(task.agentProfileId) ?? task.agentProfileId,
        open: 0,
        running: 0,
      };
      row.open += 1;
      if (task.status === "in_progress") row.running += 1;
      agentRows.set(task.agentProfileId, row);
    }
    const agents = [...agentRows.values()].sort(
      (left, right) =>
        right.running - left.running ||
        right.open - left.open ||
        left.name.localeCompare(right.name) ||
        left.id.localeCompare(right.id)
    );
    const spend = new Map<string, number>();
    let priceUnknown = false;
    let lastRunAt: number | undefined;
    const callsByAgent = new Map<string, number>();
    for (const group of groups) {
      addMoney(spend, group);
      if (group.priceKnown === false) priceUnknown = true;
      lastRunAt =
        lastRunAt === undefined
          ? group.createdAt
          : Math.max(lastRunAt, group.createdAt);
      if (group.agentId) {
        callsByAgent.set(
          group.agentId,
          (callsByAgent.get(group.agentId) ?? 0) + group.calls
        );
      }
    }
    let topAgent: string | undefined;
    let topCalls = 0;
    for (const [agent, calls] of callsByAgent) {
      const name = agentNames.get(agent) ?? agent;
      if (
        calls > topCalls ||
        (calls === topCalls && topAgent !== undefined && name.localeCompare(topAgent) < 0)
      ) {
        topCalls = calls;
        topAgent = name;
      }
    }
    const budgetLine =
      budget && budget.state !== "unset"
        ? {
            limit: budget.limit,
            spent: budget.spent,
            left: Math.max(0, budget.limit - budget.spent),
            currency: budget.currency,
            state: budget.state as "ok" | "warning" | "hard-stop",
            alertAt: Math.round(budget.warningThreshold * 100),
          }
        : undefined;
    const reasons: ProjectHealthReason[] = [];
    if (
      blocked.length > 0
    ) {
      reasons.push("blocked");
    }
    if (waiting.length > 0) reasons.push("waiting");
    if (failedChecks > 0) reasons.push("checks");
    if (
      budgetLine &&
      (budgetLine.state === "warning" || budgetLine.state === "hard-stop")
    ) {
      reasons.push("budget");
    }
    if (registered.length === 0) reasons.push("no-folder");
    let health: ProjectHealth;
    let finalReasons: ProjectHealthReason[];
    if (project.archivedAt !== undefined) {
      health = "archived";
      finalReasons = [];
    } else if (project.pausedAt !== undefined) {
      health = "paused";
      finalReasons = [];
    } else {
      health = reasons.length > 0 ? "attention" : "healthy";
      finalReasons = reasons;
    }
    return {
      id: project.id,
      name: project.name,
      key: project.key,
      ...(project.description !== undefined
        ? { description: project.description }
        : {}),
      ...(project.billingCode !== undefined
        ? { billingCode: project.billingCode }
        : {}),
      ...(project.defaults !== undefined ? { defaults: project.defaults } : {}),
      pinned: Boolean(project.pinned),
      ...(project.pausedAt !== undefined ? { pausedAt: project.pausedAt } : {}),
      ...(project.archivedAt !== undefined
        ? { archivedAt: project.archivedAt }
        : {}),
      folders: registered.length,
      ...(mainView?.path ? { folder: basename(mainView.path) } : {}),
      openTasks: open.length,
      running,
      blocked: blockedPeriod,
      waiting: waiting.length,
      failedChecks,
      agents,
      ...(topAgent !== undefined ? { topAgent } : {}),
      ...(lastRunAt !== undefined ? { lastRunAt } : {}),
      spend: moneyList(spend),
      priceUnknown,
      ...(budgetLine ? { budget: budgetLine } : {}),
      health,
      reasons: finalReasons,
    };
  }

  /** One row of the task lists of the Projects page. */
  private taskRow(
    task: TaskView,
    projectNames: Map<string, string>,
    agentNames: Map<string, string>
  ): ProjectTaskRow {
    const projectName = task.projectId
      ? projectNames.get(task.projectId)
      : undefined;
    const agent = task.agentProfileId
      ? agentNames.get(task.agentProfileId) ?? task.agentProfileId
      : undefined;
    return {
      id: task.id,
      title: task.title,
      status: task.status,
      priority: task.priority,
      ...(task.projectId !== undefined ? { projectId: task.projectId } : {}),
      ...(projectName !== undefined ? { projectName } : {}),
      ...(task.workspaceId !== undefined ? { folderId: task.workspaceId } : {}),
      ...(agent !== undefined ? { agent } : {}),
      ...(task.waiting !== undefined
        ? { waiting: { on: task.waiting.on, why: task.waiting.why } }
        : {}),
      updatedAt: task.updatedAt,
    };
  }

  /** Agent profile names by id. */
  private async agentNames(
    args: MaybeContextualArg<any>[]
  ): Promise<Map<string, string>> {
    const profiles = this.deps.profiles
      ? await this.deps.profiles.list(...args)
      : [];
    return new Map(profiles.map((profile) => [profile.id, profile.name]));
  }

  /** Calls of the period, or nothing when cost tracking is off. */
  private async groupsOf(
    period: Period,
    args: MaybeContextualArg<any>[]
  ): Promise<CostGroup[]> {
    const cost = this.deps.cost?.();
    if (!cost) return [];
    return cost.groups(period.from, period.to, ...args);
  }

  /** Every folder of each project with the registered workspace that answers it. */
  private async foldersOf(
    projects: readonly ProjectView[],
    args: MaybeContextualArg<any>[]
  ): Promise<Map<string, Array<{ id: string; view: WorkspaceView | undefined }>>> {
    const cache = new Map<string, WorkspaceView | undefined>();
    const result = new Map<
      string,
      Array<{ id: string; view: WorkspaceView | undefined }>
    >();
    for (const project of projects) {
      const folders: Array<{ id: string; view: WorkspaceView | undefined }> =
        [];
      for (const id of project.workspaceIds) {
        if (!cache.has(id)) {
          let view: WorkspaceView | undefined;
          try {
            view = await this.deps.workspaces.get(id, ...args);
          } catch (error: unknown) {
            log.warn(`Could not read folder "${id}"`, {
              folderId: id,
              error: whyOf(error),
            });
          }
          cache.set(id, view);
        }
        folders.push({ id, view: cache.get(id) });
      }
      result.set(project.id, folders);
    }
    return result;
  }

  /** Failing or timed-out last runs of the checks of one folder; read once per folder. */
  private failedChecksOf(
    workspaceId: string,
    cache: Map<string, Promise<number>>,
    args: MaybeContextualArg<any>[]
  ): Promise<number> {
    const existing = cache.get(workspaceId);
    if (existing) return existing;
    const read = (async () => {
      try {
        const runs = await this.deps.checks.last(workspaceId, ...args);
        return runs.filter(
          (run) => run.result === "fail" || run.result === "timeout"
        ).length;
      } catch (error: unknown) {
        log.warn(`Could not read the checks of folder "${workspaceId}"`, {
          folderId: workspaceId,
          error: whyOf(error),
        });
        return 0;
      }
    })();
    cache.set(workspaceId, read);
    return read;
  }
}
