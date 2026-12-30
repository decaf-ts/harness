/**
 * @module harness-usage/ui/helpers/charts
 * @description Rows of the two charts of the attribution screen.
 * @summary One list for each currency: two of them never go in one chart.
 */
import type { HarnessCostRow } from "@decaf-ts/harness-core/ui/common";
import { dayOf } from "./period";

/** How the spend is grouped in time. */
export type SpendScope = "day" | "month" | "quarter";

/** One point: `label` is the day, month or quarter and `project` the series of the chart by project. */
export interface SpendPoint {
  readonly label: string;
  readonly project?: string;
  cost: number;
}

/** Points of one currency, in the order of time. */
export interface SpendChart {
  readonly currency: string;
  readonly points: readonly SpendPoint[];
}

/** Sorting key and label of the bucket of a date. */
function bucketOf(date: Date, scope: SpendScope, locale?: string): [string, string] {
  const year = date.getFullYear();
  if (scope === "quarter") {
    const quarter = Math.floor(date.getMonth() / 3) + 1;
    return [`${year}-Q${quarter}`, `Q${quarter} ${year}`];
  }
  if (scope === "month")
    return [dayOf(date).slice(0, 7), date.toLocaleDateString(locale || undefined, { month: "short", year: "numeric" })];
  // ponytail: no year in the label, so the same day of two years would be one point. The host reads 92 days.
  return [dayOf(date), date.toLocaleDateString(locale || undefined, { month: "short", day: "numeric" })];
}

/**
 * @description Spend of each currency in time
 * @param {readonly HarnessCostRow[]} rows - the calls; one without a real date is left out.
 * @param {SpendScope} scope - the grouping.
 * @param {boolean} [byProject] - one point for each project of each bucket, instead of one for the bucket.
 * @param {string} [locale] - language of the date labels, like `en` or `pt`; the environment's when absent.
 * @return {SpendChart[]} one chart for each currency, by its code.
 * @function spendCharts
 */
export function spendCharts(
  rows: readonly HarnessCostRow[],
  scope: SpendScope,
  byProject = false,
  locale?: string
): SpendChart[] {
  const currencies = new Map<string, Map<string, SpendPoint>>();
  for (const row of rows) {
    const date = new Date(row.createdAt);
    if (Number.isNaN(date.getTime())) continue;
    const currency = (row.currency || "USD").toUpperCase();
    const points = currencies.get(currency) ?? new Map<string, SpendPoint>();
    const [bucket, label] = bucketOf(date, scope, locale);
    const project = byProject ? row.projectId || "—" : undefined;
    const key = `${bucket} ${project ?? ""}`;
    const point = points.get(key) ?? { label, ...(project && { project }), cost: 0 };
    point.cost += row.totalCost ?? 0;
    points.set(key, point);
    currencies.set(currency, points);
  }
  return [...currencies]
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([currency, points]) => ({
      currency,
      points: [...points]
        .sort(([left], [right]) => left.localeCompare(right))
        // The chart writes the number as it is: without this, 0.1 + 0.2 shows all its digits.
        .map(([, point]) => ({ ...point, cost: Number(point.cost.toFixed(6)) })),
    }));
}
