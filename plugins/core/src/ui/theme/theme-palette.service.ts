/**
 * @module harness-core/ui/theme/theme-palette.service
 * @description Palette preset preference and the token overrides it applies.
 * @summary One stylesheet holds the overrides of every preset, keyed by an attribute on `<html>`;
 * choosing a preset only sets or removes that attribute. The default preset has no rules.
 */
import { DOCUMENT } from "@angular/common";
import { Injectable, inject, signal } from "@angular/core";
import type { Signal } from "@angular/core";
import {
  DEFAULT_PALETTE_ID,
  DEFAULT_PALETTE_SWATCH,
  THEME_PALETTES,
} from "@decaf-ts/harness/shared";
import type {
  IThemePalette,
  IThemePreset,
  IThemeSwatch,
} from "@decaf-ts/harness/shared";

export const PALETTE_STORAGE_KEY = "dcf-harness-palette";
export const PALETTE_ATTRIBUTE = "data-dcf-palette";
const STYLE_ID = "dcf-harness-palettes";

const mix = (color: string, amount: number, other = "transparent"): string =>
  `color-mix(in srgb, ${color} ${amount}%, ${other})`;

const channels = (hex: string): number[] =>
  [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16));

/** Opaque `#rrggbb` of `amount`% of `color` composited over `base` in sRGB. */
const blend = (color: string, amount: number, base: string): string =>
  `#${channels(color)
    .map((value, at) => {
      const alpha = amount / 100;
      return Math.round(value * alpha + channels(base)[at] * (1 - alpha))
        .toString(16)
        .padStart(2, "0");
    })
    .join("")}`;

const toLinear = (c: number): number => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const fromLinear = (c: number): number => (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055);

/** WCAG relative luminance of a `#rrggbb` colour. */
function luminance(hex: string): number {
  const [r, g, b] = channels(hex).map((value) => toLinear(value / 255));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Black or white, whichever contrasts more with a `#rrggbb` fill. */
const textOn = (fill: string): string =>
  luminance(fill) > 0.179 ? "#000000" : "#ffffff";

function toOklab(hex: string): number[] {
  const [r, g, b] = channels(hex).map((value) => toLinear(value / 255));
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

/** What `color-mix(in oklab, color amount%, base)` draws, as `#rrggbb`. */
function blendOklab(color: string, amount: number, base: string): string {
  const under = toOklab(base);
  const [L, a, b] = toOklab(color).map((value, at) => (value * amount) / 100 + under[at] * (1 - amount / 100));
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return `#${[
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ]
    .map((value) => Math.round(Math.min(1, Math.max(0, fromLinear(value))) * 255).toString(16).padStart(2, "0"))
    .join("")}`;
}

/** Share of the menu text the library mixes into the menu background for an entry at rest. */
const MENU_RESTING_SHARE = 72;

/**
 * The colour, moved towards black or white only as far as it needs `ratio` on every surface.
 * `seen` gives what is drawn of the colour on a surface, when it is not the colour itself.
 */
function legible(
  color: string,
  surfaces: readonly string[],
  ratio: number,
  seen: (hex: string, surface: string) => string = (hex) => hex
): string {
  const target = channels(textOn(surfaces[0]));
  const from = channels(color);
  for (let step = 0; step <= 20; step += 1) {
    const hex = `#${from
      .map((value, at) =>
        Math.round(value + ((target[at] - value) * step) / 20)
          .toString(16)
          .padStart(2, "0")
      )
      .join("")}`;
    const enough = surfaces.every((surface) => {
      const [low, high] = [luminance(seen(hex, surface)), luminance(surface)].sort((a, b) => a - b);
      return (high + 0.05) / (low + 0.05) >= ratio;
    });
    if (enough) return hex;
  }
  return textOn(surfaces[0]);
}

/**
 * Harness tokens of one palette, by name without `--dcf-harness-`. The only place that decides which
 * colour of a palette a token takes: the page and the picker swatches both read it.
 */
function paletteTokens(p: IThemePalette, dark: boolean): Map<string, string> {
  const popover = dark
    ? mix(p.panel, 40, p.element)
    : mix(p.panel, 40, "#ffffff");
  const primary = p.primary ?? p.accent;
  const border = mix(p.text, dark ? 9 : 11);
  const hover = mix(p.text, 4);
  const active = mix(p.text, 7);
  const surfaces = [p.panel, p.bg];
  // Surfaces a focus ring or outline may sit on: the brand colours must stay
  // visible on every one of them.
  const focusSurfaces = [...surfaces, p.element, p.sidebar];
  const mark = (color: string): string => legible(color, surfaces, 3);
  const text = (color: string): string => legible(color, surfaces, 4.5);
  const code = (color: string): string => legible(color, [p.element], 4.5);
  const brandPrimary = legible(p.purple, focusSurfaces, 3);
  // The mention link sits on the user-message bubble (7% text over bg) and the message surfaces.
  // Aim at 4.6 so an 8-bit rounded render stays above 4.5 with a small margin.
  const bubble = blend(p.text, 7, p.bg);
  const brandShade = legible(brandPrimary, [p.panel, p.bg, p.element, p.sidebar, bubble], 4.6);
  const danger = mark(p.red);
  const success = mark(p.green);
  const tertiary = text(p.accent);
  const groups: ReadonlyArray<readonly [string, string]> = [
    [p.bg, "bg content-background alias-surface-canvas"],
    [p.panel, "bg-1 card-background decaf-surface-color color-bg-secondary"],
    [p.element, "bg-2 alias-code-bg"],
    [popover, "color-bg-elevated color-bg-settings-menu decaf-surface-alt"],
    [p.sidebar, "color-bg-sidebar"],
    [
      legible(p.text, [p.sidebar], 4.6, (hex, surface) => blendOklab(hex, MENU_RESTING_SHARE, surface)),
      "color-menu-text",
    ],
    [legible(p.muted, [p.sidebar], 4.6), "color-menu-muted"],
    [p.text, "fg alias-text-primary alias-code-text decaf-text-color card-foreground"],
    [p.muted, "fg-muted decaf-muted-color color-medium"],
    [mix(dark ? p.bg : p.text, dark ? 85 : 45), "alias-surface-scrim"],
    [border, "color-border color-border-overlay decaf-border-color alias-border-default"],
    [hover, "interactive-hover decaf-hover-color border-1"],
    [active, "interactive-active"],
    // The harness brand colours (the decaf primary/secondary/tertiary are other
    // colours): the purple leads the focus outlines and the context ring, the
    // brand blue and the readable blue follow it.
    [brandPrimary, "color-brand-primary"],
    [brandShade, "color-brand-primary-shade"],
    [legible(p.accent, focusSurfaces, 3), "color-brand-secondary"],
    [tertiary, "color-brand-tertiary"],
    [mix(tertiary, 78, dark ? "#ffffff" : p.text), "color-text-markdown-link-hover"],
    // Still the raw accent: the grey focus of the default theme is the open
    // slice 2b decision, not this one.
    [p.accent, "alias-border-focus"],
    [primary, "color-primary color-primary-shade decaf-accent-color"],
    [textOn(primary), "color-primary-contrast decaf-on-accent-color"],
    // Dark icons and focus outlines of the library take this colour, so there it is opaque and legible.
    [dark ? legible(primary, [...surfaces, p.element], 3) : mix(primary, 12), "color-primary-tint"],
    [mix(primary, dark ? 16 : 12), "accent-weak"],
    [mix(p.text, dark ? 2 : 3), "decaf-tint-color"],
    [danger, "color-danger color-status-exited"],
    [text(p.red), "color-text-danger"],
    [text(p.orange), "color-text-warning"],
    [textOn(danger), "alias-text-on-danger"],
    [success, "color-success color-status-ready"],
    [text(p.green), "color-text-success"],
    [textOn(success), "color-text-on-success"],
    [mark(p.orange), "color-warning"],
    [mark(p.yellow), "color-status-in-review"],
    [mark(p.blue), "color-info color-secondary color-secondary-shade decaf-device-switch-active"],
    [textOn(mark(p.blue)), "decaf-device-switch-active-ink"],
    [code(p.muted), "code-comment"],
    [code(p.purple), "code-keyword"],
    [code(p.yellow), "code-number"],
    [code(p.green), "code-string"],
    [code(p.blue), "code-title"],
    [code(p.cyan), "code-type"],
    [code(p.red), "code-variable"],
  ];
  return new Map(
    groups.flatMap(([value, names]) =>
      names.split(" ").map((name): [string, string] => [name, value])
    )
  );
}

/**
 * Tailwind gray scale of one palette. The library and our class maps paint surfaces, borders and
 * text with these utilities: light mode takes its surfaces from the low steps, dark mode from the
 * high ones.
 */
function grayScale(p: IThemePalette, dark: boolean): string {
  const onPanel = (amount: number): string => mix(p.text, amount, p.panel);
  const steps: Readonly<Record<number, string>> = dark
    ? {
        50: p.text, 100: p.text, 200: onPanel(90), 300: onPanel(80), 400: p.muted,
        500: mix(p.muted, 75, p.panel), 600: onPanel(28), 700: onPanel(18),
        800: p.element, 900: p.panel, 950: p.bg,
      }
    : {
        50: onPanel(3), 100: onPanel(6), 200: onPanel(12), 300: onPanel(20), 400: onPanel(45),
        500: p.muted, 600: mix(p.muted, 60, p.text), 700: onPanel(80), 800: onPanel(90),
        900: p.text, 950: p.text,
      };
  return Object.entries(steps)
    .map(([step, value]) => `--color-gray-${step}:${value};`)
    .join("");
}

/** Token declarations of one palette. */
const declarations = (p: IThemePalette, dark: boolean, libraryGrays = false): string => {
  const primary = p.primary ?? p.accent;
  return (
    [...paletteTokens(p, dark)]
      .map(([name, value]) => `--dcf-harness-${name}:${value};`)
      .join("") +
    (libraryGrays ? "" : grayScale(p, dark)) +
    // The library paints dark icons and the diagram focus ring from the primary
    // channels; the dark rule recomputes the ring inside nested dark elements.
    `--dcf-color-primary-rgb:${channels(primary).join(", ")};` +
    `--dcf-focus-ring:0 0 0 3px rgba(var(--dcf-color-primary-rgb), 0.25);` +
    `--dcf-background-color:var(--dcf-harness-bg);`
  );
};

/** Swatch colours: the tokens the preset applies. The default preset has its tokens in the CSS. */
function swatch(id: string, p: IThemePalette, dark: boolean): string {
  const tokens = paletteTokens(p, dark);
  const colors: IThemeSwatch =
    id === DEFAULT_PALETTE_ID
      ? DEFAULT_PALETTE_SWATCH[dark ? "dark" : "light"]
      : {
          bg: tokens.get("bg")!,
          primary: tokens.get("color-primary")!,
          success: tokens.get("color-success")!,
          danger: tokens.get("color-danger")!,
        };
  return Object.entries(colors)
    .map(([name, value]) => `--dcf-swatch-${name}:${value};`)
    .join("");
}

/**
 * @description CSS of every preset: token overrides plus the picker swatch colours.
 * @summary The dark selectors also match nested `.dcf-palette-dark` elements, because library
 * components put that class on their own host, where the default dark tokens are declared again.
 */
export function buildPaletteStylesheet(
  presets: readonly IThemePreset[] = THEME_PALETTES
): string {
  return presets
    .map(({ id, light, dark, libraryGrays }) => {
      const item = `[data-dcf-swatch="${id}"]`;
      const swatches = `${item}{${swatch(id, light, false)}}.dcf-palette-dark ${item}{${swatch(id, dark, true)}}`;
      if (id === DEFAULT_PALETTE_ID) return swatches;
      const root = `:root[${PALETTE_ATTRIBUTE}="${id}"]`;
      return `${swatches}${root}{${declarations(light, false, libraryGrays)}}${root}.dcf-palette-dark,${root} .dcf-palette-dark{${declarations(dark, true, libraryGrays)}}`;
    })
    .join("\n");
}

/** Palette preset preference, applied as soon as the service is created. */
@Injectable({ providedIn: "root" })
export class ThemePaletteService {
  private readonly document = inject(DOCUMENT);
  private readonly presetSignal = signal(DEFAULT_PALETTE_ID);

  /** Id of the applied preset. */
  readonly preset: Signal<string> = this.presetSignal.asReadonly();

  constructor() {
    if (!this.document.getElementById(STYLE_ID)) {
      const style = this.document.createElement("style");
      style.id = STYLE_ID;
      style.textContent = buildPaletteStylesheet();
      this.document.head.appendChild(style);
    }
    let stored: string | null = null;
    try {
      stored = localStorage.getItem(PALETTE_STORAGE_KEY);
    } catch {
      // Storage unavailable: keep the default preset.
    }
    this.apply(stored);
  }

  /** Applies and persists a preset; unknown ids fall back to the default. */
  setPreset(id: string): void {
    this.apply(id);
    try {
      localStorage.setItem(PALETTE_STORAGE_KEY, this.preset());
    } catch {
      // Storage unavailable: the choice lasts until reload.
    }
  }

  private apply(id: string | null): void {
    const known = THEME_PALETTES.some((preset) => preset.id === id);
    const next = known ? (id as string) : DEFAULT_PALETTE_ID;
    const root = this.document.documentElement;
    if (next === DEFAULT_PALETTE_ID) root.removeAttribute(PALETTE_ATTRIBUTE);
    else root.setAttribute(PALETTE_ATTRIBUTE, next);
    this.presetSignal.set(next);
  }
}
