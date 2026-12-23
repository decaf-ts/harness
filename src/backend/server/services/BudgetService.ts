import "reflect-metadata";
import { Service } from "@decaf-ts/core";
import type { CostTotals } from "../../core/cost/CostService";
import type { CostRow } from "../../core/cost/CostRow";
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
    fallbackCurrency: string
  ): SpendSummary {
    const byProvider = new Map<string, number>();
    const cost = this.cost();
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
    layer: BudgetLayer
  ): HarnessBudgetView {
    const spend = this.spend(target, layer.currency);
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
