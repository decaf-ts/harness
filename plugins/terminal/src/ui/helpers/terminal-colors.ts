/**
 * @module harness-terminal/ui/helpers/terminal-colors
 * @description Colours of the terminal, taken from the application palettes.
 * @summary Pure functions: the caller gives the theme name, the application preset, the mode and a
 * reader of CSS custom properties. Every returned colour is `#rrggbb` or `#rrggbbaa`, the forms the
 * emulator accepts.
 */
import {
  DEFAULT_PALETTE_ID,
  TERMINAL_THEME_APP,
  THEME_PALETTES,
} from "@decaf-ts/harness/shared";
import type { IThemePalette } from "@decaf-ts/harness/shared";

/** The emulator theme slots this module fills. */
export type TerminalColors = Record<string, string>;

/** Reads one CSS custom property; empty when it is not set. */
export type TokenReader = (name: string) => string;

const ANSI = ["red", "green", "yellow", "blue", "magenta", "cyan"] as const;

const channels = (hex: string): number[] =>
  [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16));

const hex2 = (value: number): string =>
  Math.round(value).toString(16).padStart(2, "0");

/** `share` of `other` mixed into `color`, both `#rrggbb`. */
function mix(color: string, other: string, share: number): string {
  const to = channels(other);
  return `#${channels(color)
    .map((value, at) => hex2(value + (to[at] - value) * share))
    .join("")}`;
}

/**
 * @description Writes a token value the way the emulator accepts it
 * @param {string} value - `#rrggbb`, `#rrggbbaa`, `rgb(r g b / a)` or `rgb(r, g, b, a)`.
 * @returns {string} the hex form, or the trimmed value when it is in none of these forms.
 */
export function toHex(value: string): string {
  const text = value.trim();
  const rgb =
    /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)(?:\s*[/,]\s*([\d.]+%?))?\s*\)$/i.exec(
      text
    );
  if (!rgb) return text;
  const [, r, g, b, a] = rgb;
  const base = `#${[r, g, b].map((part) => hex2(Number(part))).join("")}`;
  if (a === undefined) return base;
  const alpha = a.endsWith("%") ? Number(a.slice(0, -1)) / 100 : Number(a);
  return `${base}${hex2(alpha * 255)}`;
}

/** Colours of one palette: black is the background, white the muted text. */
export function paletteColors(
  palette: IThemePalette,
  dark: boolean
): TerminalColors {
  const colors: Record<(typeof ANSI)[number], string> = {
    red: palette.red,
    green: palette.green,
    yellow: palette.yellow,
    blue: palette.blue,
    magenta: palette.purple,
    cyan: palette.cyan,
  };
  const toward = dark ? "#ffffff" : palette.text;
  const bright = (color: string): string => mix(color, toward, 0.22);
  const theme: TerminalColors = {
    background: palette.bg,
    foreground: palette.text,
    cursor: palette.text,
    cursorAccent: palette.bg,
    selectionBackground: `${palette.accent}${hex2((dark ? 0.3 : 0.25) * 255)}`,
    selectionInactiveBackground: `${palette.muted}${hex2((dark ? 0.2 : 0.15) * 255)}`,
    black: palette.bg,
    white: palette.muted,
    brightBlack: mix(palette.muted, palette.bg, 0.25),
    brightWhite: palette.text,
  };
  for (const name of ANSI) {
    theme[name] = colors[name];
    theme[`bright${name[0].toUpperCase()}${name.slice(1)}`] = bright(colors[name]);
  }
  return theme;
}

/** Colours of the default application theme, read from the terminal tokens of `tokens.css`. */
function tokenColors(dark: boolean, read: TokenReader): TerminalColors {
  const token = (name: string): string => toHex(read(`--dcf-harness-${name}`));
  const term = (name: string): string => token(`color-term-${name}`);
  const mode = dark ? "dark" : "light";
  const background = token("bg");
  const foreground = token("fg");
  const theme: TerminalColors = {
    background,
    foreground,
    cursor: foreground,
    cursorAccent: background,
    selectionBackground: term(`selection-${mode}`),
    selectionInactiveBackground: term(
      dark ? "selection-inactive" : "selection-inactive-light"
    ),
    black: background,
    white: term("white"),
    brightBlack: term("bright-black"),
    brightWhite: term("bright-white"),
  };
  for (const name of ANSI) {
    theme[name] = term(name);
    theme[`bright${name[0].toUpperCase()}${name.slice(1)}`] = term(`bright-${name}`);
  }
  return Object.fromEntries(Object.entries(theme).filter(([, value]) => value));
}

/**
 * @description Resolves the colours of the open terminals
 * @summary A named palette is used in the application's light or dark mode. `app` follows the
 * application preset. The default palette, chosen by name or followed, uses the terminal tokens.
 * @param {object} options - theme setting, application preset, mode and token reader.
 * @returns {TerminalColors} the emulator theme.
 */
export function terminalColors(options: {
  theme: string;
  preset: string;
  dark: boolean;
  read: TokenReader;
}): TerminalColors {
  const id = options.theme === TERMINAL_THEME_APP ? options.preset : options.theme;
  const palette = THEME_PALETTES.find((entry) => entry.id === id);
  if (!palette || id === DEFAULT_PALETTE_ID) {
    const tokens = tokenColors(options.dark, options.read);
    // Under another preset the background tokens are that preset's, not the chosen theme's.
    if (options.theme !== DEFAULT_PALETTE_ID || options.preset === DEFAULT_PALETTE_ID) {
      return tokens;
    }
    const own = THEME_PALETTES.find((entry) => entry.id === DEFAULT_PALETTE_ID)!;
    const { bg, text } = options.dark ? own.dark : own.light;
    return { ...tokens, background: bg, black: bg, cursorAccent: bg, foreground: text, cursor: text };
  }
  return paletteColors(options.dark ? palette.dark : palette.light, options.dark);
}
