/**
 * @module tests/unit/frontend/harness-ui/success-text-contrast.test
 * @description Guards the WCAG AA (4.5:1) contrast of success-coloured status text in both palettes.
 * @summary BUG-22-12-2026-30 measured the light-palette success text on
 * `--dcf-harness-color-success` (#16a34a) at 3.16:1 (tool status "Succeeded") and 2.89:1
 * (approval chip "Approved"), and the composer `background.success` white-on-success at
 * 3.30:1 light / 1.74:1 dark. Success-coloured text must use a dedicated text token that
 * passes AA against the harness text surfaces, and the composer success background must pair
 * the success fill with a passing ink in each palette.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, it, expect } from "vitest";

const ROOT = resolve(__dirname, "../../../..");
const TOKENS = readFileSync(resolve(ROOT, "plugins/core/src/ui/styles/tokens.css"), "utf8").replace(
  /\/\*[\s\S]*?\*\//g,
  ""
);
const MESSAGE_THEME = readFileSync(
  resolve(ROOT, "plugins/chat/src/ui/components/message/theme.ts"),
  "utf8"
);
const APPROVAL_THEME = readFileSync(
  resolve(ROOT, "src/ui/agent/components/chat-approval/theme.ts"),
  "utf8"
);
const COMPOSER_THEME = readFileSync(
  resolve(ROOT, "plugins/chat/src/ui/components/composer/theme.ts"),
  "utf8"
);

type Palette = Record<string, string>;

const light: Palette = {};
const darkOverrides: Palette = {};
for (const [, selector, body] of TOKENS.matchAll(/([^{}]+)\{([^}]*)\}/g)) {
  const target = selector.includes("dark") ? darkOverrides : light;
  for (const [, name, value] of body.matchAll(/--dcf-harness-([\w-]+):\s*([^;]+);/g)) {
    target[name] = value.trim();
  }
}
const palettes: Record<"light" | "dark", Palette> = {
  light,
  dark: { ...light, ...darkOverrides },
};

/** Relative luminance of a plain opaque token value (hex or neutral oklch). */
function luminance(value: string, depth = 0): number {
  if (depth > 10) throw new Error(`token chain too deep: ${value}`);
  const alias = /^var\(--dcf-harness-([\w-]+)\)$/.exec(value);
  if (alias) throw new Error(`unresolved alias ${value}`);
  const hex = /^#([0-9a-f]{6})$/i.exec(value);
  if (hex) {
    const channels = [0, 2, 4].map((at) => {
      const c = parseInt(hex[1].slice(at, at + 2), 16) / 255;
      return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
  }
  const oklch = /^oklch\(([\d.]+) ([\d.]+) [\d.]+\)$/.exec(value);
  if (oklch && Number(oklch[2]) < 0.02) return Number(oklch[1]) ** 3;
  throw new Error(`unsupported colour value ${value}`);
}

function token(palette: "light" | "dark", name: string): number {
  const value = palettes[palette][name];
  if (value === undefined) throw new Error(`token --dcf-harness-${name} not found`);
  return luminance(value);
}

function contrast(a: number, b: number): number {
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

function expectAA(label: string, ratio: number): void {
  if (ratio < 4.5) {
    throw new Error(`${label} contrast ${ratio.toFixed(2)}:1 is below 4.5:1`);
  }
}

const WHITE = luminance("#ffffff");

describe("success-coloured text contrast", () => {
  it("defines a success text token at 4.5:1 or better on the harness surfaces in both palettes", () => {
    for (const palette of ["light", "dark"] as const) {
      const text = token(palette, "color-text-success");
      for (const surface of ["bg", "bg-2"]) {
        expectAA(
          `${palette} text-success on ${surface}`,
          contrast(text, token(palette, surface))
        );
      }
    }
  });

  it("uses the success text token for the measured status slots", () => {
    expect(MESSAGE_THEME).toMatch(
      /succeeded:\s*'text-\[var\(--dcf-harness-color-text-success\)\]'/
    );
    expect(APPROVAL_THEME).toMatch(
      /approved:\s*'bg-\[var\(--dcf-harness-bg-2\)\] text-\[var\(--dcf-harness-color-text-success\)\]'/
    );
    for (const palette of ["light", "dark"] as const) {
      expectAA(
        `${palette} approval chip`,
        contrast(token(palette, "color-text-success"), token(palette, "bg-2"))
      );
    }
  });

  it("pairs the composer success background with an ink at 4.5:1 or better in both palettes", () => {
    const slot = /success:\s*'([^']+)'/.exec(
      COMPOSER_THEME.slice(COMPOSER_THEME.indexOf("background:"))
    );
    if (!slot) throw new Error("composer background.success slot not found");
    const classes = slot[1].split(/\s+/).filter(Boolean);
    const bgToken = /^bg-\[var\(--dcf-harness-([\w-]+)\)\]$/.exec(
      classes.find((c) => c.startsWith("bg-")) ?? ""
    );
    if (!bgToken) throw new Error(`success background has no harness fill: ${slot[1]}`);

    const ink = (palette: "light" | "dark"): number => {
      const darkClass = palette === "dark"
        ? classes.find((c) => c.startsWith("dark:text-"))
        : undefined;
      const textClass = (darkClass ?? classes.find((c) => c.startsWith("text-")) ?? "")
        .replace(/^dark:/, "");
      if (textClass === "text-white") return WHITE;
      const textToken = /^text-\[var\(--dcf-harness-([\w-]+)\)\]$/.exec(textClass);
      if (!textToken) throw new Error(`success foreground is not a known token: ${slot[1]}`);
      return token(palette, textToken[1]);
    };

    for (const palette of ["light", "dark"] as const) {
      expectAA(
        `${palette} composer success foreground`,
        contrast(ink(palette), token(palette, bgToken[1]))
      );
    }
  });

  it("offers no composer background whose ink was calculated for another fill", () => {
    const background = COMPOSER_THEME.slice(COMPOSER_THEME.indexOf("background:"));
    for (const name of ["secondary", "warning", "info", "medium"]) {
      expect(background, name).not.toMatch(new RegExp(`\\b${name}:\\s*'`));
    }
  });
});
