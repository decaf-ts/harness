/**
 * @module ui/harness/theme/theme-palette.service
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

/** WCAG relative luminance of a `#rrggbb` colour. */
function luminance(hex: string): number {
  const [r, g, b] = channels(hex).map((value) => {
    const c = value / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Black or white, whichever contrasts more with a `#rrggbb` fill. */
const textOn = (fill: string): string =>
  luminance(fill) > 0.179 ? "#000000" : "#ffffff";

/** The colour, moved towards black or white only as far as it needs `ratio` on every surface. */
function legible(color: string, surfaces: readonly string[], ratio: number): string {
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
      const [low, high] = [luminance(hex), luminance(surface)].sort((a, b) => a - b);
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
  const mark = (color: string): string => legible(color, surfaces, 3);
  const text = (color: string): string => legible(color, surfaces, 4.5);
  const code = (color: string): string => legible(color, [p.element], 4.5);
  const danger = mark(p.red);
  const success = mark(p.green);
  const groups: ReadonlyArray<readonly [string, string]> = [
    [p.bg, "bg bg-0 content-background color-bg-primary alias-surface-canvas alias-surface-layer-1 color-bg-terminal color-bg-terminal-opaque term-bg color-bg-topbar"],
    [p.panel, "bg-1 card-background surface decaf-surface-color alias-surface-layer-2 color-bg-secondary color-bg-settings-dialog color-bg-import-modal color-bg-agents-sheet"],
    [p.element, "bg-2 color-bg-tertiary color-bg-topbar-raised color-bg-composer-chip-hover color-bg-settings-menu-selected alias-code-bg secondary sidebar-accent"],
    [popover, "color-bg-elevated color-bg-settings-menu alias-surface-elevated alias-surface-layer-3 decaf-surface-alt"],
    [p.sidebar, "color-bg-sidebar alias-surface-chrome alias-surface-rail"],
    [p.text, "fg color-text color-text-primary alias-text-primary alias-code-text decaf-text-color card-foreground popover-foreground secondary-foreground sidebar-foreground sidebar-accent-foreground color-text-settings-title color-text-settings-row color-text-settings-input color-text-topbar color-text-command-item"],
    [p.muted, "fg-muted color-text-muted alias-text-secondary alias-text-tertiary decaf-muted-color color-medium color-text-settings-muted color-text-settings-placeholder color-text-topbar-muted color-text-command-muted"],
    [mix(dark ? p.bg : p.text, dark ? 85 : 45), "alias-surface-scrim"],
    [border, "color-border color-border-overlay color-border-settings color-border-topbar decaf-border-color alias-border-default sidebar-border"],
    [hover, "interactive-hover alias-surface-interactive-hover decaf-hover-color"],
    [active, "interactive-active alias-surface-interactive-active"],
    [p.accent, "color-brand-logo color-brand-logo-text color-text-markdown-link color-text-markdown-code alias-border-focus sidebar-ring"],
    [mix(p.accent, 78, dark ? "#ffffff" : p.text), "color-brand-logo-bright color-text-markdown-link-hover"],
    [primary, "color-primary color-primary-shade alias-brand-primary alias-brand-accent color-accent color-settings-switch-on sidebar-primary"],
    [textOn(primary), "color-primary-contrast color-accent-foreground alias-text-on-accent sidebar-primary-foreground"],
    // Dark icons and focus outlines of the library take this colour, so there it is opaque and legible.
    [dark ? legible(primary, [...surfaces, p.element], 3) : mix(primary, 12), "color-primary-tint"],
    [danger, "color-danger alias-state-danger color-status-exited"],
    [text(p.red), "color-text-danger"],
    [textOn(danger), "alias-text-on-danger"],
    [success, "color-success alias-state-success color-status-ready"],
    [text(p.green), "color-text-success"],
    [textOn(success), "color-text-on-success"],
    [mark(p.orange), "color-warning alias-state-warning color-status-needs-you"],
    [mark(p.yellow), "color-status-in-review"],
    [mark(p.blue), "color-info alias-state-info color-secondary color-secondary-shade"],
    [mark(p.purple), "color-status-merged"],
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
const declarations = (p: IThemePalette, dark: boolean, libraryGrays = false): string =>
  [...paletteTokens(p, dark)]
    .map(([name, value]) => `--dcf-harness-${name}:${value};`)
    .join("") + (libraryGrays ? "" : grayScale(p, dark));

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
