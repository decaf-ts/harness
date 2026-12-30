/**
 * The conversions of a `gantt` node to the library Gantt, at their boundaries.
 */
import { ganttRows, ganttScale } from "../../../../plugins/gen-ui/src/ui/helpers/gantt-rows";
import { describe, expect, it } from "vitest";

describe("gantt scale", () => {
  it.each([
    ["08:00", "20:00", "hour"],
    ["08:00", "08:00", "hour"],
    ["00:00", "24:00", "hour"],
    ["2026-11-01 08:00", "2026-11-01 20:00", "hour"],
    ["2026-11-01 08:00", "2026-11-02 20:00", "day"],
    ["2026-11-01", "2026-11-01", "day"],
    ["2026-11-01", "2026-11-08", "day"],
    // 31 and 32 days, both ends counted
    ["2026-10-01", "2026-10-31", "day"],
    ["2026-10-01", "2026-11-01", "week"],
    // 182 and 183 days
    ["2026-01-01", "2026-07-01", "week"],
    ["2026-01-01", "2026-07-02", "month"],
  ])("GU23: %s to %s is the %s scale", (start, end, scale) => {
    expect(ganttScale(start, end)).toBe(scale);
  });

  it("GU23: takes the authored axis, else the span of the tasks", () => {
    const rows = [{ label: "a", start: "2026-11-01", end: "2026-11-02" }];
    expect(ganttRows({ rows }).scale).toBe("day");
    expect(ganttRows({ axis: { start: "2026-01-01", end: "2026-12-31" }, rows }).scale).toBe("month");
  });

  const far = (start: string, end: string) => ({ group: "g", axis: { start, end }, items: [{ label: "a", start, end }] });

  it.each([
    ["2026-11-01", "2026-11-08", "1930-01-01", "1930-01-08"],
    ["2026-01-01 08:00", "2026-01-01 18:00", "2027-01-01 08:00", "2027-01-01 18:00"],
  ])("GU23: the axis %s to %s with a group of its own axis at %s spans both", (start, end, from, to) => {
    expect(ganttRows({ axis: { start, end }, rows: [far(from, to)] }).scale).toBe("month");
  });

  it("GU23: a chart that is not the main one spans its group axes and its tasks", () => {
    const { charts } = ganttRows({
      axis: { start: "08:00", end: "18:00" },
      rows: [far("2026-11-01", "2026-11-08"), { label: "b", start: "2027-11-01", end: "2027-11-02" }],
    });
    expect(charts.map((chart) => [chart.format, chart.scale])).toEqual([["date", "month"]]);
  });
});

describe("gantt rows", () => {
  const task = (extra: object) => ({ label: "t", start: "2026-11-01", end: "2026-11-02", ...extra });

  it.each([
    [0, 0],
    [60, 0.6],
    [100, 1],
    [150, 1],
    [undefined, null],
  ])("turns progress %s into %s", (progress, expected) => {
    expect(ganttRows({ rows: [task({ progress })] }).rows[0].progress).toBe(expected);
  });

  it("carries label, group, dates, milestone and colour, and leaves out a task without a date", () => {
    const { rows } = ganttRows({
      rows: [
        { group: "Core", items: [task({ label: "API", color: "#fb923c", action: "open" })] },
        { label: "GA", start: "2026-11-06", milestone: true },
        { label: "broken", start: "soon", end: "later" },
        task({ label: "unsafe", color: "url(javascript:alert(1))" }),
      ],
    });

    expect(rows.map((r) => [r.label, r.group, r.milestone, r.color, r.action])).toEqual([
      ["API", "Core", false, "#fb923c", "open"],
      ["GA", null, true, null, null],
      ["unsafe", null, false, null, null],
    ]);
    expect(rows[0].start).toEqual(new Date(2026, 10, 1));
    expect(rows[1].end).toEqual(rows[1].start);
    expect(ganttRows({ rows: [{ label: "broken", start: "soon", end: "later" }] }).rows).toEqual([]);
  });

  it.each([
    ["2026-02-31", "2026-02-31"],
    ["2026-13-45", "2026-13-46"],
    ["25:00", "26:00"],
    ["08:00", "08:60"],
    ["08:00", "2026-01-02"],
  ])("GU27: %s to %s is not a valid date", (start, end) => {
    expect(ganttRows({ rows: [{ label: "a", start, end }] }).rows).toEqual([]);
  });

  it("GU27: keeps 24:00 as the end of a day", () => {
    expect(ganttRows({ rows: [{ label: "a", start: "08:00", end: "24:00" }] }).rows[0].end).toEqual(new Date(2024, 0, 2));
  });
});

describe("gantt dates the library misreads", () => {
  const rows = (start: string, end = start) => ({ rows: [{ label: "a", start, end }] });

  it.each(["1930-01-01", "1965-01-01", "1966-10-23", "2001-09-17", "2002-01-01", "08:00"])("draws %s", (day) => {
    expect(ganttRows(rows(day)).misread).toBe(false);
  });

  it.each(["1966-10-24", "1967-01-01", "2000-01-01", "2001-09-12", "2001-09-16 08:00"])("does not draw %s", (day) => {
    expect(ganttRows(rows(day)).misread).toBe(true);
  });
});

describe("gantt dates before the year 100", () => {
  const rows = (start: string, end = start) => ({ rows: [{ label: "a", start, end }] });

  it("draws 0100-01-01", () => {
    expect(ganttRows(rows("0100-01-01")).misread).toBe(false);
  });

  it.each([
    ["0099-12-31", "0099-12-31"],
    ["0050-01-01", "0050-01-05"],
    ["0099-12-20", "0100-01-10"],
  ])("does not draw %s to %s", (start, end) => {
    expect(ganttRows(rows(start, end)).misread).toBe(true);
  });

  it("takes the scale of an axis starting before the year 100 from what it spans", () => {
    const tasks = [{ label: "a", start: "0100-01-01", end: "0190-01-01" }];
    expect(ganttRows({ axis: { start: "0099-01-01", end: "0190-01-01" }, rows: tasks }).scale).toBe("month");
  });
});
