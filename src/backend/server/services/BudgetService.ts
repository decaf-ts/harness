import "reflect-metadata";
import { Service, type MaybeContextualArg } from "@decaf-ts/core";
import { Logging } from "@decaf-ts/logging";
import type { ChangeLogService } from "../../core/changes/ChangeLogService";
import type { EventBus } from "../../core/events/EventBus";
import type { LlmSelector } from "../../core/llm/LlmSelector";
import type { ProjectView } from "../../core/project/models";
import type { ProjectService } from "../../core/project/ProjectService";
import type { AgentProfileService } from "../../core/studio/AgentProfileService";
import type { CostTotals } from "../../core/cost/CostService";
import type { CostRow } from "../../core/cost/CostRow";
import { localDay } from "../../core/cost/days";
import {
  spentIn,
  type SpendFilter,
  type SpendPeriod,
  type SpendSum,
} from "../../core/cost/spent";
import { rowsOfTree, taskOfRow } from "../../core/task/cost";
import type { BudgetStop } from "../../core/task/budget";
import type { TaskView } from "../../core/task/types";
import { HarnessError } from "../../../shared/errors";
import {
  budgetValidationError,
  defaultBudgetLayer,
  normalizeBudgetLayer,
  parseBudgetState,
  ratioState,
  resolveBudgetScope,
  type BudgetAgentUsage,
  type BudgetAlertView,
  type BudgetLayer,
  type BudgetProjectView,
  type BudgetProviderUsage,
  type BudgetScope,
  type BudgetScopeInput,
  type BudgetState,
  type BudgetUpdateInput,
  type BudgetsView,
  type HarnessBudgetView,
  type ResolvedBudgetScope,
} from "../models/budget.model";
import type { SettingsService } from "./SettingsService";

const log = Logging.for("HarnessBudgetService");

/** Bus channel dispatched after a budget layer is stored. */
export const BUDGET_CHANGED_CHANNEL = "budget/changed";

/** Bus channel dispatched when a limit reaches its alert or its end. */
export const BUDGET_ALERT_CHANNEL = "budget/alert";

export interface BudgetCostSource {
  rows(sessionId?: string): CostRow[];
  totals(sessionId?: string): CostTotals;
  all?(...args: MaybeContextualArg<any>[]): Promise<readonly CostRow[]>;
}

/**
 * @description One alert candidate of a layer, with the value already told
 * @summary Internal shape of {@link BudgetService.alertRecords}; `alerted` is
 * the stored value for this limit key, absent when never told.
 * @interface BudgetAlertRecord
 * @category Budget
 */
export interface BudgetAlertRecord extends BudgetAlertView {
  period: string;
  ask: boolean;
  alerted?: string;
}

/**
 * @description What one budget check covers
 * @summary The task at work and every task known (so a cap of an ancestor
 * and the tree of rows count), the project, the provider, the agent profile
 * and the run about to be called. Any field may be absent.
 * @interface BudgetCheckScope
 * @category Budget
 */
export interface BudgetCheckScope {
  projectId?: string;
  provider?: string;
  agentId?: string;
  runId?: string;
  task?: TaskView;
  tasks?: readonly TaskView[];
}

/**
 * @description The amount above which the next call asks, when a layer sets one
 * @summary `scope` is the layer that holds it: the project layer when it sets
 * `askAbove`, else the installation layer; `currency` is that layer's currency.
 * @interface BudgetAskAbove
 * @category Budget
 */
export interface BudgetAskAbove {
  amount: number;
  currency: string;
  scope: BudgetScope;
}

export interface BudgetServiceDeps {
  settings: Pick<SettingsService, "get" | "update">;
  cost?: () => BudgetCostSource | undefined;
  /** Clock of the service; `Date.now` when absent. */
  now?: () => number;
  /** Change log that keeps who changed a limit, and before and after. */
  changes?: () => Pick<ChangeLogService, "record"> | undefined;
  /** Bus where `budget/changed` is dispatched after a stored update. */
  bus?: () => Pick<EventBus, "dispatch"> | undefined;
  /** Projects, for the names and archive state of `GET /ai/budgets`. */
  projects?: () => Pick<ProjectService, "list"> | undefined;
  /** Agent profiles, for the label of an agent limit. */
  profiles?: () => Pick<AgentProfileService, "runtimeOf"> | undefined;
  /** Provider catalogue, for the label of a provider limit. */
  providers?: () => Pick<LlmSelector, "providerDescriptor"> | undefined;
}

interface SpendSummary {
  spent: number;
  currency: string;
  uncounted: { currency: string; amount: number }[];
  calls: number;
  callsWithoutPrice: number;
  byProvider: Map<string, number>;
}

function round(value: number): number {
  return Math.round(value * 1e6) / 1e6;
}

function totalsOf(rows: readonly CostRow[]): CostTotals {
  return rows.reduce<CostTotals>(
    (acc, row) => {
      acc.totalCost += Number.isFinite(row.totalCost) ? row.totalCost : 0;
      acc.inputTokens += row.inputTokens ?? 0;
      acc.outputTokens += row.outputTokens ?? 0;
      acc.calls += 1;
      return acc;
    },
    {
      totalCost: 0,
      currency: "USD",
      inputTokens: 0,
      outputTokens: 0,
      calls: 0,
    }
  );
}

function hasProviderCap(layer: BudgetLayer, provider: string | undefined): boolean {
  return Boolean(
    provider &&
      Object.prototype.hasOwnProperty.call(layer.providerCaps, provider)
  );
}

function hasAgentCap(layer: BudgetLayer, agentId: string | undefined): boolean {
  return Boolean(
    agentId &&
      layer.agentCaps &&
      Object.prototype.hasOwnProperty.call(layer.agentCaps, agentId)
  );
}

/** The limit fields of a layer, for the before and after of a change row. */
function budgetSnapshot(layer: BudgetLayer): Record<string, unknown> {
  const snapshot: Record<string, unknown> = {
    limit: layer.limit,
    currency: layer.currency,
    warningThreshold: layer.warningThreshold,
    hardStopThreshold: layer.hardStopThreshold,
    providerCaps: { ...(layer.providerCaps ?? {}) },
    agentCaps: { ...(layer.agentCaps ?? {}) },
  };
  if (layer.daily !== undefined) snapshot.daily = layer.daily;
  if (layer.perRun !== undefined) snapshot.perRun = layer.perRun;
  if (layer.perTask !== undefined) snapshot.perTask = layer.perTask;
  if (layer.onCap !== undefined) snapshot.onCap = layer.onCap;
  if (layer.askAbove !== undefined) snapshot.askAbove = layer.askAbove;
  if (layer.cheaperAtAlert !== undefined) {
    snapshot.cheaperAtAlert = layer.cheaperAtAlert;
  }
  return snapshot;
}

/** JSON with the keys of every object in sorted order, for comparing maps by key. */
function canonicalJson(value: unknown): string {
  return JSON.stringify(value, (_key, item: unknown) => {
    if (!item || typeof item !== "object" || Array.isArray(item)) return item;
    const record = item as Record<string, unknown>;
    return Object.fromEntries(
      Object.keys(record)
        .sort()
        .map((key) => [key, record[key]])
    );
  });
}

/** Only the fields whose value changed between two layer snapshots, maps compared per key. */
function changedBudgetFields(
  before: Record<string, unknown>,
  after: Record<string, unknown>
): {
  before?: Record<string, unknown>;
  after?: Record<string, unknown>;
} {
  const oldValues: Record<string, unknown> = {};
  const newValues: Record<string, unknown> = {};
  for (const key of new Set([...Object.keys(before), ...Object.keys(after)])) {
    if (canonicalJson(before[key]) === canonicalJson(after[key])) continue;
    if (before[key] !== undefined) oldValues[key] = before[key];
    if (after[key] !== undefined) newValues[key] = after[key];
  }
  return {
    ...(Object.keys(oldValues).length ? { before: oldValues } : {}),
    ...(Object.keys(newValues).length ? { after: newValues } : {}),
  };
}

/** Whether a layer carries a limit of any kind. */
function hasAnyLimit(layer: BudgetLayer): boolean {
  return (
    layer.limit > 0 ||
    (layer.daily !== undefined && layer.daily > 0) ||
    Object.keys(layer.providerCaps ?? {}).length > 0 ||
    Object.keys(layer.agentCaps ?? {}).length > 0 ||
    layer.perRun !== undefined ||
    layer.perTask !== undefined
  );
}

const ALERT_STATE_ORDER: Record<"warning" | "hard-stop", number> = {
  "hard-stop": 0,
  warning: 1,
};

/** How much of the limit is spent, for the order of the alerts. */
function alertRatio(alert: BudgetAlertView): number {
  if (alert.cap > 0) return alert.spent / alert.cap;
  return alert.spent > 0 ? Number.POSITIVE_INFINITY : 0;
}

function sortAlerts<T extends BudgetAlertView>(alerts: readonly T[]): T[] {
  return [...alerts].sort((left, right) => {
    const state =
      ALERT_STATE_ORDER[left.state] - ALERT_STATE_ORDER[right.state];
    if (state !== 0) return state;
    const ratio = alertRatio(right) - alertRatio(left);
    if (ratio !== 0 && !Number.isNaN(ratio)) return ratio;
    const scope = left.scope.localeCompare(right.scope);
    if (scope !== 0) return scope;
    const project = (left.projectId ?? "").localeCompare(right.projectId ?? "");
    if (project !== 0) return project;
    return left.limit.localeCompare(right.limit);
  });
}

export class BudgetService {
  private readonly now: () => number;
  /** One read-merge-write of the budget state at a time (update and markAlerted). */
  private writes: Promise<void> = Promise.resolve();

  constructor(private readonly deps: BudgetServiceDeps) {
    this.now = deps.now ?? (() => Date.now());
  }

  /**
   * @description Run one read-merge-write of the budget at a time
   * @summary Queues the task behind the previous one, whether that one worked
   * or failed, so a failed call never blocks the next. Orders the calls of this
   * process only.
   * @template T
   * @param {function(): Promise<T>} task - the read-merge-write to run.
   * @return {Promise<T>} the result of the task.
   * @private
   */
  private exclusive<T>(task: () => Promise<T>): Promise<T> {
    const result = this.writes.then(task);
    this.writes = result.then(
      () => undefined,
      () => undefined
    );
    return result;
  }

  async get(
    options: BudgetScopeInput = {},
    context?: unknown
  ): Promise<HarnessBudgetView> {
    const target = resolveBudgetScope(options);
    const layer = await this.layer(target, context);
    const source = this.cost();
    const rows = await this.rowsOf(
      source,
      context === undefined ? [] : [context]
    );
    return this.view(target, layer, source, rows);
  }

  /**
   * @description Store a budget layer, record who changed what and announce the change
   * @summary Validates and stores the layer one update at a time, dropping
   * `alerted` keys whose limit changed; then records a `budget` change row with
   * only the fields that changed, dispatched `budget/changed` on the bus. An
   * update that changes no field writes no change row and announces nothing. A
   * failure of the change log is logged and the update still answers its view.
   * @param {unknown} input - the validated update body.
   * @param {string} [by] - who asks: `person` or `device:<label>`.
   * @param {unknown} [context] - decaf request context.
   * @return {Promise<HarnessBudgetView>} the recomputed view.
   * @throws {HarnessError} `ValidationError` (400) on an invalid body or scope,
   * `BudgetPersistenceError` (500) when the settings row cannot be stored.
   * @category Budget
   */
  async update(
    input: unknown,
    by?: string,
    context?: unknown
  ): Promise<HarnessBudgetView> {
    if (!input || typeof input !== "object" || Array.isArray(input)) {
      throw budgetValidationError(
        "A budget update requires an object body"
      );
    }
    const body = input as BudgetUpdateInput;
    const target = resolveBudgetScope(body);
    const changed = await this.exclusive(async () => {
      const document = await this.deps.settings.get(context as any);
      const state = parseBudgetState(document?.values?.budget);
      const existing =
        target.scope === "company"
          ? state.company ?? defaultBudgetLayer()
          : state.projects[target.projectId as string] ?? defaultBudgetLayer();
      const layer = normalizeBudgetLayer(body, existing);
      if (target.scope === "company") {
        state.company = layer;
      } else {
        state.projects[target.projectId as string] = layer;
      }
      try {
        await this.deps.settings.update({ budget: state }, context as any);
      } catch (error: unknown) {
        throw new HarnessError(
          error instanceof Error ? error.message : String(error),
          "BudgetPersistenceError",
          500
        );
      }
      const diff = changedBudgetFields(
        budgetSnapshot(existing),
        budgetSnapshot(layer)
      );
      if (diff.before === undefined && diff.after === undefined) return false;
      try {
        const changes = this.deps.changes?.();
        if (changes) {
          await changes.record(
            {
              by: by ?? "person",
              subject: "budget",
              subjectId:
                target.scope === "company"
                  ? "company"
                  : (target.projectId as string),
              action: "update",
              ...diff,
            },
            context as any
          );
        }
      } catch (error: unknown) {
        log.error("Could not record the budget change", {
          scope: target.scope,
          projectId: target.projectId,
          error: error instanceof Error ? error.message : String(error),
        });
      }
      return true;
    });
    if (changed) {
      try {
        await this.deps.bus?.()?.dispatch(
          BUDGET_CHANGED_CHANNEL,
          {
            scope: target.scope,
            ...(target.projectId ? { projectId: target.projectId } : {}),
          },
          context as any
        );
      } catch (error: unknown) {
        log.warn("Could not announce the budget change", {
          scope: target.scope,
          projectId: target.projectId,
          error: error instanceof Error ? error.message : String(error),
        });
      }
    }
    return this.get(
      { scope: target.scope, projectId: target.projectId ?? undefined },
      context
    );
  }

  /**
   * @description Store the alert told for one limit of a layer
   * @summary Writes only `alerted[key]` of the layer, in the same queue as
   * {@link update}. A missing project layer is left alone.
   * @param {BudgetScope} scope - `company` or `project`.
   * @param {string | null} projectId - the project id when the scope is a project.
   * @param {string} key - the limit key (`limit`, `daily`, `provider:<id>`, `agent:<id>`).
   * @param {string} value - `<YYYY-MM or YYYY-MM-DD>:<warning or hard-stop>`.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @return {Promise<void>} resolves once the layer is stored.
   * @category Budget
   */
  async markAlerted(
    scope: BudgetScope,
    projectId: string | null,
    key: string,
    value: string,
    ...args: MaybeContextualArg<any>[]
  ): Promise<void> {
    await this.exclusive(async () => {
      const document = await this.deps.settings.get(...args);
      const state = parseBudgetState(document?.values?.budget);
      const layer =
        scope === "company"
          ? state.company ?? defaultBudgetLayer()
          : projectId
            ? state.projects[projectId]
            : undefined;
      if (!layer) return;
      layer.alerted = { ...(layer.alerted ?? {}), [key]: value };
      if (scope === "company") state.company = layer;
      else state.projects[projectId as string] = layer;
      await this.deps.settings.update({ budget: state }, ...args);
      log.debug("Stored a budget alert", { scope, projectId, key, value });
    });
  }

  /**
   * @description Every limit at its alert or at its end, with the value already told
   * @summary Reads the stored layers, the calls and the clock once. The
   * installation is always looked at; `projectIds` limits the projects (`[]`
   * looks at none, absent at every stored project). Each item carries the key,
   * the period (`YYYY-MM` for a month limit, `YYYY-MM-DD` for the day), the
   * amounts and whether the limit asks.
   * @param {readonly string[]} [projectIds] - the projects to look at; absent for every stored one.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @return {Promise<BudgetAlertRecord[]>} the alerts found.
   * @category Budget
   */
  async alertRecords(
    projectIds?: readonly string[],
    ...args: MaybeContextualArg<any>[]
  ): Promise<BudgetAlertRecord[]> {
    const document = await this.deps.settings.get(...args);
    const state = parseBudgetState(document?.values?.budget);
    const company = state.company ?? defaultBudgetLayer();
    const source = this.cost();
    const rows = await this.rowsOf(source, args);
    const now = this.now();
    const day = localDay(now);
    const ids =
      projectIds === undefined
        ? Object.keys(state.projects)
        : projectIds.filter((id) => Boolean(state.projects[id]));
    const names = await this.projectNames(args);
    const alerts: BudgetAlertRecord[] = [];
    const collect = async (
      scope: BudgetScope,
      projectId: string | null,
      layer: BudgetLayer
    ): Promise<void> => {
      const target: ResolvedBudgetScope = { scope, projectId };
      const view = this.view(target, layer, source, rows);
      const onCap =
        scope === "company" ? company.onCap : layer.onCap ?? company.onCap;
      const ask = onCap === "ask";
      const name =
        scope === "project" && projectId
          ? names.get(projectId) ?? projectId
          : "";
      const alertedFor = (key: string): string | undefined =>
        layer.alerted?.[key];
      const add = (
        limit: string,
        label: string,
        spent: number,
        cap: number,
        currency: string,
        alertState: "warning" | "hard-stop",
        period: string
      ): void => {
        alerts.push({
          scope,
          ...(projectId ? { projectId } : {}),
          name,
          limit,
          label,
          spent: round(spent),
          cap,
          currency,
          state: alertState,
          period,
          ask,
          ...(alertedFor(limit) !== undefined
            ? { alerted: alertedFor(limit) as string }
            : {}),
        });
      };
      if (
        view.limit > 0 &&
        (view.state === "warning" || view.state === "hard-stop")
      ) {
        add("limit", "", view.spent, view.limit, view.currency, view.state, view.month);
      }
      if (
        view.daily !== null &&
        view.daily > 0 &&
        (view.dailyState === "warning" || view.dailyState === "hard-stop")
      ) {
        add("daily", "", view.spentToday, view.daily, view.currency, view.dailyState, day);
      }
      for (const entry of view.providerUsage) {
        if (entry.cap === null) continue;
        if (entry.state !== "warning" && entry.state !== "hard-stop") continue;
        add(
          `provider:${entry.provider}`,
          this.providerLabel(entry.provider),
          entry.spent,
          entry.cap,
          entry.currency,
          entry.state,
          view.month
        );
      }
      for (const entry of view.agentUsage) {
        if (entry.cap === null) continue;
        if (entry.state !== "warning" && entry.state !== "hard-stop") continue;
        add(
          `agent:${entry.agentId}`,
          await this.agentLabel(entry.agentId, args),
          entry.spent,
          entry.cap,
          view.currency,
          entry.state,
          view.month
        );
      }
    };
    await collect("company", null, company);
    for (const id of ids) {
      await collect("project", id, state.projects[id]);
    }
    return alerts;
  }

  /**
   * @description All budget layers with their state and the alerts
   * @summary Answer of `GET /ai/budgets`: the installation layer, every project
   * layer with a limit of any kind (name and archive state included), and the
   * alerts with `hard-stop` before `warning`, then by how much of the limit is
   * spent.
   * @param {unknown} [context] - decaf request context.
   * @return {Promise<BudgetsView>} the layers and alerts.
   * @category Budget
   */
  async list(context?: unknown): Promise<BudgetsView> {
    const args: MaybeContextualArg<any>[] =
      context === undefined ? [] : [context as MaybeContextualArg<any>];
    const document = await this.deps.settings.get(...args);
    const state = parseBudgetState(document?.values?.budget);
    const companyLayer = state.company ?? defaultBudgetLayer();
    const source = this.cost();
    const rows = await this.rowsOf(source, args);
    const companyView = this.view(
      { scope: "company", projectId: null },
      companyLayer,
      source,
      rows
    );
    const projects = await this.projectViews(args);
    const projectIds = Object.keys(state.projects).filter((id) =>
      hasAnyLimit(state.projects[id])
    );
    const views: BudgetProjectView[] = projectIds
      .map((projectId) => {
        const info = projects.get(projectId);
        return {
          projectId,
          name: info?.name ?? projectId,
          archived: Boolean(info?.archived),
          view: this.view(
            { scope: "project", projectId },
            state.projects[projectId],
            source,
            rows
          ),
        };
      })
      .sort(
        (left, right) =>
          left.name.localeCompare(right.name) ||
          left.projectId.localeCompare(right.projectId)
      );
    const records = await this.alertRecords(projectIds, ...args);
    const alerts: BudgetAlertView[] = sortAlerts(records).map((record) => ({
      scope: record.scope,
      ...(record.projectId ? { projectId: record.projectId } : {}),
      name: record.name,
      limit: record.limit,
      label: record.label,
      spent: record.spent,
      cap: record.cap,
      currency: record.currency,
      state: record.state,
    }));
    return { company: companyView, projects: views, alerts };
  }

  /** Project name and archive state by id, for the views and alerts. */
  private async projectViews(
    args: readonly unknown[]
  ): Promise<Map<string, { name: string; archived: boolean }>> {
    const projects = this.deps.projects?.();
    const result = new Map<string, { name: string; archived: boolean }>();
    if (!projects) return result;
    try {
      const rows: ProjectView[] = await projects.list(
        ...(args as MaybeContextualArg<any>[])
      );
      for (const project of rows) {
        result.set(project.id, {
          name: project.name,
          archived:
            project.archivedAt !== undefined && project.archivedAt !== null,
        });
      }
    } catch (error: unknown) {
      log.warn("Could not read the projects for the budget view", {
        error: error instanceof Error ? error.message : String(error),
      });
    }
    return result;
  }

  private async projectNames(args: readonly unknown[]): Promise<Map<string, string>> {
    const views = await this.projectViews(args);
    return new Map([...views.entries()].map(([id, info]) => [id, info.name]));
  }

  private providerLabel(provider: string): string {
    try {
      const descriptor = this.deps.providers?.()?.providerDescriptor(provider);
      return descriptor?.label ?? "";
    } catch {
      return "";
    }
  }

  private async agentLabel(
    agentId: string,
    args: readonly unknown[]
  ): Promise<string> {
    try {
      const profiles = this.deps.profiles?.();
      if (!profiles) return "";
      const runtime = await profiles.runtimeOf(
        agentId,
        undefined,
        undefined,
        ...(args as MaybeContextualArg<any>[])
      );
      return runtime?.name ?? "";
    } catch {
      return "";
    }
  }

  /**
   * @description Find the first cap reached in a scope, before the next model call
   * @summary Reads no row when no cap is in force. Order: the task (money, then
   * tokens; a task with neither takes `perTask` over its subtree), then each
   * task above it; the run; the agent; the provider, in the company and then in
   * the project; the project; the company. A task counts the rows of its whole
   * subtree, money in USD and tokens as input plus output, and stops when what
   * was spent is equal to the limit or above it. The run cap counts the calls
   * of the run whatever their day; the agent cap is of the present local month
   * per agent profile id, the project one for the calls of the project and the
   * installation one for all. The provider and the layer limits (installation
   * and project) are of the present local month, in the currency of the layer:
   * the month limit stops when the spend reaches it, and then the `daily` of
   * that layer stops when the spend of the local day reaches
   * `hardStopThreshold` of it. `perRun`, `perTask` and `onCap` are the one of
   * the project when it has it, else the one of the installation. A stop
   * carries `ask` from `onCap`, always false for a cap written on the task
   * itself. A row with no project takes the project of its task. A layer with
   * no limit, no daily and no cap for the provider is not in force.
   * @param {BudgetCheckScope} scope - the project, provider, agent, run, task and tasks known.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @return {Promise<BudgetStop | undefined>} the cap reached, or `undefined`.
   * @category Budget
   */
  async check(
    scope: BudgetCheckScope,
    ...args: MaybeContextualArg<any>
  ): Promise<BudgetStop | undefined> {
    const tasks = scope.tasks ?? [];
    const byId = new Map(tasks.map((task) => [task.id, task]));
    const chain: TaskView[] = [];
    const seen = new Set<string>();
    let cursor = scope.task;
    while (cursor && !seen.has(cursor.id)) {
      seen.add(cursor.id);
      chain.push(cursor);
      cursor = cursor.parentId ? byId.get(cursor.parentId) : undefined;
    }
    const projectId = scope.projectId ?? scope.task?.projectId;
    const document = await this.deps.settings.get(...args);
    const state = parseBudgetState(document?.values?.budget);
    const company = state.company ?? defaultBudgetLayer();
    const project = projectId
      ? state.projects[projectId] ?? defaultBudgetLayer()
      : undefined;
    const taskCaps = chain.some(
      (task) =>
        (task.budgetUsd !== undefined && task.budgetUsd !== null) ||
        (task.budgetTokens !== undefined && task.budgetTokens !== null)
    );
    const onCap = project?.onCap ?? company.onCap ?? "stop";
    const ask = onCap === "ask";
    const perTask = project?.perTask ?? company.perTask;
    const perRun = project?.perRun ?? company.perRun;
    const perRunLayer = project?.perRun !== undefined ? project : company;
    const perTaskCap = perTask !== undefined && perTask > 0;
    const perRunCap =
      scope.runId !== undefined && perRun !== undefined && perRun > 0;
    const agentCaps =
      hasAgentCap(company, scope.agentId) ||
      (project ? hasAgentCap(project, scope.agentId) : false);
    const layerCaps = (layer: BudgetLayer): boolean =>
      layer.limit > 0 ||
      (layer.daily !== undefined && layer.daily > 0) ||
      hasProviderCap(layer, scope.provider);
    if (
      !taskCaps &&
      !perTaskCap &&
      !perRunCap &&
      !agentCaps &&
      !layerCaps(company) &&
      !(project && layerCaps(project))
    ) {
      return undefined;
    }
    const cost = this.cost();
    const all = await this.rowsOf(cost, args);
    if (all === undefined) {
      return this.legacyCheck(
        scope,
        tasks,
        byId,
        chain,
        company,
        project,
        projectId,
        cost,
        { perTask, perRun, perRunLayer, ask }
      );
    }
    const rows = all;
    // A row with no projectId takes the one of its task.
    const normalized: CostRow[] = rows.map((row) => {
      if (row.projectId) return row;
      const owner = taskOfRow(row, tasks);
      const projectOf = owner ? byId.get(owner)?.projectId : undefined;
      return projectOf ? ({ ...row, projectId: projectOf } as CostRow) : row;
    });
    const taskReached = this.taskStop(
      chain,
      normalized,
      tasks,
      perTaskCap ? perTask : undefined,
      ask
    );
    if (taskReached) return taskReached;
    const now = this.now();
    const sumFor = (
      filter: SpendFilter,
      period: SpendPeriod,
      currency: string
    ): SpendSummary =>
      this.sumOf(normalized, filter, period, currency, now);
    const scopeFilter = (target: ResolvedBudgetScope): SpendFilter =>
      target.projectId ? { projectId: target.projectId } : {};
    if (perRunCap && scope.runId) {
      const layer = perRunLayer as BudgetLayer;
      const sum = sumFor({ runId: scope.runId }, "month", layer.currency);
      if (sum.spent >= (perRun as number)) {
        return {
          cap: "run",
          name: scope.runId,
          spent: round(sum.spent),
          limit: perRun as number,
          unit: "money",
          currency: layer.currency,
          priceUnknown: sum.callsWithoutPrice > 0,
          ask,
        };
      }
    }
    const agentStop = (
      target: ResolvedBudgetScope,
      layer: BudgetLayer
    ): BudgetStop | undefined => {
      if (!hasAgentCap(layer, scope.agentId)) return undefined;
      const cap = (layer.agentCaps as Record<string, number>)[
        scope.agentId as string
      ];
      if (!(cap > 0)) return undefined;
      const sum = sumFor(
        { ...scopeFilter(target), agentId: scope.agentId },
        "month",
        layer.currency
      );
      const state = ratioState(
        sum.spent / cap,
        layer.warningThreshold,
        layer.hardStopThreshold
      );
      if (state !== "hard-stop") return undefined;
      return {
        cap: "agent",
        name: scope.agentId,
        spent: round(sum.spent),
        limit: cap,
        unit: "money",
        currency: layer.currency,
        priceUnknown: sum.callsWithoutPrice > 0,
        period: "month",
        ask,
      };
    };
    if (project && projectId) {
      const projectAgent = agentStop(
        { scope: "project", projectId },
        project
      );
      if (projectAgent) return projectAgent;
    }
    const companyAgent = agentStop({ scope: "company", projectId: null }, company);
    if (companyAgent) return companyAgent;
    const providerStop = (
      target: ResolvedBudgetScope,
      layer: BudgetLayer
    ): BudgetStop | undefined => {
      if (!hasProviderCap(layer, scope.provider)) return undefined;
      const cap = layer.providerCaps[scope.provider as string];
      const sum = sumFor(
        { ...scopeFilter(target), provider: scope.provider },
        "month",
        layer.currency
      );
      let state: BudgetState;
      if (cap <= 0) {
        state = sum.spent > 0 ? "hard-stop" : "ok";
      } else {
        state = ratioState(
          sum.spent / cap,
          layer.warningThreshold,
          layer.hardStopThreshold
        );
      }
      if (state !== "hard-stop") return undefined;
      return {
        cap: "provider",
        name: scope.provider,
        spent: round(sum.spent),
        limit: cap,
        unit: "money",
        currency: layer.currency,
        priceUnknown: sum.callsWithoutPrice > 0,
        period: "month",
        ask,
      };
    };
    const layerStop = (
      cap: "company" | "project",
      target: ResolvedBudgetScope,
      layer: BudgetLayer
    ): BudgetStop | undefined => {
      const filter = scopeFilter(target);
      const name = cap === "project" ? target.projectId ?? undefined : undefined;
      if (layer.limit > 0) {
        const sum = sumFor(filter, "month", layer.currency);
        if (sum.spent >= layer.limit) {
          return {
            cap,
            ...(name ? { name } : {}),
            spent: round(sum.spent),
            limit: layer.limit,
            unit: "money",
            currency: layer.currency,
            priceUnknown: sum.callsWithoutPrice > 0,
            period: "month",
            ask,
          };
        }
      }
      if (layer.daily !== undefined && layer.daily > 0) {
        const sum = sumFor(filter, "day", layer.currency);
        if (sum.spent / layer.daily >= layer.hardStopThreshold) {
          return {
            cap,
            ...(name ? { name } : {}),
            spent: round(sum.spent),
            limit: layer.daily,
            unit: "money",
            currency: layer.currency,
            priceUnknown: sum.callsWithoutPrice > 0,
            period: "day",
            ask,
          };
        }
      }
      return undefined;
    };
    const companyProvider = providerStop(
      { scope: "company", projectId: null },
      company
    );
    if (companyProvider) return companyProvider;
    if (project && projectId) {
      const projectProvider = providerStop(
        { scope: "project", projectId },
        project
      );
      if (projectProvider) return projectProvider;
      const projectStop = layerStop(
        "project",
        { scope: "project", projectId },
        project
      );
      if (projectStop) return projectStop;
    }
    const companyStop = layerStop(
      "company",
      { scope: "company", projectId: null },
      company
    );
    if (companyStop) return companyStop;
    return undefined;
  }

  /**
   * @description The amount above which the next call asks in a scope
   * @summary The project layer when it sets `askAbove`, else the installation
   * layer (as `onCap` and `perTask` do); `undefined` when neither sets one. The
   * currency is that of the layer that holds it.
   * @param {BudgetCheckScope} scope - the project and task of the call.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @return {Promise<BudgetAskAbove | undefined>} the amount and currency, or `undefined`.
   * @category Budget
   */
  async askAbove(
    scope: BudgetCheckScope,
    ...args: MaybeContextualArg<any>
  ): Promise<BudgetAskAbove | undefined> {
    const projectId = scope.projectId ?? scope.task?.projectId;
    const document = await this.deps.settings.get(...args);
    const state = parseBudgetState(document?.values?.budget);
    const company = state.company ?? defaultBudgetLayer();
    const project = projectId ? state.projects[projectId] : undefined;
    if (project?.askAbove !== undefined) {
      return {
        amount: project.askAbove,
        currency: project.currency,
        scope: "project",
      };
    }
    if (company.askAbove !== undefined) {
      return {
        amount: company.askAbove,
        currency: company.currency,
        scope: "company",
      };
    }
    return undefined;
  }

  /**
   * @description Whether the cheaper-model rule is near an alert in a scope
   * @summary True when the project layer or, without it, the installation
   * layer turns `cheaperAtAlert` on and the limit of the installation, the
   * project, the provider or the agent of the scope is in `warning`. A limit
   * is in `warning` when the spend of the present local month reached its
   * warning threshold and not its end. Reads no row when `cheaperAtAlert` is
   * off.
   * @param {BudgetCheckScope} scope - the project, provider and agent of the call.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @return {Promise<boolean>} true when a cheaper reserve may be used now.
   * @category Budget
   */
  async near(
    scope: BudgetCheckScope,
    ...args: MaybeContextualArg<any>
  ): Promise<boolean> {
    const document = await this.deps.settings.get(...args);
    const state = parseBudgetState(document?.values?.budget);
    const company = state.company ?? defaultBudgetLayer();
    const projectId = scope.projectId ?? scope.task?.projectId;
    const project = projectId
      ? state.projects[projectId] ?? defaultBudgetLayer()
      : undefined;
    const cheaper =
      (project?.cheaperAtAlert ?? company.cheaperAtAlert) === true;
    if (!cheaper) return false;
    const cost = this.cost();
    const all = await this.rowsOf(cost, args);
    const rows =
      all ??
      (cost && typeof cost.rows === "function" ? cost.rows() : []);
    const tasks = scope.tasks ?? [];
    const byId = new Map(tasks.map((task) => [task.id, task]));
    const normalized: CostRow[] = rows.map((row) => {
      if (row.projectId) return row;
      const owner = taskOfRow(row, tasks);
      const projectOf = owner ? byId.get(owner)?.projectId : undefined;
      return projectOf ? ({ ...row, projectId: projectOf } as CostRow) : row;
    });
    const now = this.now();
    const monthOf = (filter: SpendFilter, layer: BudgetLayer): SpendSummary =>
      this.sumOf(normalized, filter, "month", layer.currency, now);
    const limitWarning = (layer: BudgetLayer, filter: SpendFilter): boolean => {
      if (!(layer.limit > 0)) return false;
      const spent = monthOf(filter, layer).spent;
      return spent < layer.limit && spent / layer.limit >= layer.warningThreshold;
    };
    const capWarning = (
      cap: number,
      layer: BudgetLayer,
      filter: SpendFilter
    ): boolean =>
      cap > 0 &&
      ratioState(
        monthOf(filter, layer).spent / cap,
        layer.warningThreshold,
        layer.hardStopThreshold
      ) === "warning";
    if (limitWarning(company, {})) return true;
    if (project && projectId && limitWarning(project, { projectId })) {
      return true;
    }
    if (scope.provider) {
      if (
        hasProviderCap(company, scope.provider) &&
        capWarning(company.providerCaps[scope.provider], company, {
          provider: scope.provider,
        })
      ) {
        return true;
      }
      if (
        project &&
        projectId &&
        hasProviderCap(project, scope.provider) &&
        capWarning(project.providerCaps[scope.provider], project, {
          projectId,
          provider: scope.provider,
        })
      ) {
        return true;
      }
    }
    if (scope.agentId) {
      if (
        project &&
        projectId &&
        hasAgentCap(project, scope.agentId) &&
        capWarning(
          (project.agentCaps as Record<string, number>)[scope.agentId],
          project,
          { projectId, agentId: scope.agentId }
        )
      ) {
        return true;
      }
      if (
        hasAgentCap(company, scope.agentId) &&
        capWarning(
          (company.agentCaps as Record<string, number>)[scope.agentId],
          company,
          { agentId: scope.agentId }
        )
      ) {
        return true;
      }
    }
    return false;
  }

  /**
   * @description Find a task cap reached in the chain, counting the whole life of each task
   * @summary A task money cap counts USD rows of the task and every task below it;
   * a token cap counts input plus output tokens. The nearest task in `chain`
   * wins, money before tokens. A task with neither `budgetUsd` nor
   * `budgetTokens` takes `perTask`, counted the same way over its subtree.
   * A cap written on the task itself never asks (`ask` false); the `perTask`
   * cap takes the scope's `ask`.
   * @param {readonly TaskView[]} chain - the task and its ancestors.
   * @param {readonly CostRow[]} rows - the normalized rows.
   * @param {readonly TaskView[]} tasks - every task known.
   * @param {number} [perTask] - limit for a task with no cap of its own, in USD.
   * @param {boolean} [ask=false] - whether reaching a limit asks instead of stopping.
   * @return {BudgetStop | undefined} the task cap reached, or `undefined`.
   * @private
   */
  private taskStop(
    chain: readonly TaskView[],
    rows: readonly CostRow[],
    tasks: readonly TaskView[],
    perTask?: number,
    ask = false
  ): BudgetStop | undefined {
    const usdOf = (tree: readonly CostRow[]): number =>
      tree
        .filter((row) => (row.currency || "USD") === "USD")
        .reduce(
          (total, row) =>
            total + (Number.isFinite(row.totalCost) ? row.totalCost : 0),
          0
        );
    for (const task of chain) {
      const tree = rowsOfTree(task.id, rows, tasks);
      const priceUnknown = tree.some((row) => row.priceKnown === false);
      const hasOwn =
        (task.budgetUsd !== undefined && task.budgetUsd !== null) ||
        (task.budgetTokens !== undefined && task.budgetTokens !== null);
      if (task.budgetUsd !== undefined && task.budgetUsd !== null) {
        const spent = usdOf(tree);
        if (spent >= task.budgetUsd) {
          return {
            cap: "task",
            name: task.title,
            spent: round(spent),
            limit: task.budgetUsd,
            unit: "money",
            currency: "USD",
            priceUnknown,
            ask: false,
          };
        }
      }
      if (task.budgetTokens !== undefined && task.budgetTokens !== null) {
        const spent = tree.reduce(
          (total, row) =>
            total +
            (row.inputTokens ?? 0) +
            (row.outputTokens ?? 0),
          0
        );
        if (spent >= task.budgetTokens) {
          return {
            cap: "task",
            name: task.title,
            spent,
            limit: task.budgetTokens,
            unit: "tokens",
            priceUnknown,
            ask: false,
          };
        }
      }
      if (!hasOwn && perTask !== undefined && perTask > 0) {
        const spent = usdOf(tree);
        if (spent >= perTask) {
          return {
            cap: "task",
            name: task.title,
            spent: round(spent),
            limit: perTask,
            unit: "money",
            currency: "USD",
            priceUnknown,
            ask,
          };
        }
      }
    }
    return undefined;
  }

  /**
   * @description Check caps for a cost source without `all`, as before
   * @summary The rows are the ones in memory; the limits count all of them,
   * without a period or a currency filter, except the run, agent, per-run and
   * per-task caps, which use the present local month like the stored rows.
   * @param {BudgetCheckScope} scope - the project, provider, agent, run, task and tasks known.
   * @param {readonly TaskView[]} tasks - every task known.
   * @param {Map<string, TaskView>} byId - the tasks by id.
   * @param {readonly TaskView[]} chain - the task and its ancestors.
   * @param {BudgetLayer} company - layer of the installation.
   * @param {BudgetLayer | undefined} project - layer of the project, if any.
   * @param {string | undefined} projectId - the project of the call.
   * @param {BudgetCostSource | undefined} cost - the cost source in memory.
   * @param {{ perTask?: number; perRun?: number; perRunLayer: BudgetLayer; ask: boolean }} options - effective caps and ask flag.
   * @return {BudgetStop | undefined} the cap reached, or `undefined`.
   * @private
   */
  private legacyCheck(
    scope: BudgetCheckScope,
    tasks: readonly TaskView[],
    byId: Map<string, TaskView>,
    chain: readonly TaskView[],
    company: BudgetLayer,
    project: BudgetLayer | undefined,
    projectId: string | undefined,
    cost: BudgetCostSource | undefined,
    options: {
      perTask?: number;
      perRun?: number;
      perRunLayer: BudgetLayer;
      ask: boolean;
    }
  ): BudgetStop | undefined {
    const rows = cost ? cost.rows() : [];
    const normalized: CostRow[] = rows.map((row) => {
      if (row.projectId) return row;
      const owner = taskOfRow(row, tasks);
      const projectOf = owner ? byId.get(owner)?.projectId : undefined;
      return projectOf ? ({ ...row, projectId: projectOf } as CostRow) : row;
    });
    const taskReached = this.taskStop(
      chain,
      normalized,
      tasks,
      options.perTask,
      options.ask
    );
    if (taskReached) return taskReached;
    const now = this.now();
    const sum = (filter: SpendFilter, layer: BudgetLayer): SpendSummary =>
      this.sumOf(normalized, filter, "month", layer.currency, now);
    if (
      scope.runId &&
      options.perRun !== undefined &&
      options.perRun > 0
    ) {
      const layer = options.perRunLayer;
      const total = sum({ runId: scope.runId }, layer).spent;
      if (total >= options.perRun) {
        return {
          cap: "run",
          name: scope.runId,
          spent: round(total),
          limit: options.perRun,
          unit: "money",
          currency: layer.currency,
          priceUnknown: normalized.some(
            (row) => row.runId === scope.runId && row.priceKnown === false
          ),
          ask: options.ask,
        };
      }
    }
    const agentStop = (
      target: ResolvedBudgetScope,
      layer: BudgetLayer
    ): BudgetStop | undefined => {
      if (!hasAgentCap(layer, scope.agentId)) return undefined;
      const cap = (layer.agentCaps as Record<string, number>)[
        scope.agentId as string
      ];
      if (!(cap > 0)) return undefined;
      const filter: SpendFilter = {
        ...(target.projectId ? { projectId: target.projectId } : {}),
        agentId: scope.agentId,
      };
      const spent = sum(filter, layer).spent;
      if (
        ratioState(spent / cap, layer.warningThreshold, layer.hardStopThreshold) !==
        "hard-stop"
      ) {
        return undefined;
      }
      return {
        cap: "agent",
        name: scope.agentId,
        spent: round(spent),
        limit: cap,
        unit: "money",
        currency: layer.currency,
        priceUnknown: normalized.some(
          (row) =>
            row.agentId === scope.agentId &&
            row.priceKnown === false &&
            (!target.projectId || row.projectId === target.projectId)
        ),
        period: "month",
        ask: options.ask,
      };
    };
    if (project && projectId) {
      const projectAgent = agentStop({ scope: "project", projectId }, project);
      if (projectAgent) return projectAgent;
    }
    const companyAgent = agentStop(
      { scope: "company", projectId: null },
      company
    );
    if (companyAgent) return companyAgent;
    const source: BudgetCostSource = {
      rows: () => normalized,
      totals: () => totalsOf(normalized),
    };
    const providerStop = (
      target: ResolvedBudgetScope,
      layer: BudgetLayer
    ): BudgetStop | undefined => {
      if (!hasProviderCap(layer, scope.provider)) return undefined;
      const answer = this.view(target, layer, source, undefined);
      const usage = answer.providerUsage.find(
        (entry) => entry.provider === scope.provider
      );
      if (!usage || usage.state !== "hard-stop") return undefined;
      return {
        cap: "provider",
        name: scope.provider,
        spent: usage.spent,
        limit: usage.cap ?? 0,
        unit: "money",
        currency: usage.currency,
        priceUnknown: normalized.some(
          (row) =>
            row.provider === scope.provider && row.priceKnown === false
        ),
        period: "month",
        ask: options.ask,
      };
    };
    const companyProvider = providerStop(
      { scope: "company", projectId: null },
      company
    );
    if (companyProvider) return companyProvider;
    if (project && projectId) {
      const projectProvider = providerStop(
        { scope: "project", projectId },
        project
      );
      if (projectProvider) return projectProvider;
      const answer = this.view({ scope: "project", projectId }, project, source, undefined);
      if (answer.state === "hard-stop") {
        return {
          cap: "project",
          name: projectId,
          spent: answer.spent,
          limit: answer.limit,
          unit: "money",
          currency: answer.currency,
          priceUnknown: normalized.some(
            (row) => row.projectId === projectId && row.priceKnown === false
          ),
          period: "month",
          ask: options.ask,
        };
      }
    }
    const companyAnswer = this.view(
      { scope: "company", projectId: null },
      company,
      source,
      undefined
    );
    if (companyAnswer.state === "hard-stop") {
      return {
        cap: "company",
        spent: companyAnswer.spent,
        limit: companyAnswer.limit,
        unit: "money",
        currency: companyAnswer.currency,
        priceUnknown: normalized.some((row) => row.priceKnown === false),
        period: "month",
        ask: options.ask,
      };
    }
    return undefined;
  }

  private async layer(
    target: ResolvedBudgetScope,
    context?: unknown
  ): Promise<BudgetLayer> {
    const document = await this.deps.settings.get(context as any);
    const state = parseBudgetState(document?.values?.budget);
    if (target.scope === "company") {
      return state.company ?? defaultBudgetLayer();
    }
    return state.projects[target.projectId as string] ?? defaultBudgetLayer();
  }

  private cost(): BudgetCostSource | undefined {
    if (this.deps.cost) {
      try {
        return this.deps.cost();
      } catch {
        return undefined;
      }
    }
    try {
      return Service.get<any>("harness-cost") as BudgetCostSource;
    } catch {
      return undefined;
    }
  }

  private async rowsOf(
    source: BudgetCostSource | undefined,
    args: readonly unknown[]
  ): Promise<readonly CostRow[] | undefined> {
    if (!source || typeof source.all !== "function") return undefined;
    try {
      return await source.all(...(args as MaybeContextualArg<any>[]));
    } catch (error: unknown) {
      throw new HarnessError(
        error instanceof Error ? error.message : String(error),
        "BudgetSpendError",
        500
      );
    }
  }

  /**
   * @description Sum the calls that pass a filter in a period, in one currency
   * @summary The only place that asks {@link spentIn} for a sum. The amount of
   * `currency` is `spent`; the nonzero amounts of the other currencies are
   * `uncounted` and never added to it.
   * @param {readonly CostRow[]} rows - the calls to look at.
   * @param {SpendFilter} filter - project, provider, agent or run to keep.
   * @param {SpendPeriod} period - the present local month or day.
   * @param {string} currency - the currency of the layer, in capitals.
   * @param {number} now - the instant whose local month or day is the period.
   * @return {SpendSummary} the amount in `currency`, the others, and the counts.
   * @private
   */
  private sumOf(
    rows: readonly CostRow[],
    filter: SpendFilter,
    period: SpendPeriod,
    currency: string,
    now: number
  ): SpendSummary {
    const wanted = currency.toUpperCase();
    const sum: SpendSum = spentIn(rows, filter, period, now);
    const uncounted = Object.entries(sum.amounts)
      .filter(([code, amount]) => code !== wanted && amount !== 0)
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([code, amount]) => ({ currency: code, amount: round(amount) }));
    return {
      spent: sum.amounts[wanted] ?? 0,
      currency: wanted,
      uncounted,
      calls: sum.calls,
      callsWithoutPrice: sum.callsWithoutPrice,
      byProvider: new Map<string, number>(),
    };
  }

  private spend(
    target: ResolvedBudgetScope,
    fallbackCurrency: string,
    source: BudgetCostSource | undefined = this.cost()
  ): SpendSummary {
    const byProvider = new Map<string, number>();
    const cost = source;
    if (!cost) {
      return {
        spent: 0,
        currency: fallbackCurrency,
        uncounted: [],
        calls: 0,
        callsWithoutPrice: 0,
        byProvider,
      };
    }
    try {
      const rows =
        target.scope === "company"
          ? cost.rows()
          : cost.rows().filter((row) => row.projectId === target.projectId);
      for (const row of rows) {
        const provider =
          typeof row.provider === "string" && row.provider
            ? row.provider
            : "unknown";
        const amount = Number.isFinite(row.totalCost) ? row.totalCost : 0;
        byProvider.set(provider, (byProvider.get(provider) ?? 0) + amount);
      }
      if (target.scope === "company") {
        const totals = cost.totals();
        return {
          spent: totals.totalCost,
          currency: totals.currency || fallbackCurrency,
          uncounted: [],
          calls: totals.calls,
          callsWithoutPrice: 0,
          byProvider,
        };
      }
      const spent = rows.reduce(
        (total, row) =>
          total + (Number.isFinite(row.totalCost) ? row.totalCost : 0),
        0
      );
      const currency =
        rows.find(
          (row) => typeof row.currency === "string" && row.currency.length
        )?.currency ?? fallbackCurrency;
      return {
        spent,
        currency,
        uncounted: [],
        calls: rows.length,
        callsWithoutPrice: 0,
        byProvider,
      };
    } catch (error: unknown) {
      throw new HarnessError(
        error instanceof Error ? error.message : String(error),
        "BudgetSpendError",
        500
      );
    }
  }

  private view(
    target: ResolvedBudgetScope,
    layer: BudgetLayer,
    source: BudgetCostSource | undefined,
    rows: readonly CostRow[] | undefined
  ): HarnessBudgetView {
    const now = this.now();
    const month = localDay(now).slice(0, 7);
    const filter: SpendFilter =
      target.scope === "project" && target.projectId
        ? { projectId: target.projectId }
        : {};
    const hasLimit = layer.limit > 0 || layer.daily !== undefined;
    let spend: SpendSummary;
    let spentToday: number;
    let providers: string[];
    const providerSpent = new Map<string, number>();
    if (rows !== undefined) {
      const monthSum = this.sumOf(
        rows,
        filter,
        "month",
        layer.currency,
        now
      );
      const todaySum = this.sumOf(rows, filter, "day", layer.currency, now);
      spentToday = round(todaySum.spent);
      if (hasLimit) {
        spend = monthSum;
      } else {
        const scoped = filter.projectId
          ? rows.filter((row) => row.projectId === filter.projectId)
          : rows;
        spend = {
          spent: scoped.reduce(
            (total, row) =>
              total + (Number.isFinite(row.totalCost) ? row.totalCost : 0),
            0
          ),
          currency:
            scoped.find(
              (row) => typeof row.currency === "string" && row.currency.length
            )?.currency ?? layer.currency,
          uncounted: monthSum.uncounted,
          calls: scoped.length,
          callsWithoutPrice: monthSum.callsWithoutPrice,
          byProvider: new Map<string, number>(),
        };
      }
      const names = new Set<string>(Object.keys(layer.providerCaps));
      for (const row of rows) {
        if (filter.projectId && row.projectId !== filter.projectId) continue;
        if (typeof row.provider === "string" && row.provider) {
          names.add(row.provider);
        }
      }
      const providerSums = [...names]
        .map((provider) => ({
          provider,
          sum: this.sumOf(
            rows,
            { ...filter, provider },
            "month",
            layer.currency,
            now
          ),
        }))
        .filter(
          (entry) =>
            hasProviderCap(layer, entry.provider) || entry.sum.calls > 0
        );
      providers = providerSums.map((entry) => entry.provider);
      for (const entry of providerSums) {
        providerSpent.set(entry.provider, round(entry.sum.spent));
      }
    } else {
      spend = this.spend(target, layer.currency, source);
      spentToday = 0;
      providers = [
        ...new Set([
          ...Object.keys(layer.providerCaps),
          ...spend.byProvider.keys(),
        ]),
      ];
      for (const provider of providers) {
        providerSpent.set(provider, spend.byProvider.get(provider) ?? 0);
      }
    }
    const limit = layer.limit;
    const usageRatio = limit > 0 ? spend.spent / limit : 0;
    const state: BudgetState =
      limit > 0
        ? spend.spent >= limit
          ? "hard-stop"
          : usageRatio >= layer.warningThreshold
            ? "warning"
            : "ok"
        : "unset";
    const daily = layer.daily ?? null;
    const dailyState: BudgetState =
      rows !== undefined && daily !== null && daily > 0
        ? ratioState(
            spentToday / daily,
            layer.warningThreshold,
            layer.hardStopThreshold
          )
        : "unset";
    const providerUsage: BudgetProviderUsage[] = providers
      .sort((left, right) => left.localeCompare(right))
      .map((provider) => {
        const cap = hasProviderCap(layer, provider)
          ? layer.providerCaps[provider]
          : null;
        const spent = providerSpent.get(provider) ?? 0;
        let providerRatio: number | null = null;
        let providerState: BudgetState;
        if (cap === null) {
          providerState = "unset";
        } else if (cap <= 0) {
          providerState = spent > 0 ? "hard-stop" : "ok";
        } else {
          providerRatio = spent / cap;
          providerState = ratioState(
            providerRatio,
            layer.warningThreshold,
            layer.hardStopThreshold
          );
        }
        return {
          provider,
          cap,
          spent,
          currency: rows !== undefined ? layer.currency : spend.currency,
          usageRatio: providerRatio,
          state: providerState,
        };
      });
    return {
      scope: target.scope,
      projectId: target.projectId,
      limit,
      daily,
      currency: layer.currency,
      warningThreshold: layer.warningThreshold,
      hardStopThreshold: layer.hardStopThreshold,
      providerCaps: { ...layer.providerCaps },
      agentCaps: { ...(layer.agentCaps ?? {}) },
      perRun: layer.perRun ?? null,
      perTask: layer.perTask ?? null,
      onCap: layer.onCap ?? "stop",
      askAbove: layer.askAbove ?? null,
      cheaperAtAlert: layer.cheaperAtAlert === true,
      spent: round(spend.spent),
      spentToday,
      spentCurrency: spend.currency,
      warningAt: round(limit * layer.warningThreshold),
      hardStopAt: round(limit * layer.hardStopThreshold),
      usageRatio: round(usageRatio),
      state,
      dailyState,
      month,
      callsWithoutPrice: spend.callsWithoutPrice,
      uncounted: spend.uncounted,
      providerUsage,
      agentUsage: this.agentUsageOf(layer, filter, rows, source, now),
      updatedAt: layer.updatedAt,
    };
  }

  /**
   * @description Spend and state of each agent of the layer in the present month
   * @summary One entry for each agent with a cap in the layer and each agent
   * with calls this month in the scope, sorted by agent id. The currency is
   * the one of the layer, as in `providerUsage`.
   * @param {BudgetLayer} layer - layer of the scope.
   * @param {SpendFilter} filter - project filter of the scope, if any.
   * @param {readonly CostRow[] | undefined} rows - stored rows, when known.
   * @param {BudgetCostSource | undefined} source - cost source in memory.
   * @param {number} now - instant of the present local month.
   * @return {BudgetAgentUsage[]} one entry for each agent.
   * @private
   */
  private agentUsageOf(
    layer: BudgetLayer,
    filter: SpendFilter,
    rows: readonly CostRow[] | undefined,
    source: BudgetCostSource | undefined,
    now: number
  ): BudgetAgentUsage[] {
    const caps = layer.agentCaps ?? {};
    let allRows: readonly CostRow[] = rows ?? [];
    if (rows === undefined && source) {
      try {
        allRows = typeof source.rows === "function" ? source.rows() : [];
      } catch {
        allRows = [];
      }
    }
    const scoped = filter.projectId
      ? allRows.filter((row) => row.projectId === filter.projectId)
      : allRows;
    const names = new Set<string>(Object.keys(caps));
    for (const row of scoped) {
      if (typeof row.agentId === "string" && row.agentId) {
        names.add(row.agentId);
      }
    }
    const entries: BudgetAgentUsage[] = [];
    for (const agentId of [...names].sort((left, right) =>
      left.localeCompare(right)
    )) {
      const sum = this.sumOf(
        scoped,
        { agentId },
        "month",
        layer.currency,
        now
      );
      const hasCap = Object.prototype.hasOwnProperty.call(caps, agentId);
      if (!hasCap && sum.calls === 0) continue;
      const cap = hasCap ? caps[agentId] : null;
      let state: BudgetState;
      if (cap === null) {
        state = "unset";
      } else if (cap <= 0) {
        state = sum.spent > 0 ? "hard-stop" : "ok";
      } else {
        state = ratioState(
          sum.spent / cap,
          layer.warningThreshold,
          layer.hardStopThreshold
        );
      }
      entries.push({ agentId, cap, spent: round(sum.spent), state });
    }
    return entries;
  }
}
