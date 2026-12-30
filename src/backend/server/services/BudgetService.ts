import "reflect-metadata";
import { Service, type MaybeContextualArg } from "@decaf-ts/core";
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
  type BudgetLayer,
  type BudgetProviderUsage,
  type BudgetScopeInput,
  type BudgetState,
  type BudgetUpdateInput,
  type HarnessBudgetView,
  type ResolvedBudgetScope,
} from "../models/budget.model";
import type { SettingsService } from "./SettingsService";

export interface BudgetCostSource {
  rows(sessionId?: string): CostRow[];
  totals(sessionId?: string): CostTotals;
  all?(...args: MaybeContextualArg<any>[]): Promise<readonly CostRow[]>;
}

/**
 * @description What one budget check covers
 * @summary The task at work and every task known (so a cap of an ancestor
 * and the tree of rows count), the project and the provider about to be
 * called. Any field may be absent.
 * @interface BudgetCheckScope
 * @category Budget
 */
export interface BudgetCheckScope {
  projectId?: string;
  provider?: string;
  task?: TaskView;
  tasks?: readonly TaskView[];
}

export interface BudgetServiceDeps {
  settings: Pick<SettingsService, "get" | "update">;
  cost?: () => BudgetCostSource | undefined;
  /** Clock of the service; `Date.now` when absent. */
  now?: () => number;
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

export class BudgetService {
  private readonly now: () => number;

  constructor(private readonly deps: BudgetServiceDeps) {
    this.now = deps.now ?? (() => Date.now());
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

  async update(input: unknown, context?: unknown): Promise<HarnessBudgetView> {
    if (!input || typeof input !== "object" || Array.isArray(input)) {
      throw budgetValidationError(
        "A budget update requires an object body"
      );
    }
    const body = input as BudgetUpdateInput;
    const target = resolveBudgetScope(body);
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
    return this.get(
      { scope: target.scope, projectId: target.projectId ?? undefined },
      context
    );
  }

  /**
   * @description Find the first cap reached in a scope, before the next model call
   * @summary Reads no row when no cap is in force. Order: the task (money, then
   * tokens), then each task above it; the provider, in the company and then in
   * the project; the project; the company. A task counts the rows of its whole
   * subtree, money in USD and tokens as input plus output, and stops when what
   * was spent is equal to the limit or above it. The provider and the layer
   * limits (installation and project) are of the present local month, in the
   * currency of the layer: the month limit stops when the spend reaches it, and
   * then the `daily` of that layer stops when the spend of the local day
   * reaches `hardStopThreshold` of it. A row with no project takes the project
   * of its task. A layer with no limit, no daily and no cap for the provider is
   * not in force.
   * @param {BudgetCheckScope} scope - the project, provider, task and tasks known.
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
    const layerCaps = (layer: BudgetLayer): boolean =>
      layer.limit > 0 ||
      (layer.daily !== undefined && layer.daily > 0) ||
      hasProviderCap(layer, scope.provider);
    if (!taskCaps && !layerCaps(company) && !(project && layerCaps(project))) {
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
        cost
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
    const taskReached = this.taskStop(chain, normalized, tasks);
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
   * @description Find a task cap reached in the chain, counting the whole life of each task
   * @summary A task money cap counts USD rows of the task and every task below it;
   * a token cap counts input plus output tokens. The nearest task in `chain`
   * wins, money before tokens.
   * @param {readonly TaskView[]} chain - the task and its ancestors.
   * @param {readonly CostRow[]} rows - the normalized rows.
   * @param {readonly TaskView[]} tasks - every task known.
   * @return {BudgetStop | undefined} the task cap reached, or `undefined`.
   * @private
   */
  private taskStop(
    chain: readonly TaskView[],
    rows: readonly CostRow[],
    tasks: readonly TaskView[]
  ): BudgetStop | undefined {
    for (const task of chain) {
      const tree = rowsOfTree(task.id, rows, tasks);
      const priceUnknown = tree.some((row) => row.priceKnown === false);
      if (task.budgetUsd !== undefined && task.budgetUsd !== null) {
        const spent = tree
          .filter((row) => (row.currency || "USD") === "USD")
          .reduce(
            (total, row) =>
              total + (Number.isFinite(row.totalCost) ? row.totalCost : 0),
            0
          );
        if (spent >= task.budgetUsd) {
          return {
            cap: "task",
            name: task.title,
            spent: round(spent),
            limit: task.budgetUsd,
            unit: "money",
            currency: "USD",
            priceUnknown,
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
          };
        }
      }
    }
    return undefined;
  }

  /**
   * @description Check caps for a cost source without `all`, as before
   * @summary The rows are the ones in memory; the limits count all of them,
   * without a period or a currency filter.
   * @param {BudgetCheckScope} scope - the project, provider, task and tasks known.
   * @param {readonly TaskView[]} tasks - every task known.
   * @param {Map<string, TaskView>} byId - the tasks by id.
   * @param {readonly TaskView[]} chain - the task and its ancestors.
   * @param {BudgetLayer} company - layer of the installation.
   * @param {BudgetLayer | undefined} project - layer of the project, if any.
   * @param {string | undefined} projectId - the project of the call.
   * @param {BudgetCostSource | undefined} cost - the cost source in memory.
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
    cost: BudgetCostSource | undefined
  ): BudgetStop | undefined {
    const rows = cost ? cost.rows() : [];
    const normalized: CostRow[] = rows.map((row) => {
      if (row.projectId) return row;
      const owner = taskOfRow(row, tasks);
      const projectOf = owner ? byId.get(owner)?.projectId : undefined;
      return projectOf ? ({ ...row, projectId: projectOf } as CostRow) : row;
    });
    const taskReached = this.taskStop(chain, normalized, tasks);
    if (taskReached) return taskReached;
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
      providers = [...names]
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
            layer.providerCaps[entry.provider] !== undefined ||
            entry.sum.calls > 0
        )
        .map((entry) => entry.provider);
      for (const provider of providers) {
        providerSpent.set(
          provider,
          round(
            this.sumOf(
              rows,
              { ...filter, provider },
              "month",
              layer.currency,
              now
            ).spent
          )
        );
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
      updatedAt: layer.updatedAt,
    };
  }
}
