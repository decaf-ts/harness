/**
 * @module tests/unit/frontend/harness-ui/chat-rows-contrast.test
 * @description Guards the WCAG AA (4.5:1) contrast of the text of the cards of the tool and skill rows.
 * @summary The cards sit on `--dcf-harness-bg-1` (the chip on `bg-2`), and the diff lines on a 16% tint
 * of the added and removed colours over `bg-1`. Both palettes are computed from the tokens.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, it, expect } from "vitest";

const TOKENS = readFileSync(resolve(__dirname, "../../../../plugins/core/src/ui/styles/tokens.css"), "utf8").replace(
  /\/\*[\s\S]*?\*\//g,
  ""
);

type Palette = Record<string, string>;
const light: Palette = {};
const darkOverrides: Palette = {};
for (const [, selector, body] of TOKENS.matchAll(/([^{}]+)\{([^}]*)\}/g)) {
  const target = selector.includes("dark") ? darkOverrides : light;
  for (const [, name, value] of body.matchAll(/--dcf-harness-([\w-]+):\s*([^;]+);/g)) target[name] = value.trim();
}
const palettes = { light, dark: { ...light, ...darkOverrides } };

/** sRGB channels (0 to 1) of a hex or neutral oklch token, following `var()` aliases. */
function channels(palette: Palette, name: string): number[] {
  const value = palette[name];
  const alias = /^var\(--dcf-harness-([\w-]+)\)$/.exec(value ?? "");
  if (alias) return channels(palette, alias[1]);
  const hex = /^#([0-9a-f]{6})$/i.exec(value ?? "");
  if (hex) return [0, 2, 4].map((at) => parseInt(hex[1].slice(at, at + 2), 16) / 255);
  const oklch = /^oklch\(([\d.]+) ([\d.]+) [\d.]+\)$/.exec(value ?? "");
  if (oklch && Number(oklch[2]) < 0.02) {
    const linear = Number(oklch[1]) ** 3;
    const srgb = linear <= 0.0031308 ? linear * 12.92 : 1.055 * linear ** (1 / 2.4) - 0.055;
    return [srgb, srgb, srgb];
  }
  throw new Error(`unsupported colour token ${name}: ${value}`);
}

function luminance(rgb: number[]): number {
  const [r, g, b] = rgb.map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: number[], b: number[]): number {
  const [high, low] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (high + 0.05) / (low + 0.05);
}

describe("tool and skill card text contrast", () => {
  it("keeps every text colour at 4.5:1 or better on the card and on the diff tints", () => {
    const low: string[] = [];
    for (const [mode, palette] of Object.entries(palettes)) {
      const check = (label: string, text: string, surface: number[]) => {
        const ratio = contrast(channels(palette, text), surface);
        if (ratio < 4.5) low.push(`${mode} ${text} on ${label}: ${ratio.toFixed(2)}`);
      };
      const card = channels(palette, "bg-1");
      for (const text of ["fg", "fg-muted", "color-text-danger", "color-text-success"]) check("bg-1", text, card);
      check("bg-2", "fg", channels(palette, "bg-2"));
      for (const tint of ["color-status-ready", "color-danger"]) {
        check(`16% ${tint}`, "fg", channels(palette, tint).map((c, i) => c * 0.16 + card[i] * 0.84));
      }
    }
    expect(low).toEqual([]);
  });
});
