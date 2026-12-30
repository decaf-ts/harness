import { readFileSync } from "node:fs";
import * as path from "node:path";
import { DEFAULT_PALETTE_SWATCH } from "../../../../src/shared/settings/theme-palettes";
import { describe, it, expect } from "vitest";

const css = readFileSync(path.resolve(__dirname, "../../../../plugins/core/src/ui/styles/tokens.css"), "utf8");
const dark = css.indexOf("\n.dcf-palette-dark {");
const token = (block: string, name: string) =>
  new RegExp(`\\n  --dcf-harness-${name}:\\s*([^;]+);`).exec(block)?.[1];

describe("default palette swatch", () => {
  it.each([
    ["light", css.slice(0, dark)],
    ["dark", css.slice(dark)],
  ] as const)("shows the tokens of the default theme in %s", (mode, block) => {
    expect(DEFAULT_PALETTE_SWATCH[mode]).toEqual({
      bg: token(block, "bg"),
      primary: token(block, "color-primary"),
      success: token(block, "color-success"),
      danger: token(block, "color-danger"),
    });
  });
});
