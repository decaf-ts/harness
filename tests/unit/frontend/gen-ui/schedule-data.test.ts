import "@angular/compiler";
import { detectTimeScale, formatCompactDuration, formatCompactEventRange, formatShortTimestamp, ganttDurationMinutes, generateAxisTicks, inferGanttAxis, parseTimeValue, rangeBounds, repairSchedule, safeScheduleColor, scheduleMinutes, validateSchedule } from "../../../../plugins/gen-ui/src/shared/genui/schedule-data";
import type { GenuiGantt, GenuiSchedule } from "../../../../plugins/gen-ui/src/ui/helpers/types/schedule";
import { describe, it, expect } from "vitest";

describe("detectTimeScale", () => {
  it("detects clock, date and datetime scales", () => {
    expect(detectTimeScale("09:30")).toBe("clock");
    expect(detectTimeScale("24:00")).toBe("clock");
    expect(detectTimeScale("2026-11-03")).toBe("date");
    expect(detectTimeScale("2026-11-03 09:30")).toBe("datetime");
    expect(detectTimeScale("2026-11-03T09:30")).toBe("datetime");
  });

  it("rejects malformed and impossible timestamps", () => {
    expect(detectTimeScale("9:30")).toBeUndefined();
    expect(detectTimeScale("25:00")).toBeUndefined();
    expect(detectTimeScale("2026-02-30")).toBeUndefined();
    expect(detectTimeScale("0000-01-01")).toBeUndefined();
    expect(detectTimeScale(42)).toBeUndefined();
  });
});

describe("time primitives", () => {
  it("converts clock and calendar values into linear coordinates", () => {
    expect(scheduleMinutes("00:00")).toBe(0);
    expect(scheduleMinutes("09:45")).toBe(585);
    expect(scheduleMinutes("24:00")).toBe(1440);

    expect(parseTimeValue("09:45", "clock")).toBe(585);
    const day = parseTimeValue("2026-11-03", "date");
    expect(parseTimeValue("2026-11-04", "date") - day).toBe(1);
    expect(
      parseTimeValue("2026-11-03 09:00", "datetime") -
        parseTimeValue("2026-11-03 08:00", "datetime")
    ).toBe(60);
  });

  it("treats date-scale end days as inclusive", () => {
    const range = { start: "2026-11-01", end: "2026-11-03" };
    expect(rangeBounds(range, "date").span).toBe(3);
    expect(ganttDurationMinutes(range.start, range.end, "date")).toBe(3 * 1440);
    expect(ganttDurationMinutes("09:00", "10:15", "clock")).toBe(75);
  });

  it("formats ticks, short timestamps, ranges and durations", () => {
    expect(formatShortTimestamp("09:30", "clock")).toBe("09:30");
    expect(formatShortTimestamp("2026-11-03", "date")).toBe("11/03");
    expect(formatShortTimestamp("2026-11-03 09:30", "datetime")).toBe(
      "11/03 09:30"
    );

    expect(formatCompactEventRange("09:00", "10:30", "clock")).toBe(
      "09:00–10:30"
    );
    expect(formatCompactEventRange("2026-11-03", "2026-11-04", "date")).toBe(
      "11/03–11/04"
    );
    expect(
      formatCompactEventRange(
        "2026-11-03 23:00",
        "2026-11-04 01:00",
        "datetime"
      )
    ).toBe("23:00–01:00 +1d");
    expect(
      formatCompactEventRange(
        "2026-11-03 09:00",
        "2026-11-03 09:00",
        "datetime",
        true
      )
    ).toBe("11/03 09:00");

    const days = (n: number) => `${n}d`;
    expect(formatCompactDuration(45, "clock", days)).toBe("45m");
    expect(formatCompactDuration(75, "clock", days)).toBe("1h 15m");
    expect(formatCompactDuration(3 * 1440, "date", days)).toBe("3d");
  });
});

describe("generateAxisTicks", () => {
  it("produces inclusive date day-columns whose widths sum to 100%", () => {
    const { ticks, dayColumns } = generateAxisTicks(
      { start: "2026-11-01", end: "2026-11-08" },
      "date"
    );
    expect(dayColumns).toHaveLength(8);
    expect(ticks).toHaveLength(9);
    expect(
      dayColumns?.reduce((sum, column) => sum + column.width, 0)
    ).toBeCloseTo(100, 5);
    expect(dayColumns?.[0]).toMatchObject({ label: "11/01", weekend: true });
  });

  it("emits bounded clock ticks including the axis ends", () => {
    const { ticks, dayColumns } = generateAxisTicks(
      { start: "08:00", end: "12:00" },
      "clock"
    );
    expect(dayColumns).toBeUndefined();
    expect(ticks[0]).toMatchObject({ value: 480, pos: 0, label: "08:00" });
    expect(ticks.at(-1)).toMatchObject({
      value: 720,
      pos: 100,
      label: "12:00",
    });
    expect(ticks.length).toBeGreaterThanOrEqual(3);
  });

  it("caps extreme spans at a two-tick fallback", () => {
    const { ticks, dayColumns } = generateAxisTicks(
      { start: "1900-01-01", end: "2999-12-31" },
      "date"
    );
    expect(ticks).toHaveLength(2);
    expect(ticks[0]).toMatchObject({ pos: 0 });
    expect(ticks[1]).toMatchObject({ pos: 100 });
    expect(dayColumns).toBeUndefined();
  });
});

describe("safeScheduleColor", () => {
  it("accepts literal colours and host tokens", () => {
    for (const value of [
      "#fff",
      "#fb923c",
      "#fb923cff",
      "rgb(1, 2, 3)",
      "rgba(1, 2, 3, 0.5)",
      "hsl(210, 40%, 50%)",
      "var(--dcf-static-harness-400)",
      "var(--dcf-static-harness-400, #5b6ee1)",
    ]) {
      expect(safeScheduleColor(value)).toBe(value);
    }
    expect(safeScheduleColor("  #fb923c  ")).toBe("#fb923c");
  });

  it("rejects unsafe, overlong and non-string values", () => {
    for (const value of [
      "url(javascript:alert(1))",
      "expression(alert(1))",
      "#fb923c; background:url(javascript:alert(1))",
      "javascript:alert(1)",
      "#gggggg",
      `#${"a".repeat(64)}`,
    ]) {
      expect(safeScheduleColor(value)).toBeUndefined();
    }
    for (const value of [
      undefined,
      null,
      42,
      Number.NaN,
      true,
      {},
      [],
      ["#fff"],
    ]) {
      expect(safeScheduleColor(value)).toBeUndefined();
    }
  });
});

describe("inferGanttAxis", () => {
  it("infers a snapped clock axis and a date axis from grouped rows", () => {
    expect(
      inferGanttAxis([{ label: "Task", start: "09:10", end: "11:40" }])
    ).toEqual({
      range: { start: "09:00", end: "12:00" },
      scale: "clock",
    });
    expect(
      inferGanttAxis([
        {
          group: "Core",
          items: [{ label: "A", start: "2026-11-02", end: "2026-11-04" }],
        },
        { label: "B", start: "2026-11-03", end: "2026-11-06" },
      ])
    ).toEqual({
      range: { start: "2026-11-02", end: "2026-11-06" },
      scale: "date",
    });
  });

  it("returns undefined when no item yields a usable range", () => {
    expect(inferGanttAxis([])).toBeUndefined();
    expect(inferGanttAxis([{ label: "no times" }])).toBeUndefined();
  });
});

describe("repairSchedule — schedule", () => {
  const raw = {
    type: "schedule",
    title: "  Timetable  ",
    view: "timeline",
    axis: { start: "08:00", end: "12:00" },
    rows: [
      {
        group: " Monday ",
        items: [
          {
            label: " Lab ",
            start: "09:00",
            end: "10:00",
            hint: "Room 204",
            tone: "accent",
            color: "#fb923c",
            action: "open",
          },
          { label: "Broken", start: "11:00", end: "13:00" },
          { label: "", start: "09:00", end: "10:00" },
          {
            label: "Bad color",
            start: "09:30",
            end: "09:45",
            color: "url(javascript:alert(1))",
          },
        ],
      },
      { label: "Review", start: "08:00", end: "08:30", tone: "warning" },
      { label: "Out of axis", start: "13:00", end: "14:00" },
    ],
  };

  it("trims labels, drops invalid/out-of-axis events and keeps valid metadata", () => {
    const repaired = repairSchedule(raw) as GenuiSchedule;
    expect(repaired.type).toBe("schedule");
    expect(repaired.title).toBe("Timetable");
    expect(repaired.view).toBe("timeline");
    expect(repaired.axis).toEqual({ start: "08:00", end: "12:00" });
    expect(repaired.rows).toHaveLength(2);

    const group = repaired.rows[0] as Extract<
      GenuiSchedule["rows"][number],
      { group: string }
    >;
    expect(group.group).toBe("Monday");
    expect(group.items).toHaveLength(2);
    expect(group.items[0]).toMatchObject({
      label: "Lab",
      start: "09:00",
      end: "10:00",
      hint: "Room 204",
      tone: "accent",
      color: "#fb923c",
      action: "open",
    });
    expect(group.items[1]?.label).toBe("Bad color");
    expect(group.items[1]?.color).toBeUndefined();
    expect(repaired.rows[1]).toMatchObject({
      label: "Review",
      tone: "warning",
    });
  });

  it("rejects a schedule without a valid clock axis or with non-array rows", () => {
    expect(repairSchedule({ type: "schedule", rows: [] })).toBeNull();
    expect(
      repairSchedule({
        type: "schedule",
        axis: { start: "13:00", end: "12:00" },
        rows: [],
      })
    ).toBeNull();
    expect(
      repairSchedule({
        type: "schedule",
        axis: { start: "08:00", end: "12:00" },
        rows: "nope",
      })
    ).toBeNull();
  });
});

describe("repairSchedule — gantt", () => {
  it("repairs an explicit date axis with progress, milestones and now", () => {
    const repaired = repairSchedule({
      type: "gantt",
      axis: { start: "2026-11-01", end: "2026-11-08" },
      now: "2026-11-03",
      nowLabel: " Today ",
      rows: [
        {
          label: "Build",
          start: "2026-11-01",
          end: "2026-11-04",
          progress: 55.55,
          tone: "success",
        },
        {
          label: "Ship",
          start: "2026-11-06",
          end: "2026-11-06",
          milestone: true,
        },
        { label: "Outside", start: "2026-11-20", end: "2026-11-21" },
      ],
    }) as GenuiGantt;

    expect(repaired.type).toBe("gantt");
    expect(repaired.axis).toEqual({ start: "2026-11-01", end: "2026-11-08" });
    expect(repaired.now).toBe("2026-11-03");
    expect(repaired.nowLabel).toBe("Today");
    expect(repaired.rows).toHaveLength(2);
    expect(repaired.rows[0]).toMatchObject({ label: "Build", progress: 55.6 });
    expect(repaired.rows[1]).toMatchObject({ label: "Ship", milestone: true });
  });

  it("infers the axis when absent and preserves a per-group axis", () => {
    const inferred = repairSchedule({
      type: "gantt",
      rows: [{ label: "Task", start: "09:10", end: "11:40" }],
    }) as GenuiGantt;
    expect(inferred.axis).toBeUndefined();
    expect(inferred.rows).toHaveLength(1);

    const custom = repairSchedule({
      type: "gantt",
      rows: [
        {
          group: "Nightly",
          axis: { start: "22:00", end: "24:00" },
          now: "23:00",
          items: [{ label: "Run", start: "22:30", end: "24:00", progress: 30 }],
        },
      ],
    }) as GenuiGantt;
    const group = custom.rows[0] as Extract<
      GenuiGantt["rows"][number],
      { group: string }
    >;
    expect(group.axis).toEqual({ start: "22:00", end: "24:00" });
    expect(group.now).toBe("23:00");
    expect(group.items[0]).toMatchObject({ label: "Run", progress: 30 });
  });
});

describe("repairSchedule robustness", () => {
  it("repairs or rejects object-shaped malformed payloads without throwing", () => {
    const cases: unknown[] = [
      {},
      { type: "schedule" },
      { type: "schedule", axis: { start: "08:00", end: "12:00" }, rows: null },
      {
        type: "schedule",
        axis: { start: "08:00", end: "12:00" },
        rows: [null, 5, "x"],
      },
      { type: "gantt" },
      { type: "gantt", rows: [{ group: 5, items: "x" }, null] },
      { type: "gantt", rows: [{ label: "", start: "nope", end: "nope" }] },
      { type: "schedule", axis: { start: "09:00", end: "08:00" }, rows: [{}] },
    ];
    for (const value of cases) {
      expect(() => repairSchedule(value)).not.toThrow();
    }
    // Rows that are not arrays are rejected outright.
    expect(
      repairSchedule({
        type: "schedule",
        axis: { start: "08:00", end: "12:00" },
        rows: null,
      })
    ).toBeNull();
  });
});

describe("validateSchedule", () => {
  it("reports clock, label, colour and axis-fit errors without throwing", () => {
    const errors: string[] = [];
    expect(() =>
      validateSchedule(
        {
          type: "schedule",
          axis: { start: "08:00", end: "12:00" },
          rows: [
            { label: "", start: "09:00", end: "10:00" },
            { label: "Outside", start: "13:00", end: "14:00" },
            { label: "Reversed", start: "11:00", end: "10:00" },
            {
              label: "Color",
              start: "09:00",
              end: "10:00",
              color: "expression(alert(1))",
            },
          ],
        },
        "node",
        errors
      )
    ).not.toThrow();

    expect(errors).toEqual(
      expect.arrayContaining([
        "node.rows[0].label must be a non-empty string",
        "node.rows[1] must fit within axis.start and axis.end",
        "node.rows[2].end must be after start on the same day",
        "node.rows[3].color must be a literal colour or host token",
      ])
    );
  });

  it("validates gantt progress, mixed formats and now placement", () => {
    const errors: string[] = [];
    validateSchedule(
      {
        type: "gantt",
        axis: { start: "2026-11-01", end: "2026-11-08" },
        now: "2026-11-20",
        rows: [
          {
            label: "Bad progress",
            start: "2026-11-01",
            end: "2026-11-02",
            progress: 120,
          },
          { label: "Mixed", start: "09:00", end: "2026-11-02" },
          { label: "Milestone", start: "2026-11-06", milestone: true },
        ],
      },
      "node",
      errors
    );

    expect(errors).toEqual(
      expect.arrayContaining([
        "node.rows[0].progress must be a number between 0 and 100",
        "node.rows[1].start and node.rows[1].end must use the same time format",
        "node.now must fit within axis.start and axis.end",
      ])
    );
    expect(errors.some((error) => error.includes("Milestone"))).toBe(false);
  });
});
