import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import * as path from "node:path";
import { describe, it, expect, beforeAll } from "vitest";

const squash = (text: string): string => text.replace(/["'\s]/g, "");

describe("the open list of a library select", () => {
  let rules: { selector: string; declarations: Record<string, string>; layered: boolean }[];

  beforeAll(() => {
    const css = execFileSync(process.execPath, [path.join(__dirname, "compile-global-styles.mjs")], {
      encoding: "utf8",
      maxBuffer: 32 * 1024 * 1024,
    });
    const postcss = createRequire(import.meta.url)("postcss");
    rules = [];
    postcss.parse(css).walkRules(/listbox/, (rule: any) => {
      rules.push({
        selector: squash(rule.selector),
        declarations: Object.fromEntries(rule.nodes.map((node: any) => [node.prop, node.value])),
        // Outside the layers it wins over the utilities of the library.
        layered: rule.parent.type === "atrule",
      });
    });
  });

  it("is never narrower than its field, grows with its options and has a ceiling", () => {
    const [rule] = rules.filter(({ selector }) => selector.startsWith("ngx-decaf-select"));
    expect(rule).toMatchObject({
      layered: false,
      declarations: { width: "max-content", "min-width": "100%", "max-width": "max(100%, 24rem)" },
    });
  });

  it("grows to the left in a settings row, whose control is at the right edge", () => {
    const [rule] = rules.filter(({ selector }) => selector.startsWith("[data-testid=settings-item]"));
    expect(rule.declarations).toEqual({ right: "0", left: "auto" });
  });
});
