import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import * as path from "node:path";
import { describe, it, expect, beforeAll } from "vitest";

interface Rule {
  media: string;
  value: string;
}

describe("the base text size in the stylesheet of the application", () => {
  let rules: Rule[];

  beforeAll(() => {
    const css = execFileSync(process.execPath, [path.join(__dirname, "compile-global-styles.mjs")], {
      encoding: "utf8",
      maxBuffer: 32 * 1024 * 1024,
    });
    const postcss = createRequire(import.meta.url)("postcss");
    rules = [];
    postcss.parse(css).walkDecls("--dcf-font-size", (decl: any) => {
      const media: string[] = [];
      for (let node = decl.parent; node && node.type !== "root"; node = node.parent) {
        // A layered declaration loses to every one outside the layers.
        if (node.type === "atrule" && node.name === "layer") return;
        if (node.type === "atrule") media.push(node.params);
        else expect(node.selector).toBe(":root");
      }
      rules.push({ media: media.join(" and "), value: decl.value });
    });
  });

  /** Pixels of the last declaration that holds, with the variables the settings wrote on `<html>`. */
  const size = (width: number, inline: Record<string, number> = {}, coarse = false): number => {
    const value = rules
      .filter(
        ({ media }) =>
          (!media.includes("coarse") || coarse) && width >= Number(/min-width: ?([\d.]+)px/.exec(media)?.[1] ?? 0)
      )
      .at(-1)!.value;
    const rems = value
      .replace(/var\((--[\w-]+), ?([\d.]+)rem\)/g, (_, name: string, fallback: string) => `${inline[name] ?? fallback}rem`)
      .match(/[\d.]+(?=rem)/g)!
      .map(Number);
    return Math.max(...rems) * 16;
  };
  const both = { "--dcf-font-size-narrow": 12 / 16, "--dcf-font-size-wide": 20 / 16 };

  it("is 14px, and 16px from 1400px on or with a finger, while the settings are the defaults", () => {
    expect([size(1399), size(1400), size(800, {}, true), size(1400, {}, true)]).toEqual([14, 16, 16, 16]);
  });

  it("takes each setting only in its own range of widths", () => {
    expect([size(1399, both), size(1400, both)]).toEqual([12, 20]);
    expect(size(1400, { "--dcf-font-size-narrow": 12 / 16 })).toBe(16);
    expect(size(1399, { "--dcf-font-size-wide": 20 / 16 })).toBe(14);
  });

  it("never goes under 16px with a finger", () => {
    const small = { "--dcf-font-size-narrow": 12 / 16, "--dcf-font-size-wide": 12 / 16 };
    expect([size(1399, small, true), size(1400, small, true), size(1400, both, true)]).toEqual([16, 16, 20]);
  });
});
