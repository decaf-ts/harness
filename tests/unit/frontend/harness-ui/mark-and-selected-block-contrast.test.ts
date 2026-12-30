/**
 * @module tests/unit/frontend/harness-ui/mark-and-selected-block-contrast.test
 * @description Guards the WCAG AA (4.5:1) contrast of white initials on the project mark
 * tones and of the selected workflow block kind label in both palettes.
 * @summary BUG-22-12-2026-19 measured the white initials on `bg-error-500` (3.44:1) and
 * `bg-warning-500` (3.18:1) in dark, and the muted kind label of the selected workflow block
 * (4.09:1 on the selected tint). Background RGB values come from the live computed styles of
 * the compiled Tailwind theme in the running app; the text colours are white or the
 * `--dcf-harness-color-primary-contrast` token read from `tokens.css`.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, it, expect } from "vitest";

const ROOT = resolve(__dirname, "../../../..");
const PROJECTS_THEME = readFileSync(
  resolve(ROOT, "plugins/projects/src/ui/components/harness-projects-page/theme.ts"),
  "utf8"
);
const WORKFLOW_THEME = readFileSync(
  resolve(ROOT, "plugins/studio-workflows/src/ui/components/harness-workflow-canvas/theme.ts"),
  "utf8"
);
const TOKENS = readFileSync(
  resolve(ROOT, "plugins/core/src/ui/styles/tokens.css"),
  "utf8"
);

type Rgb = [number, number, number];

/** Measured RGB of the semantic mark backgrounds per palette (compiled Tailwind utilities). */
const MARK_BG: Record<"light" | "dark", Record<string, Rgb>> = {
  light: {
    "bg-primary-600": [23, 23, 23],
    "bg-success-600": [15, 130, 58],
    "bg-success-700": [7, 89, 37],
    "bg-warning-600": [156, 50, 34],
    "bg-error-600": [126, 0, 4],
    "bg-gray-600": [74, 85, 101],
    "bg-gray-500": [106, 114, 130],
  },
  dark: {
    "bg-primary-500": [221, 222, 223],
    "bg-success-600": [58, 179, 102],
    "bg-success-700": [37, 124, 69],
    "bg-warning-600": [193, 79, 54],
    "bg-error-600": [202, 57, 40],
    "bg-gray-600": [74, 85, 101],
    "bg-gray-500": [106, 114, 130],
  },
};

/** Selected workflow block background measured live in dark mode (canvas frame + primary tint). */
const SELECTED_BLOCK_DARK: Rgb = [66, 66, 66];

function tokenNameBlock(selector: string): string {
  const at = new RegExp(`(?:^|\\n)${selector.replace(".", "\\.")}\\s*\\{`).exec(
    TOKENS
  );
  if (!at) throw new Error(`selector ${selector} not found in tokens.css`);
  const open = TOKENS.indexOf("{", at.index);
  const close = TOKENS.indexOf("}", open);
  return TOKENS.slice(open, close);
}

function tokenLuminance(selector: string, name: string): number {
  const block = tokenNameBlock(selector);
  const match = new RegExp(`${name}:\\s*([^;]+);`).exec(block);
  if (!match) throw new Error(`token ${name} not found in ${selector}`);
  const value = match[1].trim();
  const hex = /^#([0-9a-f]{6})$/i.exec(value);
  if (hex) {
    return luminance([
      parseInt(hex[1].slice(0, 2), 16),
      parseInt(hex[1].slice(2, 4), 16),
      parseInt(hex[1].slice(4, 6), 16),
    ]);
  }
  const oklch = /^oklch\(([\d.]+)\s+([\d.]+)/.exec(value);
  if (oklch && Number(oklch[2]) < 0.02) {
    return Number(oklch[1]) ** 3;
  }
  throw new Error(`unsupported token value ${value}`);
}

function luminance([r, g, b]: Rgb): number {
  const linear = [r, g, b].map((channel) => {
    const c = channel / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2];
}

function contrast(a: number, b: number): number {
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

function markTones(): string[] {
  const block = /markTones:\s*\[([\s\S]*?)\]/.exec(PROJECTS_THEME);
  if (!block) throw new Error("markTones not found");
  return Array.from(block[1].matchAll(/["']([^"']+)["']/g), (match) => match[1]);
}

function effectiveBg(tone: string, palette: "light" | "dark"): string {
  const classes = tone.split(/\s+/).filter(Boolean);
  const dark = classes
    .filter((token) => token.startsWith("dark:bg-"))
    .map((token) => token.slice("dark:".length));
  const light = classes.filter(
    (token) => token.startsWith("bg-") && !token.startsWith("dark:")
  );
  if (palette === "dark" && dark.length) return dark[0];
  if (!light.length) throw new Error(`no background class in tone "${tone}"`);
  return light[0];
}

function themeString(name: string): string {
  const match = new RegExp(`${name}:\\s*\\n?\\s*["']([^"']+)["']`).exec(
    WORKFLOW_THEME
  );
  if (!match) throw new Error(`workflow theme slot ${name} not found`);
  return match[1];
}

describe("project mark and selected workflow block contrast", () => {
  it("keeps white initials at 4.5:1 or better on every mark tone in both palettes", () => {
    const white = luminance([255, 255, 255]);
    const primaryContrast = {
      light: tokenLuminance(":root", "--dcf-harness-color-primary-contrast"),
      dark: tokenLuminance(
        ".dcf-palette-dark",
        "--dcf-harness-color-primary-contrast"
      ),
    };
    for (const tone of markTones()) {
      for (const palette of ["light", "dark"] as const) {
        const bgClass = effectiveBg(tone, palette);
        const rgb = MARK_BG[palette][bgClass];
        if (!rgb) {
          throw new Error(`unknown or unsafe mark background "${bgClass}" in ${tone}`);
        }
        const text = tone.includes("bg-primary-")
          ? primaryContrast[palette]
          : white;
        const ratio = contrast(text, luminance(rgb));
        if (ratio < 4.5) {
          throw new Error(
            `${palette} mark tone "${tone}" (${bgClass}) contrast ${ratio.toFixed(2)}`
          );
        }
      }
    }
  });

  it("keeps the selected workflow block kind label at 4.5:1 or better in dark mode", () => {
    const muted = tokenLuminance(
      ".dcf-palette-dark",
      "--dcf-harness-fg-muted"
    );
    const selected = luminance(SELECTED_BLOCK_DARK);
    expect(contrast(muted, selected)).toBeLessThan(4.5);

    const active = themeString("nodeKindActive");
    expect(active).toContain("dark:text-[var(--dcf-harness-fg)]");
    const fg = tokenLuminance(".dcf-palette-dark", "--dcf-harness-fg");
    expect(contrast(fg, selected)).toBeGreaterThanOrEqual(4.5);
  });
});
