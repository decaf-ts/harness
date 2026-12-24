/**
 * @module harness-genui/ui/helpers/gantt-rows
 * @description A `gantt` node as the rows and the scale of the library Gantt.
 * @summary Pure conversion, no Angular. Clock times (`HH:mm`) have no day, so they are placed on one fixed
 * day; a `YYYY-MM-DD` value stays a local calendar day, whose end day the library counts inclusively.
 */
import { safeScheduleColor } from "../../shared/genui/schedule-data";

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
}

/** `@worktile/gantt` reads a number of fewer than 13 digits as seconds, so the day is one after 2001-09-09. */
const CLOCK_DAY = [2024, 0, 1] as const;
const TIME_RE = /^(?:(\d{4})-(\d{2})-(\d{2}))?(?:(?:^|[ T])(\d{2}):(\d{2}))?$/;
const MS_PER_DAY = 86_400_000;

function parse(value: unknown): Date | null {
  const m = typeof value === "string" ? TIME_RE.exec(value) : null;
  if (!m || (m[1] === undefined && m[4] === undefined)) return null;
  const [year, month, day] = m[1] === undefined ? CLOCK_DAY : [Number(m[1]), Number(m[2]) - 1, Number(m[3])];
  return new Date(year, month, day, Number(m[4] ?? 0), Number(m[5] ?? 0));
}

/** Calendar days from `start` to `end`, both counted. */
function days(start: Date, end: Date): number {
  const utc = (d: Date): number => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate());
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
  const from = parse(start);
  const to = parse(end);
  if (!from || !to) return "day";
  const timed = start.includes(":") && end.includes(":");
  const span = days(from, timed ? new Date(to.getTime() - 1) : to);
  if (timed && span <= 1) return "hour";
  if (span <= 31) return "day";
  return span <= 182 ? "week" : "month";
}

/**
 * @description Convert the rows of a `gantt` node.
 * @summary A task without a readable start is left out; a milestone without an end ends where it starts.
 * @param {unknown} node - The validated `gantt` node.
 * @return {{ rows: IGanttTaskRow[], scale: GanttScale }} The tasks, empty when none has a valid date, and the
 * scale of the authored axis, else of the tasks.
 */
export function ganttRows(node: unknown): { rows: IGanttTaskRow[]; scale: GanttScale } {
  const spec = node as { axis?: { start: string; end: string }; rows?: unknown[] };
  const rows: IGanttTaskRow[] = [];
  const add = (raw: unknown, group: string | null): void => {
    const event = raw as Record<string, unknown>;
    const milestone = event["milestone"] === true;
    const from = event["start"];
    const to = event["end"] ?? (milestone ? from : undefined);
    const start = parse(from);
    const end = parse(to);
    if (!start || !end || end < start) return;
    const progress = event["progress"];
    rows.push({
      id: String(rows.length),
      label: String(event["label"] ?? ""),
      group,
      start,
      end,
      progress: typeof progress === "number" && Number.isFinite(progress) ? Math.min(100, Math.max(0, progress)) / 100 : null,
      milestone,
      color: safeScheduleColor(event["color"]) ?? null,
      action: typeof event["action"] === "string" ? event["action"] : null,
      hint: typeof event["hint"] === "string" ? event["hint"] : null,
      source: { start: String(from), end: String(to) },
    });
  };
  for (const row of spec.rows ?? []) {
    const group = row as { group?: string; items?: unknown[] };
    if (group.items) group.items.forEach((item) => add(item, group.group ?? null));
    else add(row, null);
  }
  let axis = spec.axis;
  if (!axis && rows.length) {
    const first = rows.reduce((a, b) => (b.start < a.start ? b : a));
    const last = rows.reduce((a, b) => (b.end > a.end ? b : a));
    axis = { start: first.source.start, end: last.source.end };
  }
  return { rows, scale: axis ? ganttScale(axis.start, axis.end) : "day" };
}
