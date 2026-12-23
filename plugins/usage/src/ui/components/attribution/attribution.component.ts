import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  signal,
} from "@angular/core";
import {
  DcfButtonComponent,
  DcfProgressComponent,
  DcfTranslatePipe,
  Dynamic,
} from "@decaf-ts/for-angular";
import type { HarnessCostRow, HarnessCostTotals } from "../ai/types";
import { summarizeCostRows } from "../ai/types";
import type { IHarnessCostAttributionTheme } from "./theme";
import { harnessCostAttributionTheme } from "./theme";

/**
 * @description A provider monthly allowance shown beside project spend.
 * @summary `used` and `limit` are in `unit` (defaulting to the provider's
 * billing unit) and drive the per-provider quota meter so a monthly allowance is
 * visible before it throttles a run.
 * @interface HarnessProviderLimit
 * @memberOf module:for-angular/harness-ui/usage
 */
export interface HarnessProviderLimit {
  id: string;
  label: string;
  used: number;
  limit: number;
  unit?: string;
}

interface AttributionRow {
  key: string;
  projectId: string;
  model: string;
  provider: string;
  calls: number;
  inputTokens: number;
  outputTokens: number;
  cost: number;
  currency: string;
}

interface Budget {
  currency: string;
  limit: number;
  spent: number;
}

/**
 * @description Optional spend guardrails shown beside the budget meter.
 * @summary Mirrors the proposal's "Budgets & guardrails" controls: a per-run
 * cap plus the hard-stop, ask-first, alert and fallback preferences. Omitted
 * flags fall back to the safe defaults documented on {@link guardrailFlag}.
 * @interface HarnessBudgetGuardrails
 * @memberOf module:for-angular/harness-ui/usage
 */
export interface HarnessBudgetGuardrails {
  perRunCap?: number;
  hardStop?: boolean;
  askFirst?: boolean;
  alertAt?: number;
  fallback?: boolean;
}

interface SpendPoint {
  day: string;
  label: string;
  cost: number;
  currency: string;
}

interface BreakdownRow {
  key: string;
  label: string;
  cost: number;
  currency: string;
}

interface SpendChart {
  points: string;
  area: string;
  budgetY: number | null;
}

interface StackProject {
  key: string;
  label: string;
  color: string;
}

interface StackSegment {
  projectKey: string;
  label: string;
  color: string;
  heightPct: number;
  offsetPct: number;
  cost: number;
}

interface StackDay {
  key: string;
  label: string;
  total: number;
  segments: StackSegment[];
}

interface DrillAgent {
  key: string;
  agentId: string;
  calls: number;
  cost: number;
  currency: string;
}

interface DrillTask {
  key: string;
  taskId: string;
  calls: number;
  cost: number;
  currency: string;
  agents: DrillAgent[];
}

interface DrillProject {
  key: string;
  projectId: string;
  calls: number;
  cost: number;
  currency: string;
  tasks: DrillTask[];
}

/**
 * @description Chart palette for the stacked-spend segments and legend dots.
 * @summary Tailwind palette classes for both background (legend dot) and text
 * colour (SVG rect `fill="currentColor"`), each with its `dark:` pair, so the
 * segments flip with light/dark instead of pinning a light-only colour.
 * @type {readonly string[]}
 * @const STACK_COLORS
 * @memberOf module:for-angular/harness-ui/usage
 */
const STACK_COLORS = [
  "bg-primary-500 text-primary-500 dark:bg-primary-400 dark:text-primary-400",
  "bg-success-500 text-success-500 dark:bg-success-400 dark:text-success-400",
  "bg-warning-500 text-warning-500 dark:bg-warning-400 dark:text-warning-400",
  "bg-error-500 text-error-500 dark:bg-error-400 dark:text-error-400",
  "bg-primary-600 text-primary-600 dark:bg-primary-300 dark:text-primary-300",
  "bg-gray-500 text-gray-500 dark:bg-gray-400 dark:text-gray-400",
] as const;

function slug(value: string): string {
  return value.replace(/[^a-z0-9]+/gi, "-").toLowerCase() || "x";
}

function dayKey(value: number | string | Date): number | null {
  const date = value instanceof Date ? value : new Date(value);
  const time = date.getTime();
  return Number.isFinite(time) ? time : null;
}

function money(value: number, currency: string): string {
  try {
    return new Intl.NumberFormat(undefined, {
      style: "currency",
      currency,
    }).format(value);
  } catch {
    return `${value.toFixed(2)} ${currency}`;
  }
}

function count(value: number): string {
  return new Intl.NumberFormat().format(value);
}

/**
 * @description Stable CSV header, one entry per exported {@link HarnessCostRow}
 * field; the export writes these columns in this order so downstream tooling
 * can rely on the layout.
 * @type {readonly string[]}
 * @const EXPORT_COLUMNS
 * @memberOf module:for-angular/harness-ui/usage
 */
const EXPORT_COLUMNS = [
  "id",
  "createdAt",
  "projectId",
  "taskId",
  "agentId",
  "runId",
  "sessionId",
  "stepId",
  "provider",
  "model",
  "inputTokens",
  "outputTokens",
  "cacheReadTokens",
  "cacheWriteTokens",
  "totalCost",
  "currency",
] as const;

/**
 * @description Matches a cell whose text a spreadsheet would interpret as a
 * formula: a leading `=`, `+`, `-`, `@`, tab, or carriage return, optionally
 * preceded by whitespace.
 * @summary Used to neutralize CSV formula injection (OWASP "CSV Injection"):
 * an attacker-controlled provider, model, or id value that starts with one of
 * these characters would otherwise execute when the export is opened in Excel
 * or Sheets.
 * @type {RegExp}
 * @const FORMULA_TRIGGER
 * @memberOf module:for-angular/harness-ui/usage
 */
const FORMULA_TRIGGER = /^\s*[=+\-@\t\r]/;

/**
 * @description Serialize one value as a CSV cell.
 * @summary Defuses spreadsheet formula injection by prefixing a leading `'`
 * when {@link FORMULA_TRIGGER} matches, so `=HYPERLINK(...)`, `+1`, `@cmd`, and
 * tab/CR-prefixed values are treated as literal text rather than formulas. The
 * cell is then RFC 4180 quoted when it contains a quote, comma, or line break;
 * embedded quotes are doubled. `Date` values become ISO strings and objects are
 * JSON-encoded.
 * @param {unknown} value The field value to serialize.
 * @returns {string} the safe, optionally quoted CSV cell text.
 * @function csvCell
 * @memberOf module:for-angular/harness-ui/usage
 */
function csvCell(value: unknown): string {
  if (value === undefined || value === null) return "";
  const raw =
    value instanceof Date
      ? value.toISOString()
      : typeof value === "object"
        ? JSON.stringify(value)
        : String(value);
  const text = FORMULA_TRIGGER.test(raw) ? `'${raw}` : raw;
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/**
 * @description Usage and cost-attribution page (`ngx-decaf-harness-cost-page`).
 * @summary Implements proposal §5.8.1: headline spend/token/call KPIs, a budget
 * meter with hard-stop semantics, a project → model attribution table (cost,
 * tokens, calls, per-call cost), pet project budget, and provider usage limits
 * so a monthly allowance is visible before it throttles a run. Purely
 * presentational; the host supplies the folded cost rows.
 * @class HarnessCostAttributionPage
 * @category HarnessAI
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-cost-page",
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DcfButtonComponent, DcfProgressComponent, DcfTranslatePipe],
  templateUrl: "./harness-cost-attribution.page.html",
  styleUrl: "./harness-cost-attribution.page.scss",
})
export class HarnessCostAttributionPage {
  /** Theme slots of the cost-attribution page. */
  readonly theme: IHarnessCostAttributionTheme = harnessCostAttributionTheme;
  /** Progress palette of the budget bar: hard-stop at 100%, warning at 80%. */
  protected readonly budgetPalette = [
    { rule: ">=100", color: "bg-error-500 dark:bg-error-400" },
    { rule: ">=80", color: "bg-warning-500 dark:bg-warning-400" },
    { rule: ">=0", color: "bg-primary-500 dark:bg-primary-400" },
  ];
  /** Progress palette of a provider limit bar: danger at 95%, warning at 75%. */
  protected readonly limitPalette = [
    { rule: ">=95", color: "bg-error-500 dark:bg-error-400" },
    { rule: ">=75", color: "bg-warning-500 dark:bg-warning-400" },
    { rule: ">=0", color: "bg-primary-500 dark:bg-primary-400" },
  ];
  readonly rows = input<readonly HarnessCostRow[]>([]);
  readonly error = input<string | null>(null);
  readonly budget = input<Budget | null>(null);
  readonly providerLimits = input<readonly HarnessProviderLimit[]>([]);
  readonly guardrails = input<HarnessBudgetGuardrails | null>(null);

  protected readonly sum = (total: number, entry: HarnessCostTotals): number =>
    total + entry.calls;

  protected readonly totals = computed(() => summarizeCostRows(this.rows()));

  protected readonly inTokens = computed(() =>
    this.rows().reduce((total, row) => total + (row.inputTokens ?? 0), 0)
  );

  protected readonly outTokens = computed(() =>
    this.rows().reduce((total, row) => total + (row.outputTokens ?? 0), 0)
  );

  protected readonly cacheTokens = computed(() =>
    this.rows().reduce(
      (total, row) =>
        total + (row.cacheReadTokens ?? 0) + (row.cacheWriteTokens ?? 0),
      0
    )
  );

  /** Cache-read tokens only, used to derive the cache hit rate. */
  protected readonly cacheReadTokens = computed(() =>
    this.rows().reduce((total, row) => total + (row.cacheReadTokens ?? 0), 0)
  );

  /**
   * @description Cache hit rate as a whole percentage.
   * @summary `cacheReadTokens / (cacheReadTokens + inputTokens)`, rounded. It is
   * the share of prompt tokens served from cache, so the "Saved by cache" tile
   * shows an honest ratio instead of a raw token count when the host does not
   * supply a cache price to convert into dollars.
   * @type {number}
   */
  protected readonly cacheHitRate = computed(() => {
    const read = this.cacheReadTokens();
    const total = read + this.inTokens();
    return total > 0 ? Math.round((read / total) * 100) : 0;
  });

  /** Grouping of the spend trend: daily, monthly or quarterly buckets. */
  protected readonly breakdownScopes = ["day", "month", "quarter"] as const;

  protected readonly breakdownScope = signal<"day" | "month" | "quarter">(
    "day"
  );

  protected setBreakdownScope(scope: "day" | "month" | "quarter"): void {
    this.breakdownScope.set(scope);
  }

  /** Views shown in the usage toolbar; only `overview` has a live surface. */
  protected readonly usageViews = [
    "overview",
    "sessions",
    "agents",
    "budgets",
    "invoices",
  ] as const;

  protected readonly todaySpend = computed(() => this.spendWithin("day"));

  protected readonly mtdSpend = computed(() => this.spendWithin("month"));

  /**
   * @description Projected month-end spend at the current daily rate.
   * @summary Month-to-date spend divided by the elapsed days of the month, then
   * multiplied by the number of days in the month. Zero before any spend.
   * @type {number}
   */
  protected readonly projectedSpend = computed(() => {
    const now = new Date();
    const elapsed = now.getDate();
    if (!elapsed) return 0;
    const daysInMonth = new Date(
      now.getFullYear(),
      now.getMonth() + 1,
      0
    ).getDate();
    return (this.mtdSpend() / elapsed) * daysInMonth;
  });

  protected readonly avgCost = computed(() => {
    const totals = this.totals();
    if (!totals.length) return "—";
    const primary = totals[0];
    if (!primary.calls) return "—";
    return money(primary.totalCost / primary.calls, primary.currency);
  });

  protected readonly attribution = computed<AttributionRow[]>(() => {
    const groups = new Map<string, AttributionRow>();
    for (const row of this.rows()) {
      const projectId = row.projectId || "—";
      const key = `${projectId}::${row.provider}::${row.model}`;
      const entry =
        groups.get(key) ??
        ({
          key: key.replace(/[^a-z0-9]+/gi, "-").toLowerCase(),
          projectId,
          model: row.model,
          provider: row.provider,
          calls: 0,
          inputTokens: 0,
          outputTokens: 0,
          cost: 0,
          currency: row.currency,
        } as AttributionRow);
      entry.calls += 1;
      entry.inputTokens += row.inputTokens ?? 0;
      entry.outputTokens += row.outputTokens ?? 0;
      entry.cost += row.totalCost ?? 0;
      groups.set(key, entry);
    }
    return [...groups.values()].sort((left, right) => right.cost - left.cost);
  });

  protected readonly currency = computed(
    () => this.totals()[0]?.currency ?? "USD"
  );

  protected readonly dailySeries = computed<SpendPoint[]>(() => {
    const scope = this.breakdownScope();
    const byBucket = new Map<string, SpendPoint>();
    for (const row of this.rows()) {
      const time = dayKey(row.createdAt);
      if (time === null) continue;
      const date = new Date(time);
      let bucket: string;
      let label: string;
      if (scope === "month") {
        bucket = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
        label = date.toLocaleDateString(undefined, {
          month: "short",
          year: "numeric",
        });
      } else if (scope === "quarter") {
        const quarter = Math.floor(date.getMonth() / 3) + 1;
        bucket = `${date.getFullYear()}-Q${quarter}`;
        label = `Q${quarter} ${date.getFullYear()}`;
      } else {
        bucket = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
        label = date.toLocaleDateString(undefined, {
          month: "short",
          day: "numeric",
        });
      }
      const entry =
        byBucket.get(bucket) ??
        ({
          day: bucket,
          label,
          cost: 0,
          currency: row.currency,
        } as SpendPoint);
      entry.cost += row.totalCost ?? 0;
      byBucket.set(bucket, entry);
    }
    return [...byBucket.values()].sort((left, right) =>
      left.day.localeCompare(right.day)
    );
  });

  protected readonly firstDayLabel = computed(
    () => this.dailySeries()[0]?.label ?? ""
  );

  protected readonly lastDayLabel = computed(() => {
    const series = this.dailySeries();
    return series[series.length - 1]?.label ?? "";
  });

  protected readonly dailyMax = computed(() =>
    Math.max(1, ...this.dailySeries().map((point) => point.cost))
  );

  protected readonly dailyBudget = computed(() => {
    const budget = this.budget();
    return budget && budget.limit > 0 ? budget.limit / 30 : 0;
  });

  protected readonly chart = computed<SpendChart>(() => {
    const series = this.dailySeries();
    const width = 640;
    const height = 200;
    const padX = 6;
    const padY = 12;
    const max =
      Math.max(
        this.dailyMax(),
        this.breakdownScope() === "day" ? this.dailyBudget() : 0
      ) * 1.12 || 1;
    const count = series.length;
    const x = (index: number): number =>
      count <= 1
        ? width / 2
        : padX + (index * (width - 2 * padX)) / (count - 1);
    const y = (value: number): number =>
      height - padY - (value / max) * (height - 2 * padY);
    const coords = series.map((point, index) => ({
      x: x(index),
      y: y(point.cost),
    }));
    const points = coords
      .map((point) => `${point.x.toFixed(1)},${point.y.toFixed(1)}`)
      .join(" ");
    const area = coords.length
      ? `M ${coords[0].x.toFixed(1)},${(height - padY).toFixed(1)} L ${coords
          .map((point) => `${point.x.toFixed(1)},${point.y.toFixed(1)}`)
          .join(
            " L "
          )} L ${coords[coords.length - 1].x.toFixed(1)},${(height - padY).toFixed(1)} Z`
      : "";
    return {
      points,
      area,
      budgetY:
        this.breakdownScope() === "day" && this.dailyBudget() > 0
          ? y(this.dailyBudget())
          : null,
    };
  });

  protected readonly byProject = computed<BreakdownRow[]>(() =>
    this.breakdown((row) => row.projectId || "—")
  );

  protected readonly byModel = computed<BreakdownRow[]>(() =>
    this.breakdown((row) => row.model)
  );

  protected readonly byProjectMax = computed(() =>
    Math.max(1, ...this.byProject().map((row) => row.cost))
  );

  protected readonly byModelMax = computed(() =>
    Math.max(1, ...this.byModel().map((row) => row.cost))
  );

  /**
   * @description Projects that appear in the stacked daily-spend chart, ranked
   * by total cost and assigned a theme chart colour so the legend and the
   * segments agree.
   * @type {StackProject[]}
   */
  protected readonly stackedProjects = computed<StackProject[]>(() =>
    this.byProject().map((row, index) => ({
      key: row.key,
      label: row.label,
      color: STACK_COLORS[index % STACK_COLORS.length],
    }))
  );

  /**
   * @description Per-day spend split into one stacked segment per project.
   * @summary Uses the day bucket regardless of the toolbar breakdown scope so
   * the "Daily spend by project" chart is always daily; each segment height is
   * the project's share of the busiest day, so column heights compare across
   * days. Derived only from the supplied cost rows (no fabricated data).
   * @type {StackDay[]}
   */
  protected readonly stackedDays = computed<StackDay[]>(() => {
    const projects = this.stackedProjects();
    if (!projects.length) return [];
    const order = new Map(
      projects.map((project, index) => [project.key, index])
    );
    const byDay = new Map<
      string,
      { label: string; totals: Map<string, number>; currency: string }
    >();
    for (const row of this.rows()) {
      const time = dayKey(row.createdAt);
      if (time === null) continue;
      const date = new Date(time);
      const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
      const label = date.toLocaleDateString(undefined, {
        month: "short",
        day: "numeric",
      });
      const projectKey = slug(row.projectId || "—");
      const entry = byDay.get(key) ?? {
        label,
        totals: new Map<string, number>(),
        currency: row.currency,
      };
      entry.totals.set(
        projectKey,
        (entry.totals.get(projectKey) ?? 0) + (row.totalCost ?? 0)
      );
      byDay.set(key, entry);
    }
    const days = [...byDay.entries()].sort((left, right) =>
      left[0].localeCompare(right[0])
    );
    const maxTotal = Math.max(
      1,
      ...days.map(([, day]) =>
        [...day.totals.values()].reduce((total, value) => total + value, 0)
      )
    );
    const projectByKey = new Map(
      projects.map((project) => [project.key, project])
    );
    return days.map(([key, day]) => {
      let offsetPct = 0;
      const segments: StackSegment[] = [...day.totals.entries()]
        .sort(
          (left, right) =>
            (order.get(left[0]) ?? 99) - (order.get(right[0]) ?? 99)
        )
        .map(([projectKey, cost]) => {
          const project = projectByKey.get(projectKey);
          const heightPct = Math.max(0, (cost / maxTotal) * 100);
          const segment = {
            projectKey,
            label: project?.label ?? projectKey,
            color: project?.color ?? STACK_COLORS[STACK_COLORS.length - 1],
            heightPct,
            offsetPct,
            cost,
          };
          offsetPct += heightPct;
          return segment;
        });
      return {
        key,
        label: day.label,
        total: [...day.totals.values()].reduce(
          (total, value) => total + value,
          0
        ),
        segments,
      };
    });
  });

  /**
   * @description Project → task → agent cost breakdown for the drill-down tree.
   * @summary Groups the same cost rows the attribution table aggregates, so the
   * expanded rows always reconcile with the flat totals. Rows with no task or
   * agent id are kept under an explicit placeholder rather than dropped.
   * @type {DrillProject[]}
   */
  protected readonly drilldown = computed<DrillProject[]>(() => {
    const projects = new Map<
      string,
      DrillProject & {
        taskMap: Map<string, DrillTask & { agentMap: Map<string, DrillAgent> }>;
      }
    >();
    for (const row of this.rows()) {
      const projectId = row.projectId || "—";
      const projectKey = slug(projectId);
      const cost = row.totalCost ?? 0;
      const project = projects.get(projectKey) ?? {
        key: projectKey,
        projectId,
        calls: 0,
        cost: 0,
        currency: row.currency,
        tasks: [],
        taskMap: new Map(),
      };
      project.calls += 1;
      project.cost += cost;
      const taskId = row.taskId || "—";
      const taskKey = `${projectKey}::${slug(taskId)}`;
      const task = project.taskMap.get(taskKey) ?? {
        key: `${projectKey}-${slug(taskId)}`,
        taskId,
        calls: 0,
        cost: 0,
        currency: row.currency,
        agents: [],
        agentMap: new Map(),
      };
      task.calls += 1;
      task.cost += cost;
      const agentId = row.agentId || "—";
      const agentKey = `${taskKey}::${slug(agentId)}`;
      const agent =
        task.agentMap.get(agentKey) ??
        ({
          key: `${projectKey}-${slug(taskId)}-${slug(agentId)}`,
          agentId,
          calls: 0,
          cost: 0,
          currency: row.currency,
        } as DrillAgent);
      agent.calls += 1;
      agent.cost += cost;
      task.agentMap.set(agentKey, agent);
      project.taskMap.set(taskKey, task);
      projects.set(projectKey, project);
    }
    return [...projects.values()]
      .sort((left, right) => right.cost - left.cost)
      .map((project) => ({
        key: project.key,
        projectId: project.projectId,
        calls: project.calls,
        cost: project.cost,
        currency: project.currency,
        tasks: [...project.taskMap.values()]
          .sort((left, right) => right.cost - left.cost)
          .map((task) => ({
            key: task.key,
            taskId: task.taskId,
            calls: task.calls,
            cost: task.cost,
            currency: task.currency,
            agents: [...task.agentMap.values()].sort(
              (left, right) => right.cost - left.cost
            ),
          })),
      }));
  });

  protected readonly perRunCap = computed(() => {
    const guardrails = this.guardrails();
    return guardrails?.perRunCap ?? null;
  });

  protected readonly guardrailAlert = computed(
    () => this.guardrails()?.alertAt ?? 80
  );

  protected readonly budgetRatio = computed(() => {
    const budget = this.budget();
    if (!budget || !budget.limit) return 0;
    return budget.spent / budget.limit;
  });

  protected readonly budgetPct = computed(() =>
    Math.min(100, Math.round(this.budgetRatio() * 100))
  );

  private spendWithin(scope: "day" | "month"): number {
    const now = new Date();
    return this.rows().reduce((total, row) => {
      const time = dayKey(row.createdAt);
      if (time === null) return total;
      const date = new Date(time);
      const sameDay =
        date.getFullYear() === now.getFullYear() &&
        date.getMonth() === now.getMonth() &&
        date.getDate() === now.getDate();
      const sameMonth =
        date.getFullYear() === now.getFullYear() &&
        date.getMonth() === now.getMonth();
      if (scope === "day" ? sameDay : sameMonth) {
        return total + (row.totalCost ?? 0);
      }
      return total;
    }, 0);
  }

  private breakdown(pick: (row: HarnessCostRow) => string): BreakdownRow[] {
    const groups = new Map<string, BreakdownRow>();
    for (const row of this.rows()) {
      const label = pick(row) || "—";
      const key = label.replace(/[^a-z0-9]+/gi, "-").toLowerCase();
      const entry =
        groups.get(key) ??
        ({ key, label, cost: 0, currency: row.currency } as BreakdownRow);
      entry.cost += row.totalCost ?? 0;
      groups.set(key, entry);
    }
    return [...groups.values()]
      .sort((left, right) => right.cost - left.cost)
      .slice(0, 5);
  }

  /**
   * @description Resolve a guardrail flag, defaulting to the proposal's safe
   * posture when the host does not supply one.
   * @param {"hardStop"|"askFirst"|"fallback"} flag - the guardrail to read.
   * @returns {boolean} the resolved flag (hardStop and askFirst default on,
   * fallback defaults off).
   * @method
   */
  protected guardrailFlag(flag: "hardStop" | "askFirst" | "fallback"): boolean {
    const guardrails = this.guardrails();
    if (guardrails && typeof guardrails[flag] === "boolean") {
      return guardrails[flag] as boolean;
    }
    return flag !== "fallback";
  }

  protected barWidth(row: BreakdownRow, max: number): number {
    return max > 0 ? Math.max(2, Math.round((row.cost / max) * 100)) : 0;
  }

  protected count(value: number): string {
    return count(value);
  }

  protected money(value: number, currency: string): string {
    return money(value, currency);
  }

  protected ratio(limit: HarnessProviderLimit): number {
    return limit.limit ? limit.used / limit.limit : 0;
  }

  protected pct(limit: HarnessProviderLimit): number {
    return Math.min(100, Math.round(this.ratio(limit) * 100));
  }

  /**
   * @description Export the attributed usage rows as a CSV or JSON download.
   * @summary Writes the same {@link HarnessCostRow} data the attribution view
   * aggregates, so the exported file always matches what the user sees. CSV is
   * one row per model call with a stable header, and every cell is passed
   * through {@link csvCell} so spreadsheet formula injection is neutralized.
   * JSON wraps the rows with the per-currency totals and an export timestamp.
   * No-op outside a browser that supports `Blob`/`URL.createObjectURL` (for
   * example SSR or jsdom).
   * @param {"csv"|"json"} format - target file format.
   * @returns {void}
   * @method
   * @memberOf HarnessCostAttributionPage
   */
  protected exportUsage(format: "csv" | "json"): void {
    const rows = this.rows();
    if (!rows.length) return;
    const stamp = new Date().toISOString().replace(/[:.]/g, "-");
    if (format === "json") {
      const payload = {
        exportedAt: new Date().toISOString(),
        totals: this.totals(),
        rows,
      };
      this.downloadFile(
        `harness-usage-${stamp}.json`,
        "application/json",
        JSON.stringify(payload, null, 2)
      );
      return;
    }
    const header = EXPORT_COLUMNS.join(",");
    const body = rows.map((row) =>
      EXPORT_COLUMNS.map((column) =>
        csvCell((row as unknown as Record<string, unknown>)[column])
      ).join(",")
    );
    this.downloadFile(
      `harness-usage-${stamp}.csv`,
      "text/csv",
      [header, ...body].join("\r\n")
    );
  }

  private downloadFile(filename: string, mime: string, content: string): void {
    if (
      typeof document === "undefined" ||
      typeof URL === "undefined" ||
      typeof URL.createObjectURL !== "function"
    ) {
      return;
    }
    const blob = new Blob([content], { type: `${mime};charset=utf-8` });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = filename;
    anchor.rel = "noopener";
    anchor.style.display = "none";
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    if (typeof URL.revokeObjectURL === "function") {
      setTimeout(() => URL.revokeObjectURL(url), 0);
    }
  }
}
