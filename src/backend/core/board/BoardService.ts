import "reflect-metadata";
import { createHash } from "node:crypto";
import { Service, service } from "@decaf-ts/core";
import type { MaybeContextualArg } from "@decaf-ts/core";
import { ProjectService } from "../project/ProjectService";
import { CostService } from "../cost/CostService";
import type { CostRow } from "../cost/CostRow";
import { localDay } from "../cost/days";
import { BoardSourceError, TaskError, TaskNotFoundError } from "../task/errors";
import type { Task } from "../task/models";
import { TaskService } from "../task/TaskService";
import type { TaskFlowService } from "../task/TaskFlowService";
import { projectCost, taskOfRow } from "../task/cost";
import { TASK_KINDS } from "../task/types";
import type {
  BoardColumnTasks,
  BoardCostToday,
  BoardColumnView,
  BoardFilter,
  BoardIntakeResult,
  BoardView,
  ExternalTaskInput,
  TaskStatus,
  TaskView,
} from "../task/types";
import type { EffectiveBindingResolver } from "../scoping/EffectiveBindingResolver";
import type {
  BindingScope,
  EffectiveIntegrationBinding,
} from "../scoping/models";
import "./BoardColumnService";
import type { BoardColumnService } from "./BoardColumnService";
import { BoardSourceRegistry } from "./BoardSourceRegistry";
import type { BoardSyncService } from "./BoardSyncService";
import { placeOf } from "./columns";
import {
  sourceConfigOf,
  type BoardSourceConfig,
  type BoardSourceStatusAction,
} from "./sources";
import {
  LOCAL_BOARD_SOURCE,
  type BoardIntakeScope,
  type BoardSourceProvider,
} from "./types";

/**
 * @description Scope selector accepted by scoped board intake.
 * @summary Supplies any of `organizationId`, `projectId`, or `workspaceId`.
 * A call counts as scoped only when at least one of those ids is defined;
 * otherwise the intake stays unscoped and the provider keeps its global
 * environment settings.
 * @typedef {BindingScope} BoardIntakeOptions
 * @memberOf module:harness
 */
export type BoardIntakeOptions = BindingScope;

const DEFAULT_PAGE_LIMIT = 50;
const MAX_PAGE_LIMIT = 200;

function validateLimit(value: unknown): number {
  if (value === undefined || value === null) return DEFAULT_PAGE_LIMIT;
  if (
    typeof value !== "number" ||
    !Number.isInteger(value) ||
    value < 1 ||
    value > MAX_PAGE_LIMIT
  ) {
    throw new TaskError(
      `limit must be a whole number from 1 to ${MAX_PAGE_LIMIT}`
    );
  }
  return value;
}

function validatePage(value: unknown): number {
  if (value === undefined || value === null) return 1;
  if (typeof value !== "number" || !Number.isInteger(value) || value < 1) {
    throw new TaskError("page must be a whole number from 1");
  }
  return value;
}

function scopeOf(filter: BoardFilter): {
  projectId?: string;
  workspaceId?: string;
  sessionId?: string;
} {
  return {
    projectId: filter.projectId,
    workspaceId: filter.workspaceId,
    sessionId: filter.sessionId,
  };
}

function archivedOf(task: TaskView): boolean {
  return task.archivedAt !== undefined && task.archivedAt !== null;
}

function matchesFilter(task: TaskView, filter: BoardFilter): boolean {
  if (filter.agentId) {
    if (filter.agentId === "none") {
      if (task.agentProfileId) return false;
    } else if (task.agentProfileId !== filter.agentId) {
      return false;
    }
  }
  if (filter.source && task.source !== filter.source) return false;
  if (filter.label && !(task.labels ?? []).includes(filter.label)) {
    return false;
  }
  if (filter.text) {
    const needle = filter.text.toLowerCase();
    const haystack = [task.title, task.description ?? "", task.externalId ?? ""]
      .join("\n")
      .toLowerCase();
    if (!haystack.includes(needle)) return false;
  }
  return true;
}

function statusMapRowOf(
  config: BoardSourceConfig,
  name: string | undefined
): BoardSourceConfig["statusMap"][number] | undefined {
  const needle = (name ?? "").trim().toLowerCase();
  if (!needle) return undefined;
  return config.statusMap.find(
    (row) => row.from.trim().toLowerCase() === needle
  );
}

function ticketIdOf(sourceId: string, externalId: string): string {
  const digest = createHash("sha256")
    .update(`${sourceId}:${externalId}`)
    .digest("hex")
    .slice(0, 32);
  return `ticket-${digest}`;
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function columnOrder(status: TaskStatus) {
  if (status === "done" || status === "cancelled") {
    return (left: TaskView, right: TaskView): number =>
      right.updatedAt - left.updatedAt ||
      left.id.localeCompare(right.id);
  }
  return (left: TaskView, right: TaskView): number =>
    left.order - right.order ||
    left.createdAt - right.createdAt ||
    left.id.localeCompare(right.id);
}

/**
 * @description Board aggregation service.
 * @summary Combines the local task columns with every registered board source
 * and imports external items on demand. The local source always exists; Jira
 * and GitHub intakes appear only while their plugins are enabled because the
 * plugin bundle owns the registry registration.
 * @class BoardService
 * @extends Service
 * @category Board
 * @example
 * ```typescript
 * import { Service } from "@decaf-ts/core";
 *
 * const board = Service.get<BoardService>("harness-board");
 * console.log((await board.view()).columns.length);
 * await board.intake("jira");
 * ```
 */
@service("harness-board")
export class BoardService extends Service {
  constructor() {
    super();
  }

  private tasks(): TaskService {
    return Service.get<TaskService>("harness-tasks");
  }

  private columns(): BoardColumnService {
    return Service.get<BoardColumnService>("harness-board-columns");
  }

  private sources(): BoardSourceRegistry {
    return Service.get<BoardSourceRegistry>("harness-board-sources");
  }

  private projects(): ProjectService {
    return Service.get<ProjectService>("harness-projects");
  }

  private effective(): EffectiveBindingResolver {
    return Service.get<EffectiveBindingResolver>("harness-effective-bindings");
  }

  /**
   * @description Build the aggregate board view.
   * @summary The columns are the visible ones of the project — the one asked,
   * else the one of the workspace, else every column — ordered by the column
   * service. Each card goes to the column {@link placeOf} answers; a card no
   * visible column holds is left out. The cards pass the filters of
   * `agentId`, `source`, `label` and `text`; cards put away leave the board
   * unless `archived` is true. `limit` is 1 to 200, 50 when absent. `total` is
   * the number of cards of the column before the cut; a column that holds
   * `done` or `cancelled` lists its newest first by `updatedAt`, the others by
   * `order` and `createdAt`. `revision` is the revision of its scope row (`0`
   * when the scope has none), the value a change of the column sends as
   * `expectedRevision`. The answer also carries the labels of the scope before
   * the filters (alphabetical, at most 100) and the cost of today of the cards
   * of the scope.
   * @param {BoardFilter} [filter] - scope and filters of the read.
   * @param {{ limit?: number }} [page] - how many cards each column draws, 1 to 200, 50 when absent.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<BoardView>} columns, sources, labels and the cost of today.
   */
  async view(
    filter: BoardFilter = {},
    page: { limit?: number } = {},
    ...args: MaybeContextualArg<any>
  ): Promise<BoardView> {
    const limit = validateLimit(page?.limit);
    const projectId = await this.projectOf(filter, ...args);
    const definitions = await this.columns().list({ projectId }, ...args);
    const scopeTasks = await this.tasks().list(scopeOf(filter), ...args);
    const labels = [
      ...new Set(scopeTasks.flatMap((task) => task.labels ?? [])),
    ]
      .sort()
      .slice(0, 100);
    const costToday = await this.costTodayOf(scopeTasks, ...args);
    const views: BoardColumnView[] = definitions.map((column) => ({
      id: column.id,
      title: column.title,
      status: column.status,
      statuses: [column.status],
      origin: column.origin,
      total: 0,
      tasks: [],
      revision: column.revision ?? 0,
    }));
    const byId = new Map(views.map((column) => [column.id, column]));
    const cards = scopeTasks.filter(
      (task) =>
        archivedOf(task) === Boolean(filter.archived) &&
        matchesFilter(task, filter)
    );
    for (const task of cards) {
      const columnId = placeOf(task, definitions);
      if (!columnId) continue;
      const column = byId.get(columnId);
      if (!column) continue;
      column.tasks.push(task);
      column.total += 1;
    }
    for (const column of views) {
      column.tasks.sort(columnOrder(column.status));
      // ponytail: cut after the place is known, in memory; a store query when a project has many thousands of cards
      column.tasks = column.tasks.slice(0, limit);
    }
    const estimates = await this.estimatesOf(
      views.flatMap((column) => column.tasks),
      ...args
    );
    if (estimates.size) {
      for (const column of views) {
        column.tasks = column.tasks.map((task) => {
          const estimate = estimates.get(task.id);
          return estimate ? { ...task, costEstimate: estimate } : task;
        });
      }
    }
    return {
      columns: views,
      sources: [LOCAL_BOARD_SOURCE, ...this.sources().list()],
      labels,
      costToday,
    };
  }

  /**
   * @description Read one page of the cards of a column
   * @summary The column must exist in the scope or a `404` is thrown; the
   * filters are those of {@link view}, and `page` is a whole number from 1
   * (1 when absent) and `limit` from 1 to 200 (50 when absent). A page after
   * the last one has no cards and the same total.
   * @param {string} columnId - the column asked.
   * @param {BoardFilter} [filter] - scope and filters of the read.
   * @param {{ page?: number; limit?: number }} [page] - page and cards of it.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<BoardColumnTasks>} the cards of the page and the total before the cut.
   * @throws {TaskNotFoundError} (404) when the column does not exist in the scope.
   * @throws {TaskError} (400) when `page` or `limit` is not valid.
   */
  async columnTasks(
    columnId: string,
    filter: BoardFilter = {},
    page: { page?: number; limit?: number } = {},
    ...args: MaybeContextualArg<any>
  ): Promise<BoardColumnTasks> {
    const limit = validateLimit(page?.limit);
    const number = validatePage(page?.page);
    const projectId = await this.projectOf(filter, ...args);
    const definitions = await this.columns().list({ projectId }, ...args);
    const column = definitions.find((entry) => entry.id === columnId);
    if (!column) {
      throw new TaskNotFoundError(`Column "${String(columnId)}" was not found`);
    }
    const scopeTasks = await this.tasks().list(scopeOf(filter), ...args);
    const cards = scopeTasks
      .filter(
        (task) =>
          archivedOf(task) === Boolean(filter.archived) &&
          placeOf(task, definitions) === columnId &&
          matchesFilter(task, filter)
      )
      .sort(columnOrder(column.status));
    const total = cards.length;
    const start = (number - 1) * limit;
    const pageTasks = cards.slice(start, start + limit);
    const estimates = await this.estimatesOf(pageTasks, ...args);
    return {
      tasks: estimates.size
        ? pageTasks.map((task) => {
            const estimate = estimates.get(task.id);
            return estimate ? { ...task, costEstimate: estimate } : task;
          })
        : pageTasks,
      total,
    };
  }

  /**
   * @description About what the cards that wait are left to spend
   * @summary A card in `backlog` or `todo`, with an agent and no cost row of
   * its own, asks {@link projectCost} for its branch; `known` with `counted`
   * above 0 and a currency gives the `left` amount and that currency. Every
   * task and every cost row are read once for the answer.
   * @param {readonly TaskView[]} cards - the cards in the answer.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<Map<string, { amount: number; currency: string }>>} the estimate of each card that has one, by task id.
   */
  private async estimatesOf(
    cards: readonly TaskView[],
    ...args: MaybeContextualArg<any>
  ): Promise<Map<string, { amount: number; currency: string }>> {
    const estimates = new Map<string, { amount: number; currency: string }>();
    const candidates = cards.filter(
      (task) =>
        (task.status === "backlog" || task.status === "todo") &&
        Boolean(task.agentProfileId)
    );
    if (!candidates.length) return estimates;
    let service: CostService | undefined;
    try {
      service = Service.get<CostService>("harness-cost");
    } catch {
      service = undefined;
    }
    const rows: readonly CostRow[] = service ? await service.all(...args) : [];
    const tasks = await this.tasks().list({ kinds: TASK_KINDS }, ...args);
    const own = new Set<string>();
    for (const row of rows) {
      const id = taskOfRow(row, tasks);
      if (id !== undefined) own.add(id);
    }
    const now = Date.now();
    // ponytail: one pass over the rows for each such card; keep the means of the agents in one map when a board has thousands
    for (const card of candidates) {
      if (own.has(card.id)) continue;
      const projection = projectCost(card.id, tasks, rows, now);
      if (
        projection.known &&
        projection.counted > 0 &&
        projection.currency !== undefined
      ) {
        estimates.set(card.id, {
          amount: projection.left ?? 0,
          currency: projection.currency,
        });
      }
    }
    return estimates;
  }

  private async projectOf(
    filter: BoardFilter,
    ...args: MaybeContextualArg<any>
  ): Promise<string | undefined> {
    return (
      filter.projectId ??
      (filter.workspaceId
        ? await this.projects().projectOf(
            { workspaceId: filter.workspaceId },
            ...args
          )
        : undefined)
    );
  }

  private async costTodayOf(
    scopeTasks: readonly TaskView[],
    ...args: MaybeContextualArg<any>
  ): Promise<BoardCostToday> {
    const today = localDay(Date.now());
    let service: CostService | undefined;
    try {
      service = Service.get<CostService>("harness-cost");
    } catch {
      service = undefined;
    }
    const rows: CostRow[] = service
      ? await service.saved(today, today, undefined, ...args)
      : [];
    const all = await this.tasks().list({ kinds: TASK_KINDS }, ...args);
    const scopeIds = new Set(scopeTasks.map((task) => task.id));
    const included = rows.filter((row) => {
      const id = taskOfRow(row, all);
      return id !== undefined && scopeIds.has(id);
    });
    const totals = new Map<string, number>();
    let priceKnown = true;
    for (const row of included) {
      const currency = row.currency || "USD";
      totals.set(
        currency,
        (totals.get(currency) ?? 0) +
          (Number.isFinite(row.totalCost) ? row.totalCost : 0)
      );
      if (row.priceKnown === false) priceKnown = false;
    }
    const amounts = [...totals.entries()]
      .sort(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0))
      .map(([currency, amount]) => ({ amount, currency }));
    return { amounts, priceKnown };
  }

  /**
   * @description Import external items from one board source.
   * @summary Pulls the provider rows and processes them by `(source, externalId)`.
   * Each item with no external id is left out with "The ticket has no id".
   * An existing card has its title, description, assignee, branch and labels
   * refreshed; when its ticket status differs from the stored one, the new
   * status is stored, logged and told to `onTicket`, and the mapped action of
   * `statusMap` runs: `run` starts an agent that the card has, `stop` moves an
   * `in_progress` card to `blocked`, and `archive` puts a finished card away.
   * A first status on a card that had none stored is stored with no action.
   * A new card enters the column mapped for its status, with the status of
   * that column and the deterministic id `ticket-<32 hex>`; with no mapping
   * the status of the item is used, as before. The status of a card that
   * exists is never written here. An item that a column of its mapping no
   * longer holds is left out with the reason. `BoardIntakeResult.refused`
   * lists each ticket left out with its reason.
   *
   * When a scoped call resolves an intake project, both upsert branches are
   * attributed: a newly imported row is stamped with that `projectId`, and an
   * existing row that has no `projectId` gains it, so a prior unscoped import
   * is reconciled into the project on the next scoped run. A row that already
   * belongs to a project keeps its assignment.
   *
   * An unscoped call leaves the provider `scope` undefined, so the provider
   * keeps its existing global environment settings. A scoped call resolves the
   * effective integration binding for the provider (most-specific scope first,
   * skipping bindings with `enabled: false`) and hands the provider a
   * {@link BoardIntakeScope} carrying that integration plus its credential
   * binding metadata. The provider builds its client from the effective
   * integration config and resolves the referenced credential secret
   * internally; the secret is never logged or returned by this method.
   * @param {string} sourceId - registered source id.
   * @param {BoardIntakeOptions} [options] - optional project/workspace scope.
   * When it defines an organization, project, or workspace id the intake is
   * scoped to the effective enabled integration binding; when empty the intake
   * stays unscoped and uses the provider's global settings.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<BoardIntakeResult>} imported rows, a skipped count and the reason of each ticket left out.
   * @throws {BoardSourceError} when the source is unknown, returns a non-array
   * payload, or the provider fails (including a provider-side disabled
   * integration guard).
   * @throws {ScopeError} `BINDING_NOT_FOUND` when a scoped call has no enabled
   * integration binding at any level; there is no global fallback.
   */
  async intake(
    sourceId: string,
    options: BoardIntakeOptions = {},
    ...args: MaybeContextualArg<any>
  ): Promise<BoardIntakeResult> {
    const provider = this.sources().get(sourceId);
    if (!provider) {
      throw new BoardSourceError(`Unknown board source "${sourceId}"`);
    }
    const intakeScope = await this.intakeScope(provider.provider, options, ...args);
    const items = (await this.sources().intake(
      sourceId,
      intakeScope
    )) as ExternalTaskInput[];
    if (!Array.isArray(items)) {
      throw new BoardSourceError(
        `Board source "${sourceId}" returned a non-array intake payload`
      );
    }
    return this.processItems(
      sourceId,
      provider,
      items,
      intakeScope,
      undefined,
      ...args
    );
  }

  /**
   * @description Import items already brought from one board source
   * @summary The item path of {@link intake}, used when a source returns
   * tickets by address as well as by a reading.
   * @param {string} sourceId - registered source id.
   * @param {ExternalTaskInput[]} items - tickets to process.
   * @param {BoardIntakeOptions} [options] - optional project/workspace scope.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<BoardIntakeResult>} imported rows, a skipped count and the reason of each ticket left out.
   * @throws {BoardSourceError} when the source is unknown or the payload is not a list.
   */
  async intakeItems(
    sourceId: string,
    items: ExternalTaskInput[],
    options: BoardIntakeOptions = {},
    ...args: MaybeContextualArg<any>
  ): Promise<BoardIntakeResult> {
    const provider = this.sources().get(sourceId);
    if (!provider) {
      throw new BoardSourceError(`Unknown board source "${sourceId}"`);
    }
    if (!Array.isArray(items)) {
      throw new BoardSourceError(
        `Board source "${sourceId}" returned a non-array intake payload`
      );
    }
    const intakeScope = await this.intakeScope(provider.provider, options, ...args);
    return this.processItems(sourceId, provider, items, intakeScope, false, ...args);
  }

  private syncService(): BoardSyncService | undefined {
    try {
      return Service.get("harness-board-sync") as unknown as BoardSyncService;
    } catch {
      return undefined;
    }
  }

  private flowService(): TaskFlowService | undefined {
    try {
      return Service.get<TaskFlowService>("harness-task-flow");
    } catch {
      return undefined;
    }
  }

  private async processItems(
    sourceId: string,
    provider: BoardSourceProvider,
    items: ExternalTaskInput[],
    intakeScope: BoardIntakeScope | undefined,
    firstReading: boolean | undefined,
    ...args: MaybeContextualArg<any>
  ): Promise<BoardIntakeResult> {
    const scopeProjectId = intakeScope
      ? await this.intakeProjectId(intakeScope, ...args)
      : undefined;
    const binding = intakeScope?.integration?.binding;
    const bindingId = binding?.id ?? "";
    const config = binding
      ? sourceConfigOf(binding.config, sourceId)
      : sourceConfigOf({}, sourceId);
    const columnScope = scopeProjectId ? { projectId: scopeProjectId } : {};
    const log = this.syncService();
    const first =
      typeof firstReading === "boolean"
        ? firstReading
        : log
          ? await log.isFirstReading(sourceId, bindingId, ...args)
          : false;
    const record = async (
      outcome: "created" | "updated" | "skipped" | "failed",
      text: string,
      externalId?: string,
      taskId?: string
    ): Promise<void> => {
      if (!log) return;
      await log.record(
        {
          sourceId,
          bindingId,
          direction: "pull",
          outcome,
          ...(externalId !== undefined ? { externalId } : {}),
          ...(taskId !== undefined ? { taskId } : {}),
          text,
        },
        ...args
      );
    };
    const existing = (await this.tasks().list(
      { source: provider.source },
      ...args
    )) as TaskView[];
    const byExternal = new Map(
      existing
        .filter((task) => task.externalId)
        .map((task) => [task.externalId as string, task])
    );
    const byId = new Map(existing.map((task) => [task.id, task]));
    const imported: TaskView[] = [];
    const refused: { externalId?: string; why: string }[] = [];
    let skipped = 0;
    const leaveOut = async (
      why: string,
      externalId?: string,
      taskId?: string
    ): Promise<void> => {
      skipped += 1;
      refused.push({ ...(externalId !== undefined ? { externalId } : {}), why });
      await record("skipped", why, externalId, taskId);
    };
    for (const item of items) {
      const externalId =
        typeof item?.externalId === "string" ? item.externalId.trim() : "";
      if (!externalId) {
        await leaveOut("The ticket has no id");
        continue;
      }
      let current = byExternal.get(externalId);
      let reconciled = false;
      if (!current && provider.source === "github") {
        const url =
          typeof item.externalUrl === "string" ? item.externalUrl.trim() : "";
        if (url) {
          const legacy = existing.find(
            (task) =>
              task.source === provider.source &&
              typeof task.externalId === "string" &&
              /^\d+$/.test(task.externalId) &&
              (task.externalUrl ?? "").trim() === url
          );
          if (legacy) {
            current = legacy;
            reconciled = true;
          }
        }
      }
      if (current) {
        const updated = await this.refreshCard(
          current,
          externalId,
          item,
          reconciled,
          { sourceId, bindingId, config, scopeProjectId, log, first },
          ...args
        );
        byExternal.set(externalId, updated);
        byId.set(updated.id, updated);
        imported.push(updated);
        continue;
      }
      if (!config.createTasks) continue;
      const incoming =
        typeof item.externalStatus === "string"
          ? item.externalStatus.trim()
          : "";
      let statusValue: TaskStatus | undefined = item.status;
      let columnId: string | undefined;
      let action: BoardSourceStatusAction | undefined;
      if (config.statusMap.length > 0) {
        const mapping = statusMapRowOf(config, incoming);
        if (!mapping) {
          await leaveOut(
            `No column for the status "${incoming}"`,
            externalId
          );
          continue;
        }
        let column: Awaited<ReturnType<BoardColumnService["find"]>>;
        try {
          column = await this.columns().find(
            mapping.columnId,
            columnScope,
            ...args
          );
        } catch (error: unknown) {
          if (!(error instanceof TaskNotFoundError)) throw error;
          await leaveOut(
            `The column of "${mapping.columnId}" does not exist`,
            externalId
          );
          continue;
        }
        statusValue = column.status;
        columnId = column.id;
        action = mapping.action;
      }
      const id = ticketIdOf(sourceId, externalId);
      const already = byId.get(id);
      if (already) {
        const updated = await this.refreshCard(
          already,
          externalId,
          item,
          false,
          { sourceId, bindingId, config, scopeProjectId, log, first },
          ...args
        );
        byExternal.set(externalId, updated);
        byId.set(updated.id, updated);
        imported.push(updated);
        continue;
      }
      log?.markSyncing(id);
      let created: TaskView;
      try {
        created = await this.tasks().create(
          {
            id,
            title: item.title,
            description: item.description,
            priority: item.priority,
            assignee: item.assignee,
            status: statusValue,
            source: provider.source,
            externalId,
            externalUrl: item.externalUrl,
            branch: item.branch,
            projectId: scopeProjectId,
            ...(columnId !== undefined ? { columnId } : {}),
            ...(item.labels !== undefined && item.labels !== null
              ? { labels: item.labels }
              : {}),
            ...(item.comments !== undefined ? { comments: item.comments } : {}),
            ...(incoming.length ? { externalStatus: incoming } : {}),
          },
          ...args
        );
      } finally {
        log?.unmarkSyncing(id);
      }
      byExternal.set(externalId, created);
      byId.set(created.id, created);
      imported.push(created);
      await record("created", item.title ?? externalId, externalId, created.id);
      log?.notifyTicket({ task: created, sourceId, type: "new", first });
      if (action === "run") {
        await record(
          "skipped",
          "The card has no agent",
          externalId,
          created.id
        );
      }
    }
    return { sourceId, imported, skipped, refused };
  }

  private async refreshCard(
    current: TaskView,
    externalId: string,
    item: ExternalTaskInput,
    reconciled: boolean,
    context: {
      sourceId: string;
      bindingId: string;
      config: BoardSourceConfig;
      scopeProjectId?: string;
      log?: BoardSyncService;
      first: boolean;
    },
    ...args: MaybeContextualArg<any>
  ): Promise<TaskView> {
    const storedStatus = (current.externalStatus ?? "").trim();
    const incoming =
      typeof item.externalStatus === "string"
        ? item.externalStatus.trim()
        : "";
    const changed =
      incoming.length > 0 &&
      incoming.toLowerCase() !== storedStatus.toLowerCase();
    const first = changed && storedStatus.length === 0;
    const attachProject =
      context.scopeProjectId && !current.projectId
        ? { projectId: context.scopeProjectId }
        : {};
    context.log?.markSyncing(current.id);
    let updated: TaskView;
    try {
      updated = await this.tasks().update(
        current.id,
        {
          ...(item.title !== undefined && item.title !== null
            ? { title: item.title }
            : {}),
          description: item.description,
          assignee: item.assignee,
          branch: item.branch,
          ...(item.labels !== undefined && item.labels !== null
            ? { labels: item.labels }
            : {}),
          ...(item.comments !== undefined ? { comments: item.comments } : {}),
          ...(reconciled ? { externalId } : {}),
          ...(changed ? { externalStatus: incoming } : {}),
          ...attachProject,
        },
        ...args
      );
    } finally {
      context.log?.unmarkSyncing(current.id);
    }
    if (!changed || first) return updated;
    if (context.log) {
      await context.log.record(
        {
          sourceId: context.sourceId,
          bindingId: context.bindingId,
          direction: "pull",
          outcome: "updated",
          externalId,
          taskId: updated.id,
          text: `${externalId}: ${storedStatus} → ${incoming}`,
        },
        ...args
      );
      context.log.notifyTicket({
        task: updated,
        sourceId: context.sourceId,
        type: "moved",
        first: context.first,
        from: storedStatus,
        to: incoming,
      });
    }
    const mapping = statusMapRowOf(context.config, incoming);
    if (mapping && mapping.action !== "none") {
      context.log?.markSyncing(updated.id);
      try {
        await this.applyStatusAction(
          updated,
          mapping.action,
          externalId,
          context,
          ...args
        );
      } finally {
        context.log?.unmarkSyncing(updated.id);
      }
      return this.tasks().get(updated.id, ...args);
    }
    return updated;
  }

  private async applyStatusAction(
    task: TaskView,
    action: BoardSourceStatusAction,
    externalId: string,
    context: {
      sourceId: string;
      bindingId: string;
      log?: BoardSyncService;
    },
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    if (action === "none") return;
    const record = async (
      outcome: "skipped" | "failed",
      text: string
    ): Promise<void> => {
      if (!context.log) return;
      await context.log.record(
        {
          sourceId: context.sourceId,
          bindingId: context.bindingId,
          direction: "pull",
          outcome,
          externalId,
          taskId: task.id,
          text,
        },
        ...args
      );
    };
    if (action === "run") {
      if (!task.agentProfileId) {
        await record("skipped", "The card has no agent");
        return;
      }
      const flow = this.flowService();
      if (!flow) {
        await record("failed", "The task flow is not available");
        return;
      }
      try {
        const answer = await flow.start(
          task.id,
          { by: "program" },
          ...args
        );
        if (answer.status !== "in_progress") {
          await record(
            "failed",
            answer.waiting?.why ?? "The card did not start: its project is stopped"
          );
        }
      } catch (error: unknown) {
        await record("failed", errorText(error));
      }
      return;
    }
    if (action === "stop") {
      if (task.status !== "in_progress") return;
      const flow = this.flowService();
      if (!flow) {
        await record("failed", "The task flow is not available");
        return;
      }
      try {
        await flow.move(task.id, "blocked", { by: "program" }, ...args);
      } catch (error: unknown) {
        await record("failed", errorText(error));
      }
      return;
    }
    if (action === "archive") {
      try {
        await this.tasks().archive([task.id], true, ...args);
        if (task.status !== "done" && task.status !== "cancelled") {
          await record("skipped", "The card is not finished");
        }
      } catch (error: unknown) {
        await record("failed", errorText(error));
      }
    }
  }

  /**
   * @description Resolve the effective integration binding for a provider in a
   * scope.
   * @param {string} provider - provider identifier.
   * @param {BindingScope} [scope] - project/workspace/organization selector.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<(EffectiveIntegrationBinding|undefined)>} the winning
   * binding, or `undefined` when no binding exists at any level.
   */
  async findIntegration(
    provider: string,
    scope: BindingScope = {},
    ...args: MaybeContextualArg<any>
  ): Promise<EffectiveIntegrationBinding | undefined> {
    return this.effective().findIntegration(scope, provider, ...args);
  }

  /**
   * @description Resolve the effective integration binding for a provider in a
   * scope, throwing a 404 when none exists.
   * @param {string} provider - provider identifier.
   * @param {BindingScope} [scope] - project/workspace/organization selector.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<EffectiveIntegrationBinding>} the winning binding.
   * @throws {ScopeError} `BINDING_NOT_FOUND` when no level supplies the provider.
   */
  async effectiveIntegration(
    provider: string,
    scope: BindingScope = {},
    ...args: MaybeContextualArg<any>
  ): Promise<EffectiveIntegrationBinding> {
    return this.effective().resolveIntegration(scope, provider, ...args);
  }

  /**
   * @description Resolve the project a scoped board import should attribute its
   * tasks to.
   * @summary A scope's own `projectId` wins when present. A workspace-only scope
   * falls back to the single project bound to that workspace, and returns
   * `undefined` when the workspace has zero or multiple projects, so an
   * ambiguous workspace never mis-attributes an import.
   * @param {BoardIntakeScope} scope - resolved intake scope carrying the project
   * and/or workspace selector.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<(string|undefined)>} the project id to stamp on imported
   * tasks, or `undefined` when the scope does not resolve to exactly one project.
   */
  private async intakeProjectId(
    scope: BoardIntakeScope,
    ...args: MaybeContextualArg<any>
  ): Promise<string | undefined> {
    const projectId = scope.projectId?.trim();
    if (projectId) return projectId;
    const workspaceId = scope.workspaceId?.trim();
    if (!workspaceId) return undefined;
    return this.projects().projectOf({ workspaceId }, ...args);
  }

  private async intakeScope(
    provider: string,
    options: BoardIntakeOptions = {},
    ...args: MaybeContextualArg<any>
  ): Promise<BoardIntakeScope | undefined> {
    const scoped =
      options.projectId !== undefined ||
      options.workspaceId !== undefined ||
      options.organizationId !== undefined;
    if (!scoped) return undefined;
    const integration = await this.effective().resolveIntegration(
      options,
      provider,
      ...args
    );
    const scope: BoardIntakeScope = {
      organizationId: options.organizationId,
      projectId: options.projectId,
      workspaceId: options.workspaceId,
      integration,
    };
    if (integration.credential) {
      scope.credential = {
        binding: integration.credential,
        effectiveScope: integration.credential.scopeType,
        sourceId: integration.credential.scopeId,
      };
    }
    return scope;
  }
}

/**
 * @description Compatibility alias exposing the persisted task row type.
 * @typedef {Task} BoardTaskRow
 */
export type BoardTaskRow = Task;
