import "reflect-metadata";
import { countGenuiNodes } from "../../../../plugins/gen-ui/src/shared/genui/guard/count";
import { repairGenuiSpec } from "../../../../plugins/gen-ui/src/shared/genui/guard/repair-node";
import { isRenderableProcess, processGenuiSpec } from "../../../../plugins/gen-ui/src/shared/genui/guard/process";
import { validateGenuiSpec } from "../../../../plugins/gen-ui/src/shared/genui/guard/validate";
import { GENUI_LIMITS } from "../../../../plugins/gen-ui/src/shared/genui/runtime/limits";

const text = (content: string) => ({ type: "text", content });

function depthOf(value: unknown): number {
  if (Array.isArray(value)) {
    return value.reduce<number>((max, entry) => Math.max(max, depthOf(entry)), 0);
  }
  if (typeof value !== "object" || value === null) return 0;
  const record = value as Record<string, unknown>;
  const children = Array.isArray(record.items) ? record.items : Array.isArray(record.tabs) ? record.tabs : [];
  return 1 + children.reduce<number>((max, entry) => Math.max(max, depthOf(entry)), 0);
}

import { resolveFence } from "../../../../plugins/gen-ui/src/shared/fence-resolve";
import { describe, expect, it } from "vitest";
describe("gen-ui guard: valid and repaired specs", () => {
  it("keeps a valid spec and reports matching declared/rendered counts", () => {
    const processed = processGenuiSpec({
      title: "Summary",
      items: [text("hello"), { type: "stat", label: "Users", value: "10" }],
    });

    expect(processed.errors).toEqual([]);
    expect(processed.spec).not.toBeNull();
    expect(processed.spec?.title).toBe("Summary");
    expect(processed.declaredNativeCount).toBe(2);
    expect(processed.renderedNativeCount).toBe(2);
    expect(processed.renderedCount).toBe(2);
    expect(processed.renderedTotalCount).toBe(2);
    expect(isRenderableProcess(processed)).toBe(true);
    expect(validateGenuiSpec(processed.spec).ok).toBe(true);
  });

  it("repairs a bare component root into a one-item spec", () => {
    const repaired = repairGenuiSpec({
      type: "callout",
      tone: "info",
      title: "Heads up",
      content: "body",
    });

    expect(repaired).not.toBeNull();
    expect(repaired?.items).toHaveLength(1);
    expect((repaired?.items[0] as { type: string }).type).toBe("callout");
  });

  it("drops nodes with missing required fields and keeps the rest", () => {
    const processed = processGenuiSpec({
      items: [
        { type: "text" },
        { type: "table", columns: ["a"] },
        { type: "button" },
        text("kept"),
      ],
    });

    expect(processed.spec?.items).toHaveLength(1);
    expect((processed.spec?.items[0] as { content: string }).content).toBe("kept");
    expect(processed.errors.some((error) => error.includes("repair dropped"))).toBe(true);
    expect(processed.declaredNativeCount).toBe(4);
    expect(processed.renderedNativeCount).toBe(1);
  });

  it("rejects an unknown component type", () => {
    const processed = processGenuiSpec({
      items: [text("ok"), { type: "definitely-not-a-component" }],
    });

    expect(processed.errors.some((error) => error.includes("unknown type 'definitely-not-a-component'"))).toBe(true);
    expect(processed.spec?.items).toHaveLength(1);
    expect(isRenderableProcess(processed)).toBe(false);
  });

  it("pads the cell types to one per column and degrades unknown ones to text", () => {
    const processed = processGenuiSpec({
      items: [
        {
          type: "table",
          columns: ["a", "b", "c", "d", "e"],
          rows: [["1", 2, 3, 4, 5]],
          types: ["num", "nope", "delta"],
        },
      ],
    });

    const table = processed.spec?.items[0] as { types?: string[] };
    expect(table.types).toEqual(["num", "text", "delta", "text", "text"]);
  });

  it("normalizes component field aliases before repair", () => {
    const processed = processGenuiSpec({
      items: [
        { type: "callout", body: "aliased body" },
        { type: "table", headers: ["a"], data: [["1"]] },
      ],
    });

    const callout = processed.spec?.items[0] as { content?: string; body?: string };
    expect(callout.content).toBe("aliased body");
    expect(callout.body).toBeUndefined();
    expect(processed.warnings.some((warning) => warning.kind === "alias" && warning.field === "body")).toBe(true);

    const table = processed.spec?.items[1] as { columns?: string[]; rows?: unknown[][] };
    expect(table.columns).toEqual(["a"]);
    expect(table.rows).toEqual([["1"]]);
  });
});

describe("gen-ui guard: diagram kind default", () => {
  const diagram = (kind?: string) => ({
    type: "diagram",
    ...(kind === undefined ? {} : { kind }),
    nodes: [{ id: "start", label: "Start" }],
  });

  it("defaults an omitted diagram kind to flowchart through repair and validation", () => {
    const raw = { items: [diagram()] };

    expect(validateGenuiSpec(raw).ok).toBe(true);

    const processed = processGenuiSpec(raw);
    expect(processed.errors).toEqual([]);
    expect(processed.spec?.items).toHaveLength(1);
    expect((processed.spec?.items[0] as { kind?: string }).kind).toBe("flowchart");
    expect(validateGenuiSpec(processed.spec).ok).toBe(true);

    const repaired = repairGenuiSpec(diagram());
    expect(repaired?.items[0]).toMatchObject({ type: "diagram", kind: "flowchart" });
  });

  it("still rejects a diagram with a present but invalid kind", () => {
    const raw = { items: [diagram("definitely-not-a-diagram-kind")] };

    const validation = validateGenuiSpec(raw);
    expect(validation.ok).toBe(false);
    expect(validation.errors.some((error) => error.includes("kind must be one of"))).toBe(true);

    const processed = processGenuiSpec(raw);
    expect(processed.spec?.items).toHaveLength(0);
    expect(processed.errors.some((error) => error.startsWith("repair dropped"))).toBe(true);
  });
});

describe("gen-ui guard: resource limits", () => {
  it("caps total nodes at maxNodes and flags the tail cut as renderable", () => {
    const items = Array.from({ length: GENUI_LIMITS.maxNodes + 50 }, (_, index) => text(`n${index}`));
    const processed = processGenuiSpec({ items });

    expect(processed.spec?.items).toHaveLength(GENUI_LIMITS.maxNodes);
    expect(processed.declaredNativeCount).toBe(GENUI_LIMITS.maxNodes + 1);
    expect(processed.renderedNativeCount).toBe(GENUI_LIMITS.maxNodes);
    expect(processed.errors.some((error) => error.startsWith("spec exceeds "))).toBe(true);
    expect(isRenderableProcess(processed)).toBe(true);
  });

  it("caps nesting depth at maxDepth", () => {
    let node: Record<string, unknown> = text("leaf");
    for (let index = 0; index < GENUI_LIMITS.maxDepth + 4; index++) {
      node = { type: "row", items: [node] };
    }
    const processed = processGenuiSpec({ items: [node] });

    expect(processed.errors.some((error) => error.includes(`exceeds max depth ${GENUI_LIMITS.maxDepth}`))).toBe(true);
    expect(depthOf(processed.spec?.items)).toBeLessThanOrEqual(GENUI_LIMITS.maxDepth + 1);
  });

  it("truncates oversized strings", () => {
    const processed = processGenuiSpec({ items: [text("x".repeat(GENUI_LIMITS.maxString + 100))] });
    expect((processed.spec?.items[0] as { content: string }).content).toHaveLength(GENUI_LIMITS.maxString);
  });

  it("caps table rows and columns", () => {
    const processed = processGenuiSpec({
      items: [
        {
          type: "table",
          columns: Array.from({ length: GENUI_LIMITS.maxTableCols + 5 }, (_, index) => `c${index}`),
          rows: Array.from({ length: GENUI_LIMITS.maxTableRows + 20 }, () => ["v"]),
        },
      ],
    });
    const table = processed.spec?.items[0] as { columns: string[]; rows: unknown[][] };
    expect(table.columns).toHaveLength(GENUI_LIMITS.maxTableCols);
    expect(table.rows).toHaveLength(GENUI_LIMITS.maxTableRows);
  });

  it("caps chart data points per series", () => {
    const processed = processGenuiSpec({
      items: [
        {
          type: "chart",
          kind: "bars",
          data: Array.from({ length: GENUI_LIMITS.maxChartPoints + 15 }, (_, index) => ({
            label: `p${index}`,
            value: index,
          })),
        },
      ],
    });
    const chart = processed.spec?.items[0] as { data: Array<{ label: string; value: number }> };
    expect(chart.data).toHaveLength(GENUI_LIMITS.maxChartPoints);
  });

  it("counts rendered nodes with the shared traversal", () => {
    const spec = repairGenuiSpec({
      items: [
        { type: "row", items: [text("a"), text("b")] },
        { type: "tabs", tabs: [{ label: "T", items: [text("c")] }] },
      ],
    });
    expect(countGenuiNodes(spec)).toBe(5);
  });
});

describe("the span of a gantt", () => {
  const errors = (spec: object) => resolveFence(JSON.stringify(spec), { settled: true }).processed?.errors ?? [];
  const tasks = (start: string, end: string) => ({ type: "gantt", rows: [{ label: "a", start, end }] });

  it.each([
    tasks("1926-01-01", "2026-01-01"),
    tasks("08:00", "20:00"),
  ])("accepts up to 100 years, inclusive: %j", (spec) => {
    expect(errors(spec)).toEqual([]);
  });

  it.each([
    tasks("1926-01-01", "2026-01-02"),
    tasks("0226-01-01 08:00", "2026-01-05 08:00"),
    { type: "gantt", axis: { start: "0226-01-01", end: "2026-12-31" }, rows: [{ label: "a", start: "2026-01-01", end: "2026-01-05" }] },
    {
      type: "gantt",
      rows: [
        { label: "a", start: "2026-01-01", end: "2026-01-05" },
        { group: "g", axis: { start: "1800-01-01", end: "1800-02-01" }, items: [{ label: "b", start: "1800-01-01", end: "1800-01-02" }] },
      ],
    },
  ])("refuses more and says why: %j", (spec) => {
    expect(errors(spec)).toEqual([expect.stringMatching(/^items\[0\] spans more than 100 years \(\d{4}-\d\d-\d\d to \d{4}-\d\d-\d\d\)/)]);
  });
});

describe("gantt dates the library misreads", () => {
  const spec = (start: string, end = start) => ({ items: [{ type: "gantt", rows: [{ label: "a", start, end }] }] });

  it.each(["1930-01-01", "1965-01-01", "1966-10-23", "2001-09-17", "2002-01-01"])("accepts %s", (day) => {
    expect(validateGenuiSpec(spec(day)).errors).toEqual([]);
  });

  it.each(["1966-10-24", "1967-01-01", "2000-01-01", "2001-09-12", "2001-09-16"])("refuses %s, naming it", (day) => {
    const named = day.slice(0, 10);
    expect(validateGenuiSpec(spec(day)).errors).toEqual([
      expect.stringMatching(new RegExp(`^items\\[0\\] has dates the chart cannot draw \\(${named} to ${named}\\).*use a table`)),
    ]);
  });
});

describe("gantt dates the library misreads, with a time of day", () => {
  it("refuses them too", () => {
    const rows = [{ label: "a", start: "2000-01-01 08:00", end: "2000-01-01 09:00" }];
    expect(validateGenuiSpec({ items: [{ type: "gantt", rows }] }).errors).toEqual([expect.stringContaining("cannot draw (2000-01-01 to 2000-01-01)")]);
  });
});

describe("gantt dates before the year 100", () => {
  const spec = (start: string, end = start) => ({ items: [{ type: "gantt", rows: [{ label: "a", start, end }] }] });

  it("accepts 0100-01-01", () => {
    expect(validateGenuiSpec(spec("0100-01-01")).errors).toEqual([]);
  });

  it.each([
    ["0099-12-31", "0099-12-31"],
    ["0050-01-01", "0050-01-05"],
    ["0099-12-20", "0100-01-10"],
    ["0099-12-31 08:00", "0099-12-31 09:00"],
  ])("refuses %s to %s, only for that reason", (start, end) => {
    const first = start.slice(0, 10);
    expect(validateGenuiSpec(spec(start, end)).errors).toEqual([
      expect.stringMatching(new RegExp(`^items\\[0\\] has dates the chart cannot draw \\(${first} to .*before 0100-01-01.*use a table`)),
    ]);
  });
});

describe("table empty cells", () => {
  it("accepts a null cell as an empty cell and keeps the cells after it in place", () => {
    const processed = processGenuiSpec({
      items: [{ type: "table", columns: ["Name", "Empty", "Amount"], rows: [["a", "", 10], ["b", null, ""], ["c", "", 20]], total: true }],
    });
    expect(processed.errors).toEqual([]);
    const table = processed.spec?.items[0] as { rows: unknown[][] };
    expect(table.rows).toEqual([["a", "", 10], ["b", "", ""], ["c", "", 20]]);
  });

  it("still refuses a cell that is neither text, a finite number, a computed ref nor null", () => {
    const processed = processGenuiSpec({ items: [{ type: "table", columns: ["a"], rows: [["x", { bad: true }]] }] });
    expect(processed.errors).toEqual(["items[0].rows[0][1] must be a string, finite number or null"]);
  });
});
