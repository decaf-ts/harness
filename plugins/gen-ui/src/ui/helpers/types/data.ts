import type { GenuiComputedRef, GenuiComputedCell } from './spec'
import type { GenuiNode } from './node'

/**
 * @description Per-column rendering hint for a table
 * @typedef {string} TableCellType
 * @memberOf module:gen-ui
 */
export type TableCellType =
  | "text"
  | "num"
  | "delta"
  | "bar"
  | "badge"
  | "spark"
  | "ring"
  | "index"
  | "group";

/**
 * @description A table cell value
 * @summary A primitive, a computed reference, or a preformatted computed cell.
 * @typedef {string|number|GenuiComputedRef|GenuiComputedCell} GenuiTableCell
 * @memberOf module:gen-ui
 */
export type GenuiTableCell =
  string | number | GenuiComputedRef | GenuiComputedCell;

/**
 * @description Data table with typed columns and optional detail rows
 * @typedef {Object} GenuiTable
 * @property {"table"} type Discriminator.
 * @property {string[]} columns Column headers.
 * @property {GenuiTableCell[][]} rows Body cells.
 * @property {TableCellType[]} [types] Per-column cell type.
 * @property {boolean} [total] Render a total row.
 * @property {boolean} [export] Offer Markdown/CSV export.
 * @property {Array<GenuiNode[]|null>} [details] Expandable detail nodes per row.
 * @property {string} [filter] Filter text.
 * @property {number} [filterColumn] Column the filter applies to.
 * @property {string} [sortField] Field to sort by.
 * @property {boolean} [wrap] Allow cell wrapping.
 * @memberOf module:gen-ui
 */
export interface GenuiTable {
  type: "table";
  columns: string[];
  rows: GenuiTableCell[][];
  types?: TableCellType[];
  total?: boolean;
  export?: boolean;
  details?: (GenuiNode[] | null)[];
  filter?: string;
  filterColumn?: number;
  sortField?: string;
  wrap?: boolean;
}

/**
 * @description One labeled value in a chart
 * @typedef {Object} GenuiChartDatum
 * @property {string} label Category label.
 * @property {number|GenuiComputedRef|null} value Numeric value or computed ref.
 * @property {string} [color] Explicit color override.
 * @memberOf module:gen-ui
 */
export interface GenuiChartDatum {
  label: string;
  value: number | GenuiComputedRef | null;
  color?: string;
}

/**
 * @description Named data series for grouped charts
 * @typedef {Object} GenuiChartSeries
 * @property {string} label Series label.
 * @property {string} [color] Series color.
 * @property {GenuiChartDatum[]} data Series points.
 * @memberOf module:gen-ui
 */
export interface GenuiChartSeries {
  label: string;
  color?: string;
  data: GenuiChartDatum[];
}

/**
 * @description Lightweight chart rendered without an engine bundle
 * @typedef {Object} GenuiChart
 * @property {"chart"} type Discriminator.
 * @property {"bars"|"line"|"donut"} [kind] Chart kind.
 * @property {GenuiChartDatum[]} data Primary data.
 * @property {GenuiChartSeries[]} [series] Additional grouped series.
 * @property {boolean} [horizontal] Horizontal bar orientation.
 * @property {boolean} [stacked] Stack bar series.
 * @property {string[]} [palette] Color palette override.
 * @property {string} [filter] Filter text.
 * @memberOf module:gen-ui
 */
export interface GenuiChart {
  type: "chart";
  kind?: "bars" | "line" | "donut";
  data: GenuiChartDatum[];
  series?: GenuiChartSeries[];
  horizontal?: boolean;
  stacked?: boolean;
  palette?: string[];
  filter?: string;
}

/**
 * @description One expression series in a plot
 * @typedef {Object} GenuiPlotSeries
 * @property {string} expr Sandboxed expression in the sample variable `x`.
 * @property {string} [label] Series label.
 * @property {string} [color] Series color.
 * @property {"line"|"area"|"scatter"} [kind] Render kind.
 * @property {Array<Object>} [params] Interactive parameters; each has `name`,
 * `value`, and optional `min`/`max`/`step`/`animateTo`/`durationMs`/`loop`.
 * @memberOf module:gen-ui
 */
export interface GenuiPlotSeries {
  expr: string;
  label?: string;
  color?: string;
  kind?: "line" | "area" | "scatter";
  params?: {
    name: string;
    value: number;
    min?: number;
    max?: number;
    step?: number;
    animateTo?: number;
    durationMs?: number;
    loop?: boolean;
  }[];
}

/**
 * @description Sampled function plot
 * @typedef {Object} GenuiPlot
 * @property {"plot"} type Discriminator.
 * @property {GenuiPlotSeries[]} series Expression series.
 * @property {number} [xMin] Lower x bound.
 * @property {number} [xMax] Upper x bound.
 * @property {number} [yMin] Lower y bound.
 * @property {number} [yMax] Upper y bound.
 * @property {string} [title] Plot title.
 * @memberOf module:gen-ui
 */
export interface GenuiPlot {
  type: "plot";
  series: GenuiPlotSeries[];
  xMin?: number;
  xMax?: number;
  yMin?: number;
  yMax?: number;
  title?: string;
}

/**
 * @description Progress bar or ring
 * @typedef {Object} GenuiProgress
 * @property {"progress"} type Discriminator.
 * @property {number} value Current value.
 * @property {string} [label] Progress label.
 * @property {string} [valueLabel] Custom value text.
 * @property {"bar"|"ring"} [variant] Presentation.
 * @property {number} [target] Target value for ratio computation.
 * @memberOf module:gen-ui
 */
export interface GenuiProgress {
  type: "progress";
  value: number;
  label?: string;
  valueLabel?: string;
  variant?: "bar" | "ring";
  target?: number;
}

/**
 * @description Key/value summary grid
 * @typedef {Object} GenuiKeyValue
 * @property {"keyvalue"} type Discriminator.
 * @property {Array<Object>} pairs The pairs.
 * @memberOf module:gen-ui
 */
export interface GenuiKeyValue {
  type: "keyvalue";
  pairs: { key: string; value: string }[];
}

/**
 * @description Text diff viewer
 * @typedef {Object} GenuiDiff
 * @property {"diff"} type Discriminator.
 * @property {Array<Object>} diffs
 * Changed hunks; `oldText` is `null` for an addition.
 * @memberOf module:gen-ui
 */
export interface GenuiDiff {
  type: "diff";
  diffs: { path: string; oldText: string | null; newText: string }[];
}

/**
 * @description Collapsible JSON viewer
 * @typedef {Object} GenuiJson
 * @property {"json"} type Discriminator.
 * @property {unknown} value The JSON value to render.
 * @memberOf module:gen-ui
 */
export interface GenuiJson {
  type: "json";
  value: unknown;
}

/**
 * @description One timeline entry
 * @typedef {Object} GenuiTimelineItem
 * @property {string} title Entry title.
 * @property {string} [desc] Entry description.
 * @property {string} [time] Time label.
 * @memberOf module:gen-ui
 */
export interface GenuiTimelineItem {
  title: string;
  desc?: string;
  time?: string;
}

/**
 * @description Vertical timeline
 * @typedef {Object} GenuiTimeline
 * @property {"timeline"} type Discriminator.
 * @property {GenuiTimelineItem[]} items Timeline entries.
 * @memberOf module:gen-ui
 */
export interface GenuiTimeline {
  type: "timeline";
  items: GenuiTimelineItem[];
}

/**
 * @description One file-tree node
 * @typedef {Object} GenuiFileTreeNode
 * @property {string} name Display name.
 * @property {"file"|"dir"} [type] Node kind.
 * @property {GenuiFileTreeNode[]} [children] Child nodes for directories.
 * @memberOf module:gen-ui
 */
export interface GenuiFileTreeNode {
  name: string;
  type?: "file" | "dir";
  children?: GenuiFileTreeNode[];
}

/**
 * @description Hierarchical file tree
 * @typedef {Object} GenuiFileTree
 * @property {"file-tree"} type Discriminator.
 * @property {GenuiFileTreeNode[]} items Root nodes.
 * @memberOf module:gen-ui
 */
export interface GenuiFileTree {
  type: "file-tree";
  items: GenuiFileTreeNode[];
}

/**
 * @description Compact statistic with optional sparkline
 * @typedef {Object} GenuiStat
 * @property {"stat"} type Discriminator.
 * @property {string} label Statistic label.
 * @property {string} value Display value.
 * @property {string} [delta] Change indicator.
 * @property {number[]} [spark] Sparkline values.
 * @property {"hero"} [size] Larger presentation.
 * @memberOf module:gen-ui
 */
export interface GenuiStat {
  type: "stat";
  label: string;
  value: string;
  delta?: string;
  spark?: number[];
  size?: "hero";
}

/**
 * @description Chart preset drawn by the Apex charts; a raw `option` is no longer drawn
 * @typedef {Object} GenuiEChart
 * @property {"echart"} type Discriminator.
 * @property {string} [title] Chart title.
 * @property {number} [height] Render height in pixels.
 * @property {string} [preset] Preset name from {@link ECHART_PRESETS}.
 * @property {GenuiChartDatum[]} [data] Preset data.
 * @property {GenuiChartSeries[]} [series] Preset series.
 * @property {Array<Object>} [links]
 * Graph links for the `graph` preset.
 * @property {string[]} [palette] Palette override.
 * @property {Record<string, unknown>} [option] Raw option; sanitized before use.
 * @memberOf module:gen-ui
 */
export interface GenuiEChart {
  type: "echart";
  title?: string;
  height?: number;
  preset?: string;
  data?: GenuiChartDatum[];
  series?: GenuiChartSeries[];
  links?: { from: string; to: string; value?: number }[];
  palette?: string[];
  option?: Record<string, unknown>;
}
