/**
 * @module harness-usage/ui/components/attribution
 * @description What the calls cost, by project, model, task and agent.
 * @summary Numbers, the spend in time, the spend of each project by day, the tree of tasks and agents, the table of
 * projects and models, and the export. The budget, its guardrails and the limits of the providers show only when they
 * are given. It only draws: the calls come by input, and the sums are functions of `helpers/`.
 */
import { NgClass, NgTemplateOutlet } from "@angular/common";
import { ChangeDetectionStrategy, Component, computed, inject, input, model, signal } from "@angular/core";
import { toSignal } from "@angular/core/rxjs-interop";
import { TranslateService } from "@ngx-translate/core";
import {
  DcfAlertComponent,
  DcfBadgeComponent,
  DcfButtonComponent,
  DcfCardComponent,
  DcfCardDescriptionComponent,
  DcfCardTitleComponent,
  DcfProgressComponent,
  DcfTranslatePipe,
  Dynamic,
  generateRandomValue,
  mergeTheme,
} from "@decaf-ts/for-angular";
import type { IDecafComponent } from "@decaf-ts/for-angular";
import {
  DcfApexBarChartComponent,
  DcfApexLineChartComponent,
  type BarChartConfig,
  type LineChartConfig,
} from "@decaf-ts/for-angular/charts";
import { summarizeCostRows, type HarnessCostRow } from "@decaf-ts/harness-core/ui/common";
import {
  attributionOf,
  breakdownOf,
  drilldownOf,
  projectedSpend,
  spendHasUnknownPrice,
  spendWithin,
  tokenTotals,
} from "../../helpers/attribution";
import type { BreakdownRow } from "../../helpers/attribution";
import { spendCharts, type SpendScope } from "../../helpers/charts";
import { downloadUsage } from "../../helpers/export";
import { formatCount, formatMoney } from "../../helpers/format";
import { followTheme } from "../../helpers/theme";
import { harnessUsageAttributionTheme, type IHarnessUsageAttributionTheme } from "./theme";
import { DcfHarnessSettingsEmptyComponent } from "@decaf-ts/harness-core/ui";

/** What a provider allows and what was used of it, in `unit`. */
export interface HarnessProviderLimit {
  readonly id: string;
  readonly label: string;
  readonly used: number;
  readonly limit: number;
  readonly unit?: string;
}

/** Budget of the month. */
export interface HarnessUsageBudget {
  readonly currency: string;
  readonly limit: number;
  readonly spent: number;
}

/** Guardrails of the budget; one that is absent is not drawn. */
export interface HarnessBudgetGuardrails {
  readonly perRunCap?: number;
  readonly hardStop?: boolean;
  readonly askFirst?: boolean;
  /** Percentage of the budget that raises the alert. */
  readonly alertAt?: number;
  readonly fallback?: boolean;
}

const SPEND = "harness.ai.usage.actualSpend";
const DAILY_BUDGET = "harness.ai.usage.dailyBudget";

/**
 * @description Cost attribution (`ngx-decaf-harness-usage-attribution`)
 * @class DcfHarnessUsageAttributionComponent
 * @category Harness UI
 * @example
 * ```html
 * <ngx-decaf-harness-usage-attribution [rows]="rows()" [error]="error()" />
 * ```
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-usage-attribution",
  standalone: true,
  imports: [
    DcfHarnessSettingsEmptyComponent,
    DcfAlertComponent,
    DcfApexBarChartComponent,
    DcfApexLineChartComponent,
    DcfBadgeComponent,
    DcfButtonComponent,
    DcfCardComponent,
    DcfCardDescriptionComponent,
    DcfCardTitleComponent,
    DcfProgressComponent,
    DcfTranslatePipe,
    NgClass,
    NgTemplateOutlet,
  ],
  templateUrl: "./attribution.component.html",
  styleUrl: "./attribution.component.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DcfHarnessUsageAttributionComponent implements IDecafComponent {
  /** Theme override, merged one level over the default slots. */
  readonly theme = input<Partial<IHarnessUsageAttributionTheme>>();
  protected readonly resolvedTheme = computed<IHarnessUsageAttributionTheme>(() =>
    mergeTheme<IHarnessUsageAttributionTheme>(harnessUsageAttributionTheme, this.theme())
  );
  /** Caller-provided classes. */
  readonly className = input("");
  /** Unique component instance id. */
  readonly uid = input(`dcf-harness-usage-attribution-${generateRandomValue()}`);
  /** Application locale. */
  readonly locale = model("");
  /** Whether the component is refreshing. */
  readonly refreshing = model(false);
  /** Whether the component follows the dark palette of the media service. */
  readonly enableDarkMode = input(true);

  /** The calls. */
  readonly rows = input<readonly HarnessCostRow[]>([]);
  /** Whether the calls are being read: until then it does not say that there are none. */
  readonly loading = input(false);
  /** Why the calls could not be read. */
  readonly error = input<string | null>(null);
  /** Budget of the month; without it the budget is not drawn. */
  readonly budget = input<HarnessUsageBudget | null>(null);
  /** Limits of the providers; without them they are not drawn. */
  readonly providerLimits = input<readonly HarnessProviderLimit[]>([]);
  /** Guardrails of the budget; without them they are not drawn. */
  readonly guardrails = input<HarnessBudgetGuardrails | null>(null);

  protected readonly count = formatCount;
  protected readonly money = formatMoney;

  protected readonly totals = computed(() => summarizeCostRows(this.rows()));
  protected readonly currency = computed(() => this.totals()[0]?.currency ?? "USD");
  protected readonly tokens = computed(() => tokenTotals(this.rows()));
  protected readonly today = computed(() => spendWithin(this.rows(), "day"));
  protected readonly month = computed(() => spendWithin(this.rows(), "month"));
  protected readonly projected = computed(() => projectedSpend(this.month()));
  protected readonly todayUnknown = computed(() => spendHasUnknownPrice(this.rows(), "day"));
  protected readonly monthUnknown = computed(() => spendHasUnknownPrice(this.rows(), "month"));
  /** Average cost of a call, in the first currency. */
  protected readonly average = computed(() => {
    const [first] = this.totals();
    return first ? formatMoney(first.totalCost / first.calls, first.currency) : "—";
  });
  protected readonly averageUnknown = computed(() => this.totals()[0]?.hasUnknownPrice === true);
  protected readonly averageHasCost = computed(() => (this.totals()[0]?.totalCost ?? 0) > 0);

  protected readonly attribution = computed(() => attributionOf(this.rows()));
  protected readonly projects = computed(() => breakdownOf(this.rows(), "projectId"));
  protected readonly models = computed(() => breakdownOf(this.rows(), "model"));
  protected readonly drilldown = computed(() => drilldownOf(this.rows()));

  protected readonly scopes = ["day", "month", "quarter"] as const;
  protected readonly scope = signal<SpendScope>("day");

  protected readonly dailyBudget = computed(() => Math.max(0, this.budget()?.limit ?? 0) / 30);
  private readonly translate = inject(TranslateService);
  private readonly texts = toSignal<Record<string, string>>(this.translate.stream([SPEND, DAILY_BUDGET]));
  /** The language of the interface; the chart labels follow it. */
  private readonly language = toSignal(this.translate.onLangChange);

  /** Spend in time of each currency; by day, the budget is a second line in the chart of its currency. */
  protected readonly spend = computed(() => {
    this.language();
    const locale = this.translate.currentLang || undefined;
    const budget = this.scope() === "day" && this.dailyBudget() ? this.budget() : null;
    const texts = this.texts();
    return spendCharts(this.rows(), this.scope(), false, locale).map(({ currency, points }) => {
      const budgeted = budget?.currency.toUpperCase() === currency;
      const config: Partial<LineChartConfig> = { xField: "label", yField: "cost", seriesField: "series", legend: budgeted };
      return {
        currency,
        config,
        points: [
          ...points.map((point) => ({ ...point, series: texts?.[SPEND] ?? "" })),
          ...(budgeted
            ? points.map(({ label }) => ({ label, cost: this.dailyBudget(), series: texts?.[DAILY_BUDGET] ?? "" }))
            : []),
        ],
      };
    });
  });

  /** Spend of each project by day, whatever the scope of the other chart. */
  protected readonly daily = computed(() => {
    this.language();
    return spendCharts(this.rows(), "day", true, this.translate.currentLang || undefined);
  });
  protected readonly dailyConfig: Partial<BarChartConfig> = {
    xField: "label",
    yField: "cost",
    seriesField: "project",
    stack: true,
    legend: true,
  };

  protected readonly budgetRatio = computed(() => {
    const budget = this.budget();
    return budget?.limit ? budget.spent / budget.limit : 0;
  });
  /** The guardrails that are on or off, with their text. */
  protected readonly switches = computed(() => {
    const { hardStop, askFirst, fallback } = this.guardrails() ?? {};
    return [
      { id: "hard-stop", label: "harness.ai.usage.hardStopAtCap", on: hardStop },
      { id: "ask-first", label: "harness.ai.usage.askBeforeExpensive", on: askFirst },
      { id: "fallback", label: "harness.ai.usage.fallbackCheaper", on: fallback },
    ].filter(({ on }) => on !== undefined);
  });

  constructor() {
    followTheme(this.enableDarkMode);
  }

  /** Length of a bar: its share of the first row, the most expensive; under one unit of money, of one unit. */
  protected share(row: BreakdownRow, [first]: readonly BreakdownRow[]): number {
    return Math.max(2, Math.round((row.cost / Math.max(1, first.cost)) * 100));
  }

  /** Whole percent of a ratio, never over 100. */
  protected percent(used: number, limit: number): number {
    return limit ? Math.min(100, Math.round((used / limit) * 100)) : 0;
  }

  /**
   * @description Downloads the calls on screen
   * @param {"csv"|"json"} format - format of the file.
   * @return {void}
   */
  protected handleExport(format: "csv" | "json"): void {
    downloadUsage(this.rows(), format);
  }
}
