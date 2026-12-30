/**
 * @module harness-genui/ui/helpers/chart-view
 * @description What an `echart` node draws: an Apex chart family, a table of its values, or a notice.
 * @summary Pure conversion, no Angular and no chart engine. The node keeps the type name `echart`, which saved
 * conversations hold.
 */
import { GENUI_LIMITS } from "../../shared/genui/runtime/limits";

/** Apex chart family of `@decaf-ts/for-angular/charts` used for a preset. */
export type ChartFamily = "bar" | "line" | "pie" | "radar" | "radial" | "scatter" | "funnel" | "heatmap" | "treemap";

/** Column of the values table; the component translates it. */
export type ChartColumn = "series" | "label" | "value" | "from" | "to";

/** Loose view of a validated `echart` node. */
export interface IChartNode {
  preset?: string;
  title?: string;
  height?: number;
  data?: IChartDatum[];
  series?: { label: string; color?: string; data: IChartDatum[] }[];
  links?: { from: string; to: string; value?: number }[];
  palette?: string[];
  option?: unknown;
}

/** One authored point; `value` may be a computed reference. */
export interface IChartDatum {
  label: string;
  value: unknown;
  color?: string;
}

/** One mark of a spec colour the Apex chart cannot paint, listed under it. */
export interface IChartKey {
  label: string;
  value: number;
  color: string;
}

/**
 * The series colours of the library, which it does not export: its own token chains (`CHART_LIGHT_SERIES_TOKENS`,
 * `CHART_DARK_SERIES_TOKENS`), used where a spec colours only some marks.
 */
export const KIT_SERIES = {
  light: ["primary-shade", "secondary-shade", "tertiary-shade", "danger-shade", "medium-shade"].map(
    (name) => `var(--dcf-color-${name}, var(--dcf-color-${name.replace("-shade", "")}))`
  ),
  dark: ["primary", "secondary", "tertiary", "danger", "warning"].map(
    (name) => `var(--dcf-color-${name}, var(--dcf-color-${name}-shade))`
  ),
} as const;

/**
 * The colours of the series after the fifth, where the kit starts again. The tokens change with the palette; checked with
 * the ones before them for contrast (3:1) and for colour blindness, on the light and the dark card.
 */
const MORE_SERIES = [
  "var(--dcf-harness-color-status-ready)",
  "var(--dcf-harness-color-term-magenta)",
  "var(--dcf-harness-color-status-in-review)",
] as const;

/**
 * @description One category for each label, repeated ones included.
 * @summary The library draws one mark by category and series and keeps the last row of a repeated one. A
 * repeated label takes trailing spaces, which no rendered text, accessible name or copy keeps.
 * @param {string[]} labels - The labels as sent, in order.
 * @return {string[]} The same labels, all different.
 */
export function distinctLabels(labels: string[]): string[] {
  const taken = new Set<string>();
  return labels.map((label) => {
    let key = String(label);
    while (taken.has(key)) key += " ";
    taken.add(key);
    return key;
  });
}

/**
 * @description The colour of each mark when a spec colours some of them.
 * @param {Array<string|undefined>} colors - The colour the spec gives each mark, in order.
 * @param {string[]} kit - The series colours of the kit, taken by a mark without one.
 * @return {string[]|undefined} One colour by mark; `undefined` when the spec gives none.
 */
export function markColors(colors: (string | undefined)[], kit: readonly string[]): string[] | undefined {
  return colors.some(Boolean) ? colors.map((color, index) => color || (kit[index % kit.length] as string)) : undefined;
}

/**
 * @description Paint a single-series bar chart mark by mark.
 * @summary The library colours by series, so each category becomes a series of its own and the columns are
 * stacked, which keeps one full column per category.
 * @param {Array<Object>} rows - Rows of the chart.
 * @param {string} field - The category field of the rows.
 * @param {Array<string|undefined>} colors - The colour the spec gives each row.
 * @param {string[]} kit - The series colours of the kit.
 * @return {Object|undefined} What to add to the configuration and the colours; `undefined` when the spec gives none.
 */
export function paintRows(
  rows: Record<string, unknown>[],
  field: string,
  colors: (string | undefined)[],
  kit: readonly string[]
): { config: Record<string, unknown>; colors: string[] } | undefined {
  if (!colors.some(Boolean)) return undefined;
  // One series per category, in the order the categories first appear.
  const byCategory = new Map(rows.map((row, index) => [String(row[field]), colors[index]]));
  return {
    config: { seriesField: field, stack: true, legend: false },
    colors: markColors([...byCategory.values()], kit) as string[],
  };
}

/** One row of a chart of several series; a series without the category has no value there. */
export interface ISeriesRow {
  label: string;
  value: number | null;
  series: string;
}

/**
 * @description One list of categories for series that do not all have the same ones.
 * @summary A category goes before the next one of its own series that is already placed, else after the previous one, so
 * Q1, Q3 and Q1, Q2, Q3 give Q1, Q2, Q3.
 * @param {string[][]} lists - The categories of each series, in order, with none repeated inside a series.
 * @return {string[]} Every category once.
 */
function mergeCategories(lists: string[][]): string[] {
  const merged: string[] = [];
  for (const list of lists) {
    list.forEach((label, index) => {
      if (merged.includes(label)) return;
      const next = list.slice(index + 1).find((later) => merged.includes(later));
      if (next !== undefined) merged.splice(merged.indexOf(next), 0, label);
      else if (index > 0) merged.splice(merged.indexOf(list[index - 1]!) + 1, 0, label);
      else merged.push(label);
    });
  }
  return merged;
}

/**
 * @description The rows and colours of the `series` of a `chart` node.
 * @summary Every series has a row for every category, so that the library keeps the order of both. The colour of a series
 * wins over the one of its place in `palette`, which wins over the kit. A point with a gap at both sides has no line, and
 * the library draws no marker: `lone` lists them.
 * @param {unknown} series - The series as written.
 * @param {unknown} palette - The palette as written.
 * @param {function(unknown): number|null} value - Reads an authored value, computed references included.
 * @param {string[]} kit - The series colours of the kit in the current scheme.
 * @param {function(string): boolean} keep - Whether a category stays after the filter of the chart.
 * @return {Object} The rows, how many series they have, the colours, `undefined` for those of the kit, and the points alone.
 */
export function seriesRows(
  series: unknown,
  palette: unknown,
  value: (raw: unknown) => number | null,
  kit: readonly string[],
  keep: (label: string) => boolean
): { rows: ISeriesRow[]; count: number; colors: string[] | undefined; lone: IChartKey[] } {
  const drawn = records<{ label?: string; color?: string; data?: unknown }>(series).slice(0, GENUI_LIMITS.maxPlotSeries);
  const names = distinctLabels(drawn.map((entry) => entry.label ?? ""));
  const points = drawn.map((entry) => 
    datums(entry.data)
      .slice(0, GENUI_LIMITS.maxChartPoints)
      .filter((datum) => keep(datum.label))
  );
  const labels = points.map((data) => distinctLabels(data.map((datum) => datum.label)));
  const values = points.map((data, index) => new Map(data.map((datum, at) => [labels[index]![at], value(datum.value)])));
  const categories = mergeCategories(labels);
  const listed: string[] = Array.isArray(palette) ? palette : [];
  const colorsOf = [...kit, ...MORE_SERIES];
  const colors =
    markColors(drawn.map((entry, index) => entry.color ?? listed[index % listed.length]), colorsOf) ??
    (names.length > kit.length ? colorsOf.slice(0, names.length) : undefined);
  const read = (index: number, at: number): number | null => values[index]!.get(categories[at] ?? "") ?? null;
  return {
    rows: names.flatMap((name, index) => categories.map((label, at) => ({ label, value: read(index, at), series: name }))),
    count: names.length,
    colors,
    lone: names.flatMap((name, index) =>
      categories.flatMap((label, at) => {
        const own = read(index, at);
        if (own === null || read(index, at - 1) !== null || read(index, at + 1) !== null) return [];
        return [{ label: `${name.trim()} · ${label.trim()}`, value: own, color: (colors ?? colorsOf)[index]! }];
      })
    ),
  };
}

/** Result of {@link chartView}. */
export type ChartView =
  | {
      kind: "chart";
      family: ChartFamily;
      config: Record<string, unknown>;
      rows: Record<string, unknown>[];
      colors?: string[];
      keys?: IChartKey[];
    }
  | { kind: "table"; columns: ChartColumn[]; rows: string[][] }
  | { kind: "unsupported" }
  | { kind: "empty" };

/** Apex family of each preset. A preset absent here (`sankey`, `graph`, `wordCloud`) is shown as a table. */
const FAMILIES: Record<string, ChartFamily> = {
  bar: "bar",
  line: "line",
  area: "line",
  bigline: "line",
  pie: "pie",
  radar: "radar",
  gauge: "radial",
  scatter: "scatter",
  funnel: "funnel",
  heatmap: "heatmap",
  treemap: "treemap",
};

/** Families with one mark per row: they read the first series when the node has no `data`, and colour by row. */
const BY_NAME: ReadonlySet<ChartFamily> = new Set<ChartFamily>(["pie", "radial", "funnel", "treemap"]);

/** The object entries of a list; none when it is no list. */
function records<T>(list: unknown): T[] {
  return Array.isArray(list) ? list.filter((entry): entry is T => entry !== null && typeof entry === "object") : [];
}

/** The points of a list, one without a label taking an empty one. */
function datums(list: unknown): IChartDatum[] {
  return records<IChartDatum>(list).map((d) => ({ ...d, label: d.label ?? "" }));
}

/**
 * @description Convert an `echart` node into what the chart component draws.
 * @summary `data`/`series` win over `option`; a node with only a raw `option` is not drawn. Colours come from
 * `palette`, else from the node, a mark without one taking the kit colour of its place, else the kit palette
 * (`colors` absent). A single-series bar chart is painted column by column ({@link paintRows}); the colours a
 * line, or a bar chart of several series, gives by datum are listed in `keys`, as the library paints by series.
 * A node without a preset is a bar chart. Every datum is a mark of its own ({@link distinctLabels}); one without
 * a label has an empty one.
 * @param {IChartNode} node - The validated node.
 * @param {function(unknown): number} value - Reads an authored value, computed references included.
 * @param {string[]} [kit] - The series colours of the kit in the current scheme.
 * @return {ChartView} The view.
 */
export function chartView(
  node: IChartNode,
  value: (raw: unknown) => number,
  kit: readonly string[] = KIT_SERIES.light
): ChartView {
  // The browser draws the fence as written: an entry that is no object, or a series without `data`, draws nothing.
  const data = datums(node.data);
  const series = records<NonNullable<IChartNode["series"]>[number]>(node.series).map((s) => ({
    ...s,
    data: datums(s.data),
  }));
  const links = records<NonNullable<IChartNode["links"]>[number]>(node.links);
  if (!data.length && !series.length && !links.length) {
    return { kind: node.option === undefined ? "empty" : "unsupported" };
  }
  const preset = node.preset ?? "bar";
  const family = Object.hasOwn(FAMILIES, preset) ? FAMILIES[preset] : undefined;
  const text = (raw: unknown): string => (raw === undefined ? "" : String(value(raw)));

  if (family === undefined) {
    if (links.length) {
      return { kind: "table", columns: ["from", "to", "value"], rows: links.map((l) => [l.from, l.to, text(l.value)]) };
    }
    return series.length
      ? {
          kind: "table",
          columns: ["series", "label", "value"],
          rows: series.flatMap((s) => s.data.map((d) => [s.label, d.label, text(d.value)])),
        }
      : { kind: "table", columns: ["label", "value"], rows: data.map((d) => [d.label, text(d.value)]) };
  }

  const title = node.title;
  if (BY_NAME.has(family)) {
    const points = data.length ? data : (series[0]?.data ?? []);
    if (!points.length) return { kind: "empty" };
    const shape = family === "pie" ? { donut: false } : family === "radial" ? { semi: true } : {};
    return {
      kind: "chart",
      family,
      config: { title, nameField: "name", valueField: "value", ...shape },
      rows: points.map((d) => ({ name: d.label, value: value(d.value) })),
      colors: node.palette ?? markColors(points.map((d) => d.color), kit),
    };
  }

  const multi = series.length > 0;
  // A scatter draws every row by itself, and a padded number would no longer sit on its numeric axis.
  const categories = (points: IChartDatum[]): string[] => {
    const labels = points.map((d) => d.label);
    return family === "scatter" ? labels : distinctLabels(labels);
  };
  const names = distinctLabels(series.map((s) => s.label));
  const rows = multi
    ? series.flatMap((s, index) => {
        const x = categories(s.data);
        return s.data.map((d, i) => ({ x: x[i], y: value(d.value), series: names[index] }));
      })
    : categories(data).map((x, i) => ({ x, y: value(data[i]!.value) }));
  if (!rows.length) return { kind: "empty" };
  const config: Record<string, unknown> = {
    title,
    xField: "x",
    yField: "y",
    ...(multi ? { seriesField: "series" } : {}),
    ...(family === "line" ? { area: preset === "area" } : {}),
  };
  const chart = { kind: "chart" as const, family, rows };
  if (node.palette) return { ...chart, config, colors: node.palette };
  const marks = multi
    ? series.flatMap((s) => s.data.map((d) => ({ label: `${s.label} · ${d.label}`, value: value(d.value), color: d.color })))
    : data.map((d) => ({ label: d.label, value: value(d.value), color: d.color }));
  const seriesColors = multi ? markColors(series.map((s) => s.color), kit) : undefined;
  if (family === "bar" && !multi) {
    const painted = paintRows(rows, "x", data.map((d) => d.color), kit);
    return painted ? { ...chart, config: { ...config, ...painted.config }, colors: painted.colors } : { ...chart, config };
  }
  const keys =
    family === "bar" || family === "line" ? marks.filter((mark): mark is IChartKey => Boolean(mark.color)) : [];
  return { ...chart, config, colors: seriesColors, ...(keys.length ? { keys } : {}) };
}
