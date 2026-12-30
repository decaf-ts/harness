import { describe, expect, it } from "vitest";
import { clampFontSize, terminalFontFamily } from "./terminal-font";

describe("terminal font", () => {
  it("C14 the font list always works", () => {
    for (const [chosen, code, first] of [
      ["", "", '"SF Mono"'],
      ["", "var(--code, x), Fira", "var(--code, x)"],
      ['"My, Font"', "ignored", '"My, Font"'],
      ["inherit", "Hack", "Hack"],
      ["monospace", "", '"Symbols Nerd Font Mono"'],
    ]) {
      const list = terminalFontFamily(chosen, code);
      expect(list.startsWith(first)).toBe(true);
      expect(list.split(", ")).toContain("monospace");
      expect(list).toContain('"Symbols Nerd Font Mono"');
    }
    expect([clampFontSize(3), clampFontSize(99), clampFontSize("x")]).toEqual([10, 20, 12]);
  });
});

describe("terminal font cleaning", () => {
  it("keeps only family names of what the settings hold", () => {
    const family = terminalFontFamily('Fira Code, x;} body{display:none, "A\\"', "");
    expect(family).toContain("Fira Code");
    expect(family).not.toMatch(/[;{}\\]/);
  });
});
