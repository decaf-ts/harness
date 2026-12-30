import { describe, expect, it } from "vitest";
import { rowOffset, windowRange } from "./virtual-list";

const keys = (count: number): string[] => Array.from({ length: count }, (_value, index) => `row${index}`);

describe("virtual list", () => {
  it("keeps every row of a short list", () => {
    const rows = keys(3);
    const window = windowRange(rows, new Map(), 30, 0, 600);
    expect(window).toEqual({ start: 0, end: 3, top: 0, bottom: 0, total: 90 });
  });

  it("returns an empty window for an empty list", () => {
    expect(windowRange([], new Map(), 30, 0, 600)).toEqual({ start: 0, end: 0, top: 0, bottom: 0, total: 0 });
  });

  it("draws only the rows around the viewport of a long list", () => {
    const rows = keys(2000);
    const window = windowRange(rows, new Map(), 30, 30_000, 600, 0);
    expect(window.start).toBe(1000);
    expect(window.end).toBe(1020);
    expect(window.top).toBe(30_000);
    expect(window.bottom).toBe(29_400);
    expect(window.total).toBe(60_000);
  });

  it("keeps overscan rows above and below the viewport", () => {
    const rows = keys(100);
    const window = windowRange(rows, new Map(), 10, 500, 100, 20);
    expect(window.start).toBe(48);
    expect(window.end).toBe(62);
  });

  it("uses a measured height over the estimate and an estimate function per row", () => {
    const rows = keys(10);
    const measured = new Map([["row0", 200]]);
    const estimate = (key: string): number => (key.startsWith("row") ? 10 : 0);
    const window = windowRange(rows, measured, estimate, 0, 100, 0);
    expect(window.total).toBe(290);
    expect(window.end).toBe(1);
    expect(window.bottom).toBe(90);
    expect(rowOffset(rows, measured, estimate, 2)).toBe(210);
  });

  it("clamps to the last rows when scrolled past the end", () => {
    const rows = keys(100);
    const window = windowRange(rows, new Map(), 10, 5000, 100, 0);
    expect(window.start).toBe(90);
    expect(window.end).toBe(100);
    expect(window.bottom).toBe(0);
  });
});
