import { describe, expect, it } from "vitest";
import { THEME_PALETTES } from "@decaf-ts/harness/shared";
import { terminalColors } from "./terminal-colors";

const HEX = /^#[0-9a-f]{6}([0-9a-f]{2})?$/;

const TOKENS: Record<string, string> = {
  "--dcf-harness-bg": "#181819",
  "--dcf-harness-fg": "#f4f5f6",
  "--dcf-harness-color-term-selection-dark": "rgb(77 141 255 / 0.3)",
};
const read = (name: string): string => TOKENS[name] ?? "#123456";

describe("terminal colours", () => {
  it("C13 a palette gives the terminal colours", () => {
    for (const { id, dark, light } of THEME_PALETTES.filter((p) => p.id !== "harness")) {
      for (const mode of [true, false]) {
        const palette = mode ? dark : light;
        const colors = terminalColors({ theme: id, preset: "harness", dark: mode, read });
        expect(Object.values(colors).every((value) => HEX.test(value))).toBe(true);
        expect(Object.keys(colors)).toHaveLength(22);
        expect(colors["black"]).toBe(palette.bg);
        expect(colors["white"]).toBe(palette.muted);
        expect(colors["brightWhite"]).toBe(palette.text);
        expect(colors["brightBlack"]).not.toBe(palette.bg);
        expect(colors["selectionBackground"]).toBe(`${palette.accent}${mode ? "4d" : "40"}`);
      }
    }
    const defaults = terminalColors({ theme: "app", preset: "harness", dark: true, read });
    expect(Object.values(defaults).every((value) => HEX.test(value))).toBe(true);
    expect(defaults["selectionBackground"]).toBe("#4d8dff4d");
    expect(defaults["black"]).toBe(defaults["background"]);
    const chosen = terminalColors({ theme: "harness", preset: "github", dark: false, read });
    expect(chosen["background"]).toBe("#f5f5f5");
    const followed = terminalColors({ theme: "app", preset: "github", dark: false, read });
    expect(followed["background"]).toBe("#ffffff");
  });
});
