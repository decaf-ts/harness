import { describe, expect, it } from "vitest";
import { rowLinks } from "./terminal-links";

describe("terminal links", () => {
  it("opens a wrapped address whole, without the final dot or comma", () => {
    const rows = [
      { text: "see https://a.test/lo", isWrapped: false },
      { text: "ng/path, then", isWrapped: true },
      { text: "(https://b.test/x).", isWrapped: false },
    ];
    const line = (index: number) => {
      const row = rows[index];
      return row && { isWrapped: row.isWrapped, translateToString: () => row.text };
    };
    for (const row of [1, 2]) {
      expect(rowLinks(line, row)).toEqual([
        { text: "https://a.test/long/path", range: { start: { x: 5, y: 1 }, end: { x: 7, y: 2 } } },
      ]);
    }
    expect(rowLinks(line, 3).map((link) => link.text)).toEqual(["https://b.test/x"]);
  });
});
