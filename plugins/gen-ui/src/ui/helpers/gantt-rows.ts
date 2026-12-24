/**
 * @module harness-genui/ui/helpers/gantt-rows
 * @description A `gantt` node as the rows and the scale of the library Gantt.
 * @summary Pure conversion, no Angular. Clock times (`HH:mm`) have no day, so they are placed on one fixed
 * day; a `YYYY-MM-DD` value stays a local calendar day, whose end day the library counts inclusively.
 */
import { detectTimeScale, ganttMisreadDates, ganttSpanExcess, safeScheduleColor, type TimeScale } from "../../shared/genui/schedule-data";
import type { ScheduleTone } from "../components/schedule/theme";

/** Scales of the library Gantt this node uses. */
export type GanttScale = "hour" | "day" | "week" | "month";

/** One task of the library Gantt. */
export interface IGanttTaskRow {
  id: string;
  label: string;
  group: string | null;
  start: Date;
  end: Date;
  /** `0..1`, or `null` when the node gives none. */
  progress: number | null;
  milestone: boolean;
  color: string | null;
  action: string | null;
  hint: string | null;
  /** The authored values, sent with an action. */
  source: { start: string; end: string };
  /** Time format of `start` and `end`. */
  format: TimeScale;
}

/** The tasks of one time format: one library Gantt. */
export interface IGanttChart {
  format: TimeScale;
  scale: GanttScale;
  rows: IGanttTaskRow[];
}

/** An authored instant: the `now` of the node, or of a group with its own axis. */
export interface IGanttNow {
  at: string;
  label: string | null;
  group: string | null;
}

/** An authored axis. */
type Axis = { start: string; end: string };

/** `@worktile/gantt` reads a number of fewer than 13 digits as seconds, so the day is one after 2001-09-09. */
const CLOCK_DAY = [2024, 0, 1] as const;
const MS_PER_DAY = 86_400_000;

/**
 * The palette colour of each event tone, the one `schedule` paints it with in light mode. The library Gantt takes
 * one CSS colour per task, so there is no dark shade.
 */
const TONE_COLORS: Record<ScheduleTone, string> = {
  accent: "var(--color-secondary-light-500)",
  success: "var(--color-success-700)",
  warning: "var(--color-warning-700)",
  danger: "var(--color-error-500)",
  muted: "var(--color-gray-500)",
};

/**
 * A `HH:mm`, `YYYY-MM-DD` or `YYYY-MM-DD HH:mm` value and its format; `null` for any other text and for parts
 * that name no instant (`2026-02-31`, `25:00`). `24:00` is the end of its day.
 */
function parse(value: unknown): { date: Date; format: TimeScale } | null {
  const format = detectTimeScale(value);
  if (!format) return null;
  const text = value as string;
  const date = new Date(...CLOCK_DAY);
  // `setFullYear`: the constructor reads a year below 100 as 1900 and on.
  if (format !== "clock") date.setFullYear(Number(text.slice(0, 4)), Number(text.slice(5, 7)) - 1, Number(text.slice(8, 10)));
  if (format !== "date") date.setHours(Number(text.slice(-5, -3)), Number(text.slice(-2)));
  return { date, format };
}

/** The palette colour of a tone, `null` for any other value (`toString` included). */
function toneColor(tone: unknown): string | null {
  return Object.prototype.hasOwnProperty.call(TONE_COLORS, String(tone)) ? TONE_COLORS[tone as ScheduleTone] : null;
}

/** Calendar days from `start` to `end`, both counted. */
function days(start: Date, end: Date): number {
  // `setUTCFullYear`: `Date.UTC` reads a year below 100 as 1900 and on.
  const utc = (d: Date): number => new Date(0).setUTCFullYear(d.getFullYear(), d.getMonth(), d.getDate());
  return (utc(end) - utc(start)) / MS_PER_DAY + 1;
}

/**
 * @description Scale of an axis.
 * @summary An axis with a time of day on one day is `hour`; otherwise `day` up to 31 days, `week` up to 182
 * and `month` above. An end of `24:00` belongs to the day it closes.
 * @param {string} start - First value of the axis.
 * @param {string} end - Last value of the axis.
 * @return {GanttScale} The scale.
 */
export function ganttScale(start: string, end: string): GanttScale {
  const from = parse(start)?.date;
  const to = parse(end)?.date;
  if (!from || !to) return "day";
  const timed = start.includes(":") && end.includes(":");
  const span = days(from, timed ? new Date(to.getTime() - 1) : to);
  if (timed && span <= 1) return "hour";
  if (span <= 31) return "day";
  return span <= 182 ? "week" : "month";
}

/** The axis from the first start to the last end. */
function extent(axes: Axis[]): Axis | undefined {
  const time = (value: string): number => parse(value)?.date.getTime() ?? Number.NaN;
  const valid = axes.filter((axis) => !Number.isNaN(time(axis.start)) && !Number.isNaN(time(axis.end)));
  if (!valid.length) return undefined;
  return {
    start: valid.reduce((a, b) => (time(b.start) < time(a.start) ? b : a)).start,
    end: valid.reduce((a, b) => (time(b.end) > time(a.end) ? b : a)).end,
  };
}

/**
 * @description Convert the rows of a `gantt` node.
 * @summary A task without a valid start and end of one time format is left out; a milestone without an end ends
 * where it starts. Clock times have no day, so each time format is a chart of its own. The first chart is the
 * main one: the format of the root axis, else of the first task outside a group with its own axis. The scale of
 * a chart comes from what it spans: its tasks together with the root axis (main chart) or with the axes of its
 * groups (any other chart).
 * @param {unknown} node - The validated `gantt` node.
 * @return {{ rows: IGanttTaskRow[], scale: GanttScale, charts: IGanttChart[], nows: IGanttNow[], tooWide: boolean, misread: boolean }} All the tasks,
 * the scale of the main chart, the charts (one empty chart when no task has a valid date), the authored
 * instants, whether the tasks span more than the library can draw and whether a task date is one it misreads
 * (`ganttMisreadDates`).
 */
export function ganttRows(node: unknown): { rows: IGanttTaskRow[]; scale: GanttScale; charts: IGanttChart[]; nows: IGanttNow[]; tooWide: boolean; misread: boolean } {
  const spec = node as { axis?: Axis; rows?: unknown[]; now?: unknown; nowLabel?: unknown };
  const nows: IGanttNow[] = [];
  const addNow = (source: { now?: unknown; nowLabel?: unknown }, group: string | null): void => {
    if (!detectTimeScale(source.now)) return;
    nows.push({ at: String(source.now), label: typeof source.nowLabel === "string" ? source.nowLabel : null, group });
  };
  addNow(spec, null);
  const rows: IGanttTaskRow[] = [];
  const groupAxes: Axis[] = [];
  let rootFormat = detectTimeScale(spec.axis?.start);
  let ownFormat: TimeScale | undefined;
  const add = (raw: unknown, group: string | null, ownAxis: boolean): void => {
    const event = raw as Record<string, unknown>;
    const milestone = event["milestone"] === true;
    const from = event["start"];
    const to = event["end"] ?? (milestone ? from : undefined);
    const first = parse(from);
    const last = parse(to);
    if (!first || !last || first.format !== last.format || last.date < first.date) return;
    if (!ownAxis) ownFormat ??= first.format;
    const progress = event["progress"];
    rows.push({
      id: String(rows.length),
      label: String(event["label"] ?? ""),
      group,
      start: first.date,
      end: last.date,
      progress: typeof progress === "number" && Number.isFinite(progress) ? Math.min(100, Math.max(0, progress)) / 100 : null,
      milestone,
      color: safeScheduleColor(event["color"]) ?? toneColor(event["tone"]),
      action: typeof event["action"] === "string" ? event["action"] : null,
      hint: typeof event["hint"] === "string" ? event["hint"] : null,
      source: { start: String(from), end: String(to) },
      format: first.format,
    });
  };
  for (const row of spec.rows ?? []) {
    const group = row as { group?: string; items?: unknown[]; axis?: Axis };
    if (!group.items) {
      add(row, null, false);
      continue;
    }
    if (group.axis) {
      groupAxes.push(group.axis);
      addNow(row as { now?: unknown; nowLabel?: unknown }, group.group ?? null);
    }
    group.items.forEach((item) => add(item, group.group ?? null, group.axis !== undefined));
  }
  rootFormat ??= ownFormat ?? rows[0]?.format;
  const formats = [...new Set(rows.map((row) => row.format))].sort((a, b) => Number(b === rootFormat) - Number(a === rootFormat));
  const charts = formats.map((format) => {
    const tasks = rows.filter((row) => row.format === format);
    const authored =
      spec.axis && detectTimeScale(spec.axis.start) === format
        ? [spec.axis]
        : format === rootFormat
          ? []
          : groupAxes.filter((axis) => detectTimeScale(axis.start) === format);
    const axis = extent([...authored, ...tasks.map((task) => task.source)])!;
    return { format, scale: ganttScale(axis.start, axis.end), rows: tasks };
  });
  if (!charts.length) {
    charts.push({ format: "date", scale: spec.axis ? ganttScale(spec.axis.start, spec.axis.end) : "day", rows: [] });
  }
  const dates = rows.flatMap((row) => [row.source.start, row.source.end]);
  const tooWide = ganttSpanExcess(dates) !== null;
  const misread = ganttMisreadDates(dates) !== null;
  return { rows, scale: charts[0]!.scale, charts, nows, tooWide, misread };
}
