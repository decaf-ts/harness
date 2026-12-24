/**
 * @module harness-genui/ui/helpers/chart-view
 * @description What an `echart` node draws: an Apex chart family, a table of its values, or a notice.
 * @summary Pure conversion, no Angular and no chart engine. The node keeps the type name `echart`, which saved
 * conversations hold.
 */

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

/** Result of {@link chartView}. */
export type ChartView =
  | { kind: "chart"; family: ChartFamily; config: Record<string, unknown>; rows: Record<string, unknown>[]; colors?: string[] }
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

function every(colors: (string | undefined)[]): string[] | undefined {
  return colors.length > 0 && colors.every(Boolean) ? (colors as string[]) : undefined;
}

/**
 * @description Convert an `echart` node into what the chart component draws.
 * @summary `data`/`series` win over `option`; a node with only a raw `option` is not drawn. Colours come from
 * `palette`, else from the node when every mark has one, else the kit palette (`colors` absent). A node
 * without a preset is a bar chart.
 * @param {IChartNode} node - The validated node.
 * @param {function(unknown): number} value - Reads an authored value, computed references included.
 * @return {ChartView} The view.
 */
export function chartView(node: IChartNode, value: (raw: unknown) => number): ChartView {
  const data = node.data ?? [];
  const series = node.series ?? [];
  const links = node.links ?? [];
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
      colors: node.palette ?? every(points.map((d) => d.color)),
    };
  }

  const multi = series.length > 0;
  const rows = multi
    ? series.flatMap((s) => s.data.map((d) => ({ x: d.label, y: value(d.value), series: s.label })))
    : data.map((d) => ({ x: d.label, y: value(d.value) }));
  if (!rows.length) return { kind: "empty" };
  return {
    kind: "chart",
    family,
    config: {
      title,
      xField: "x",
      yField: "y",
      ...(multi ? { seriesField: "series" } : {}),
      ...(family === "line" ? { area: preset === "area" } : {}),
    },
    rows,
    colors: node.palette ?? every(multi ? series.map((s) => s.color) : data.map((d) => d.color)),
  };
}
