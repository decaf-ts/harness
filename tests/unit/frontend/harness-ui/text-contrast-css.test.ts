import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, it, expect } from "vitest";

const ROOT = resolve(__dirname, "../../../..");
/** Below this a text is close to its background; WCAG AA (4.5) is a separate goal. */
const MIN_CONTRAST = 2;

type Palette = Record<string, string>;

const css = readFileSync(join(ROOT, "plugins/core/src/ui/styles/tokens.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
const light: Palette = {};
const darkOverrides: Palette = {};
for (const [, selector, body] of css.matchAll(/([^{}]+)\{([^}]*)\}/g)) {
  const target = selector.includes("dark") ? darkOverrides : light;
  for (const [, name, value] of body.matchAll(/--dcf-harness-([\w-]+):\s*([^;]+);/g)) target[name] = value.trim();
}
const palettes = { light, dark: { ...light, ...darkOverrides } };

/** Relative luminance of a token, or null when its value is not a plain opaque colour. */
function luminance(palette: Palette, name: string): number | null {
  const value = palette[name] ?? "";
  const alias = /^var\(--dcf-harness-([\w-]+)\)$/.exec(value);
  if (alias) return luminance(palette, alias[1]);
  if (/^#[0-9a-f]{6}$/i.test(value)) {
    const [r, g, b] = [1, 3, 5].map((at) => {
      const channel = parseInt(value.slice(at, at + 2), 16) / 255;
      return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  }
  // The neutral oklch tokens have almost no chroma, so their luminance is the cube of the lightness.
  const oklch = /^oklch\(([\d.]+) ([\d.]+) [\d.]+\)$/.exec(value);
  return oklch && Number(oklch[2]) < 0.02 ? Number(oklch[1]) ** 3 : null;
}

function contrast(palette: Palette, text: string, background: string): number | null {
  if (text === background) return 1;
  const [a, b] = [luminance(palette, text), luminance(palette, background)];
  return a === null || b === null ? null : (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

const UTILITY = /(?:^|[\s'"`])((?:[a-z-]+:)*)(bg|text)-\[var\(--dcf-harness-([\w-]+)\)\]/g;

/** Class strings of one source whose own text and background tokens are too close, per palette. */
function closePairs(source: string): string[] {
  return source.split("\n").flatMap((line) => {
    const found = Array.from(line.matchAll(UTILITY), ([, variant, kind, token]) => ({ variant, kind, token }));
    return found
      .filter(({ kind }) => kind === "bg")
      .flatMap((bg) => {
        const own = found.filter(({ kind, variant }) => kind === "text" && variant === bg.variant);
        const texts = own.length ? own : found.filter(({ kind, variant }) => kind === "text" && !variant);
        return texts.flatMap((text) =>
          Object.entries(palettes).flatMap(([name, palette]) => {
            const ratio = contrast(palette, text.token, bg.token);
            return ratio !== null && ratio < MIN_CONTRAST
              ? [`${name}: ${bg.variant}text ${text.token} on ${bg.token} = ${ratio.toFixed(2)}`]
              : [];
          })
        );
      });
  });
}

const themes = ["src/ui", "src/frontend/src", "plugins"].flatMap((dir) =>
  (readdirSync(join(ROOT, dir), { recursive: true }) as string[])
    .filter((file) => /(?:^|\/)theme\.ts$/.test(file) && !file.includes("node_modules"))
    .map((file) => join(dir, file))
);

describe("theme text and background colours", () => {
  it("reads the token palettes", () => {
    expect(themes.length).toBeGreaterThan(50);
    expect(closePairs("'bg-[var(--dcf-harness-fg)] text-[var(--dcf-harness-fg)]'")).toHaveLength(2);
    expect(closePairs("'bg-[var(--dcf-harness-color-danger)] text-[var(--dcf-harness-color-text-danger)]'")).toHaveLength(2);
    expect(closePairs("'bg-[var(--dcf-harness-bg-2)] text-[var(--dcf-harness-fg)]'")).toEqual([]);
  });

  it("never pair a text with a background of nearly the same colour", () => {
    const found = themes.flatMap((file) =>
      closePairs(readFileSync(join(ROOT, file), "utf8")).map((pair) => `${file}: ${pair}`)
    );
    expect(found).toEqual([]);
  });

  it("never cover the page with the opaque text colour", () => {
    const found = themes.filter((file) =>
      /\binset-0\b[^'"`\n]*\sbg-\[var\(--dcf-harness-fg\)\]/.test(readFileSync(join(ROOT, file), "utf8"))
    );
    expect(found).toEqual([]);
  });
});

describe("settings row of a plugin that is off", () => {
  const theme = readFileSync(join(ROOT, "plugins/core/src/ui/components/settings/item/theme.ts"), "utf8");

  it("fades no text and keeps label and helper at WCAG AA on the card surfaces", () => {
    expect(theme).not.toMatch(/opacity-/);
    for (const slot of ["offLabel", "helper"]) {
      const token = new RegExp(`\\b${slot}: "[^"]*text-\\[var\\(--dcf-harness-([\\w-]+)\\)\\]`).exec(theme)?.[1] ?? "";
      for (const palette of Object.values(palettes))
        for (const surface of ["card-background", "color-bg-elevated"])
          expect(contrast(palette, token, surface), `${slot} on ${surface}`).toBeGreaterThanOrEqual(4.5);
    }
  });
});
