import "reflect-metadata";
import { Service, type MaybeContextualArg } from "@decaf-ts/core";
import type { CostTotals } from "../../core/cost/CostService";
import type { CostRow } from "../../core/cost/CostRow";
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
}

interface SpendSummary {
  spent: number;
  currency: string;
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

export class BudgetService {
  constructor(private readonly deps: BudgetServiceDeps) {}

  async get(
    options: BudgetScopeInput = {},
    context?: unknown
  ): Promise<HarnessBudgetView> {
    const target = resolveBudgetScope(options);
    const layer = await this.layer(target, context);
    return this.view(target, layer);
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
   * was spent is equal to the limit or above it. The provider, project and
   * company stop where the budget view already says `hard-stop`. A layer with
   * no limit and no cap for the provider is not in force.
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
      Boolean(
        scope.provider &&
          Object.prototype.hasOwnProperty.call(layer.providerCaps, scope.provider)
      );
    if (!taskCaps && !layerCaps(company) && !(project && layerCaps(project))) {
      return undefined;
    }
    const cost = this.cost();
    let rows: readonly CostRow[];
    if (!cost) {
      rows = [];
    } else if (typeof cost.all === "function") {
      rows = await cost.all(...args);
    } else {
      rows = cost.rows();
    }
    // A row with no projectId takes the one of its task.
    const normalized: CostRow[] = rows.map((row) => {
      if (row.projectId) return row;
      const owner = taskOfRow(row, tasks);
      const projectOf = owner ? byId.get(owner)?.projectId : undefined;
      return projectOf ? ({ ...row, projectId: projectOf } as CostRow) : row;
    });
    for (const task of chain) {
      const tree = rowsOfTree(task.id, normalized, tasks);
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
    const source: BudgetCostSource = {
      rows: () => normalized,
      totals: () => totalsOf(normalized),
    };
    const providerStop = (
      target: ResolvedBudgetScope,
      layer: BudgetLayer
    ): BudgetStop | undefined => {
      if (
        !scope.provider ||
        !Object.prototype.hasOwnProperty.call(layer.providerCaps, scope.provider)
      ) {
        return undefined;
      }
      const answer = this.view(target, layer, source);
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
      const answer = this.view({ scope: "project", projectId }, project, source);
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
        };
      }
    }
    const companyAnswer = this.view(
      { scope: "company", projectId: null },
      company,
      source
    );
    if (companyAnswer.state === "hard-stop") {
      return {
        cap: "company",
        spent: companyAnswer.spent,
        limit: companyAnswer.limit,
        unit: "money",
        currency: companyAnswer.currency,
        priceUnknown: normalized.some((row) => row.priceKnown === false),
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

  private spend(
    target: ResolvedBudgetScope,
    fallbackCurrency: string,
    source: BudgetCostSource | undefined = this.cost()
  ): SpendSummary {
    const byProvider = new Map<string, number>();
    const cost = source;
    if (!cost) {
      return { spent: 0, currency: fallbackCurrency, byProvider };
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
      return { spent, currency, byProvider };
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
    source: BudgetCostSource | undefined = this.cost()
  ): HarnessBudgetView {
    const spend = this.spend(target, layer.currency, source);
    const limit = layer.limit;
    const usageRatio = limit > 0 ? spend.spent / limit : 0;
    const state: BudgetState =
      limit > 0
        ? ratioState(
            usageRatio,
            layer.warningThreshold,
            layer.hardStopThreshold
          )
        : "unset";
    const providers = new Set<string>([
      ...Object.keys(layer.providerCaps),
      ...spend.byProvider.keys(),
    ]);
    const providerUsage: BudgetProviderUsage[] = [...providers]
      .sort((left, right) => left.localeCompare(right))
      .map((provider) => {
        const cap = Object.prototype.hasOwnProperty.call(
          layer.providerCaps,
          provider
        )
          ? layer.providerCaps[provider]
          : null;
        const spent = spend.byProvider.get(provider) ?? 0;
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
          currency: spend.currency,
          usageRatio: providerRatio,
          state: providerState,
        };
      });
    return {
      scope: target.scope,
      projectId: target.projectId,
      limit,
      currency: layer.currency,
      warningThreshold: layer.warningThreshold,
      hardStopThreshold: layer.hardStopThreshold,
      providerCaps: { ...layer.providerCaps },
      spent: round(spend.spent),
      spentCurrency: spend.currency,
      warningAt: round(limit * layer.warningThreshold),
      hardStopAt: round(limit * layer.hardStopThreshold),
      usageRatio: round(usageRatio),
      state,
      providerUsage,
      updatedAt: layer.updatedAt,
    };
  }
}
