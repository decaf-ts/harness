/**
 * @module harness-usage/ui/components/attribution
 * @description What the calls cost, by project, model, task and agent.
 * @summary The overview card with the numbers, the spend in time, the spend of each project by day, the tree of tasks
 * and agents, and the table of projects and models, each in a settings card. The budget, its guardrails and the limits
 * of the providers show only when they are given. It only draws: the calls come by input, and the sums are functions of
 * `helpers/`.
 */
import { NgClass, NgTemplateOutlet } from "@angular/common";
import { ChangeDetectionStrategy, Component, computed, inject, input, model, output, signal } from "@angular/core";
import { toSignal } from "@angular/core/rxjs-interop";
import { TranslateService } from "@ngx-translate/core";
import {
  DcfBadgeComponent,
  DcfButtonComponent,
  DcfProgressComponent,
  DcfSelectComponent,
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
import {
  summarizeCostRows,
  type HarnessCostRow,
  type OrchestrationUsage,
  type OrchestrationUsageTask,
} from "@decaf-ts/harness-core/ui/common";
import {
  attributionOf,
  breakdownOf,
  byKey,
  drilldownOf,
  modelFacts,
  projectedSpend,
  spendHasUnknownPrice,
  spendOnDay,
  spendWithin,
  tokenTotals,
} from "../../helpers/attribution";
import type { BreakdownRow } from "../../helpers/attribution";
import { spendCharts, type SpendScope } from "../../helpers/charts";
import { formatCount, formatMoney } from "../../helpers/format";
import { followTheme } from "../../helpers/theme";
import { harnessUsageAttributionTheme, type IHarnessUsageAttributionTheme } from "./theme";
import type { HarnessCostNames } from "../../transport/cost-client";
import { DcfHarnessSettingsCardComponent, DcfHarnessSettingsEmptyComponent } from "@decaf-ts/harness-core/ui";

/** What a provider allows and what was used of it, in `unit`. */
export interface HarnessProviderLimit {
  readonly id: string;
  readonly label: string;
  readonly used: number;
  readonly limit: number;
  readonly unit?: string;
  /** Share used, 0 to 100, when the account reports it directly. */
  readonly usedPercent?: number;
}

/** One task of an orchestration in the table by task. */
export interface OrchestrationTaskLine {
  readonly key: string;
  readonly title: string;
  readonly status: OrchestrationUsageTask["status"];
  readonly calls: number;
  readonly inputTokens: number;
  readonly outputTokens: number;
  readonly cost: number;
  readonly currency: string;
  readonly hasUnknownPrice: boolean;
  readonly reports: number;
  readonly rounds: number;
}

/** One agent of an orchestration in the table by agent. */
export interface OrchestrationAgentLine {
  readonly key: string;
  readonly label: string;
  readonly calls: number;
  readonly inputTokens: number;
  readonly outputTokens: number;
  readonly cost: number;
  readonly currency: string;
  readonly hasUnknownPrice: boolean;
}

/** One model of an orchestration in the table by model. */
export interface OrchestrationModelLine {
  readonly key: string;
  readonly model: string;
  readonly provider: string;
  readonly calls: number;
  readonly inputTokens: number;
  readonly outputTokens: number;
  readonly cacheHit?: number;
  readonly perMillion?: number;
  readonly cost: number;
  readonly currency: string;
  readonly hasUnknownPrice: boolean;
}

const NONE = "—";

/** Budget of the month. */
export interface HarnessUsageBudget {
  readonly currency: string;
  readonly limit: number;
  readonly spent: number;
}

/** What is left in a provider account, as text without a bar. */
export interface HarnessProviderBalance {
  readonly id: string;
  readonly label: string;
  readonly amount: number;
  readonly currency: string;
}

/** Guardrails of the budget; one that is absent is not drawn. */
export interface HarnessBudgetGuardrails {
  readonly perRunCap?: number;
  readonly hardStop?: boolean;
  readonly askFirst?: boolean;
  /** Amount above which the next call asks first. */
  readonly askAbove?: number;
  /** Percentage of the budget that raises the alert. */
  readonly alertAt?: number;
  readonly fallback?: boolean;
}

/** What names the attribution screen resolves: project, task or agent. */
export type UsageNameKind = "project" | "task" | "agent";

const SPEND = "harness.ai.usage.actualSpend";
const DAILY_BUDGET = "harness.ai.usage.dailyBudget";

/**
 * @description Cost attribution (`ngx-decaf-harness-usage-attribution`)
 * @class DcfHarnessUsageAttributionComponent
 * @category Harness UI
 * @example
 * ```html
 * <ngx-decaf-harness-usage-attribution [rows]="rows()" [error]="error()" (retryEvent)="load()" />
 * ```
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-usage-attribution",
  standalone: true,
  imports: [
    DcfHarnessSettingsCardComponent,
    DcfHarnessSettingsEmptyComponent,
    DcfApexBarChartComponent,
    DcfApexLineChartComponent,
    DcfBadgeComponent,
    DcfButtonComponent,
    DcfProgressComponent,
    DcfSelectComponent,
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
  /** Calls of the day and of the month, when they differ from `rows`; today and month to date read them. */
  readonly monthRows = input<readonly HarnessCostRow[] | null>(null);
  /** Names of the projects, tasks and agents; an id with no name is shown as it is. */
  readonly names = input<HarnessCostNames | null | undefined>(null);
  /** Limits of the providers; without them they are not drawn. */
  readonly providerLimits = input<readonly HarnessProviderLimit[]>([]);
  /** Balances left at the providers, written as text. */
  readonly providerBalances = input<readonly HarnessProviderBalance[]>([]);
  /** Limit of each project by its id, for the tree. */
  readonly projectBudgets = input<Readonly<Record<string, number>>>({});
  /** Chosen period in days, `0` when the caller has no period select. */
  readonly period = input(0);
  /** Periods offered by the select, in days. */
  readonly periods = input<readonly number[]>([]);
  /** Chosen provider, or empty for all. */
  readonly provider = input("");
  /** Providers offered by the select. */
  readonly providers = input<readonly string[]>([]);
  /** Guardrails of the budget; without them they are not drawn. */
  readonly guardrails = input<HarnessBudgetGuardrails | null>(null);
  /** What the orchestration spent, by task, by agent and by model; with it the view draws the three tables in place of the parts by period, by project, of the budget and of the limits. */
  readonly orchestration = input<OrchestrationUsage | null>(null);
  /** Name of each agent by its id, for the table by agent; a deleted one shows its id. */
  readonly agentNames = input<Readonly<Record<string, string>>>({});
  /** Retry was pressed in the card of the overview. */
  readonly retryEvent = output<void>();
  /** Edit was pressed in the budget card, to open the budgets tab. */
  readonly editBudgetEvent = output<void>();
  /** A period was chosen in the period select. */
  readonly periodEvent = output<number>();
  /** A provider was chosen in the provider select. */
  readonly providerEvent = output<string>();

  protected readonly count = formatCount;
  protected readonly money = formatMoney;

  protected readonly totals = computed(() => summarizeCostRows(this.rows()));
  /** Calls of all currencies: a group of the server adds its `calls` count. */
  protected readonly totalCalls = computed(() => this.totals().reduce((total, entry) => total + entry.calls, 0));
  protected readonly currency = computed(() => this.totals()[0]?.currency ?? "USD");
  protected readonly tokens = computed(() => tokenTotals(this.rows()));
  /** Today and this month are always of the day and of the month. */
  protected readonly dayMonthRows = computed(() => this.monthRows() ?? this.rows());
  protected readonly today = computed(() => spendWithin(this.dayMonthRows(), "day"));
  protected readonly month = computed(() => spendWithin(this.dayMonthRows(), "month"));
  protected readonly projected = computed(() => projectedSpend(this.month()));
  protected readonly todayUnknown = computed(() => spendHasUnknownPrice(this.dayMonthRows(), "day"));
  protected readonly monthUnknown = computed(() => spendHasUnknownPrice(this.dayMonthRows(), "month"));
  /** Whole percent of today's spend against yesterday's; zero when yesterday had none. */
  protected readonly vsYesterday = computed(() => {
    const now = new Date();
    const yesterday = spendOnDay(
      this.dayMonthRows(),
      new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1)
    );
    return yesterday > 0 ? Math.round(((this.today() - yesterday) / yesterday) * 100) : 0;
  });
  /** How far the projection is from the budget twice its limit: negative is under. */
  protected readonly projectedDelta = computed(() => {
    const budget = this.budget();
    return budget ? budget.limit - this.projected() : 0;
  });
  protected readonly projectedOver = computed(() => this.projectedDelta() < 0);
  /** Average cost of a call, in the first currency. */
  protected readonly average = computed(() => {
    const [first] = this.totals();
    return first ? formatMoney(first.totalCost / first.calls, first.currency) : "—";
  });
  protected readonly averageUnknown = computed(() => this.totals()[0]?.hasUnknownPrice === true);
  protected readonly averageHasCost = computed(() => (this.totals()[0]?.totalCost ?? 0) > 0);

  /** Cost of each finished task of the orchestration, when it is known. */
  protected readonly perFinished = computed(() => this.orchestration()?.costPerFinished ?? null);
  protected readonly taskLines = computed<readonly OrchestrationTaskLine[]>(() => {
    const usage = this.orchestration();
    if (!usage) return [];
    const groups = new Map(byKey(usage.rows, "taskId").map((group) => [group.key, group]));
    const lines: OrchestrationTaskLine[] = usage.tasks.map((task) => {
      const group = groups.get(task.taskId);
      groups.delete(task.taskId);
      return {
        key: task.taskId,
        title: task.title,
        status: task.status,
        calls: group?.calls ?? 0,
        inputTokens: group?.inputTokens ?? 0,
        outputTokens: group?.outputTokens ?? 0,
        cost: group?.cost ?? 0,
        currency: group?.currency ?? this.currency(),
        hasUnknownPrice: group?.hasUnknownPrice ?? false,
        reports: task.reports,
        rounds: task.rounds,
      };
    });
    for (const group of groups.values()) {
      lines.push({
        key: group.key,
        title: "",
        status: "todo",
        calls: group.calls,
        inputTokens: group.inputTokens,
        outputTokens: group.outputTokens,
        cost: group.cost,
        currency: group.currency,
        hasUnknownPrice: group.hasUnknownPrice,
        reports: 0,
        rounds: 0,
      });
    }
    return lines;
  });
  protected readonly agentLines = computed<readonly OrchestrationAgentLine[]>(() => {
    const usage = this.orchestration();
    if (!usage) return [];
    const names = this.agentNames();
    return byKey(usage.rows, "agentId").map((group) => ({
      key: group.key,
      label: group.key === NONE ? "" : (names[group.key] ?? group.key),
      calls: group.calls,
      inputTokens: group.inputTokens,
      outputTokens: group.outputTokens,
      cost: group.cost,
      currency: group.currency,
      hasUnknownPrice: group.hasUnknownPrice,
    }));
  });
  protected readonly modelLines = computed<readonly OrchestrationModelLine[]>(() => {
    const usage = this.orchestration();
    if (!usage) return [];
    return byKey(usage.rows, "model").map((group) => {
      const calls = usage.rows.filter(
        (row) => row.provider === group.provider && (row.model || NONE) === (group.model || NONE)
      );
      const facts = modelFacts(calls);
      return {
        key: group.key,
        model: group.model,
        provider: group.provider,
        calls: group.calls,
        inputTokens: group.inputTokens,
        outputTokens: group.outputTokens,
        ...(facts.cacheHit !== undefined ? { cacheHit: facts.cacheHit } : {}),
        ...(facts.perMillion !== undefined ? { perMillion: facts.perMillion } : {}),
        cost: group.cost,
        currency: group.currency,
        hasUnknownPrice: group.hasUnknownPrice,
      };
    });
  });

  protected readonly attribution = computed(() => attributionOf(this.rows()));
  protected readonly projects = computed(() => breakdownOf(this.rows(), "projectId"));
  protected readonly models = computed(() => breakdownOf(this.rows(), "model"));
  protected readonly drilldown = computed(() => drilldownOf(this.rows()));
  /** Options of the period select, with the language of the page. */
  protected readonly periodOptions = computed(() => {
    this.language();
    return this.periods().map((days) => ({
      value: days,
      text: this.translate.instant("harness.ai.usage.period.days", { days }),
    }));
  });
  /** Options of the provider select, all providers first. */
  protected readonly providerOptions = computed(() => {
    this.language();
    return [
      { value: "", text: this.translate.instant("harness.ai.usage.allProviders") },
      ...this.providers().map((provider) => ({ value: provider, text: provider })),
    ];
  });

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

  /** Spend of each project by day, whatever the scope of the other chart; projects by their names. */
  protected readonly daily = computed(() => {
    this.language();
    return spendCharts(this.rows(), "day", true, this.translate.currentLang || undefined).map((chart) => ({
      ...chart,
      points: chart.points.map((point) => ({
        ...point,
        ...(point.project !== undefined ? { project: this.nameOf("project", point.project) } : {}),
      })),
    }));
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
  /** The guardrails that are on or off, with their text and amount. */
  protected readonly switches = computed(() => {
    const { hardStop, askFirst, fallback, askAbove } = this.guardrails() ?? {};
    return [
      { id: "hard-stop", label: "harness.ai.usage.hardStopAtCap", on: hardStop, amount: undefined as number | undefined },
      {
        id: "ask-first",
        label: "harness.ai.usage.askBeforeExpensive",
        on: askFirst ?? (askAbove !== undefined ? true : undefined),
        amount: askAbove,
      },
      { id: "fallback", label: "harness.ai.usage.fallbackCheaper", on: fallback, amount: undefined as number | undefined },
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
   * @description Name of a project, task or agent by its id
   * @param {UsageNameKind} kind - what the id names.
   * @param {string | undefined} id - the id; a dash stays a dash.
   * @return {string} the name, or the id when there is no name.
   */
  protected nameOf(kind: UsageNameKind, id: string | undefined): string {
    if (!id) return NONE;
    if (id === NONE) return id;
    const names = this.names();
    if (kind === "project") {
      const project = names?.projects?.[id];
      return typeof project === "string" ? project : project?.name || id;
    }
    const map = kind === "task" ? names?.tasks : names?.agents;
    return map?.[id] || id;
  }

  /** Share of a provider limit used, in whole percent. */
  protected limitPercent(limit: HarnessProviderLimit): number {
    if (limit.usedPercent !== undefined) return Math.max(0, Math.min(100, Math.round(limit.usedPercent)));
    return this.percent(limit.used, limit.limit);
  }

  /** Limit of a project, when it has one. */
  protected projectLimit(projectId: string): number | undefined {
    const limit = this.projectBudgets()[projectId];
    return limit && limit > 0 ? limit : undefined;
  }

  /** A period was chosen in the select. */
  protected changePeriod(event: { value?: unknown }): void {
    const days = Number(event?.value);
    if (Number.isFinite(days) && days > 0) this.periodEvent.emit(days);
  }

  /** A provider was chosen in the select. */
  protected changeProvider(event: { value?: unknown }): void {
    this.providerEvent.emit(event?.value === undefined || event?.value === null ? "" : String(event.value));
  }
}
