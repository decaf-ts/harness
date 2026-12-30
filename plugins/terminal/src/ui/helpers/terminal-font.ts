/**
 * @module harness-terminal/ui/helpers/terminal-font
 * @description Font family and size of the terminal.
 * @summary The family is the one of the settings, else the code font of the application. It always
 * ends in a generic family, so an unknown name still gives a monospaced grid, and the icon fonts of
 * shell prompts are added before that generic.
 */
import { TERMINAL_DEFAULTS } from "../../shared/constants/defaults";

/** Stack used when neither the settings nor the application name a font. */
export const DEFAULT_TERMINAL_FONT = '"SF Mono", Menlo, Consolas, "Liberation Mono", monospace';

/** Icon fonts of shell prompts; the first two carry no letters. */
const ICON_FONTS = [
  '"Symbols Nerd Font Mono"',
  '"Symbols Nerd Font"',
  '"Hack Nerd Font Mono"',
  '"JetBrainsMono Nerd Font Mono"',
  '"FiraCode Nerd Font Mono"',
  '"CaskaydiaCove Nerd Font Mono"',
  '"MesloLGS Nerd Font Mono"',
  '"MesloLGS NF"',
];

/** A generic family keyword, unquoted. */
export const GENERIC = /^(monospace|ui-monospace|serif|sans-serif|system-ui)$/i;
const KEYWORD = /^(inherit|initial|unset|revert|revert-layer)$/i;

/** A family name, quoted or not, or a `var()`; nothing that could end the CSS declaration. */
const FAMILY = /^("[^"\\;{}<>\p{Cc}]+"|'[^'\\;{}<>\p{Cc}]+'|[\p{L}\p{N} _-]+|var\(--[\w-]+(,[^;{}<>\\]*)?\))$/u;

/** Splits a `font-family` value on the commas that are outside quotes and parentheses. */
function families(stack: string): string[] {
  return (stack.match(/(?:"[^"]*"|'[^']*'|\([^)]*\)|[^,"'()])+/g) ?? [])
    .map((entry) => entry.trim())
    .filter(Boolean);
}

/**
 * @description Builds the `font-family` of the emulator
 * @param {string} chosen - font of the settings; may be empty.
 * @param {string} code - code font of the application; may be empty.
 * @returns {string} the stack, ending in a generic family, with the icon fonts.
 */
export function terminalFontFamily(chosen: string, code: string): string {
  const usable = (value: string): string[] =>
    KEYWORD.test(value.trim()) ? [] : families(value).filter((entry) => FAMILY.test(entry));
  const own = usable(chosen);
  const app = own.length ? own : usable(code);
  const list = app.length ? app : families(DEFAULT_TERMINAL_FONT);
  if (!list.some((entry) => GENERIC.test(entry))) list.push("monospace");
  const present = new Set(list.map((entry) => entry.replace(/["']/g, "").toLowerCase()));
  const icons = ICON_FONTS.filter(
    (entry) => !present.has(entry.replace(/"/g, "").toLowerCase())
  );
  // The emulator measures the grid with the first family: only letterless fonts may lead.
  const generic = list.findIndex((entry) => GENERIC.test(entry));
  if (generic === 0) {
    const letterless = icons.filter((entry) => entry.includes("Symbols"));
    list.splice(1, 0, ...icons.filter((entry) => !letterless.includes(entry)));
    list.unshift(...letterless);
  }  else list.splice(generic, 0, ...icons);
  return list.join(", ");
}

/**
 * @description Keeps a font size inside the limits
 * @param {unknown} size - stored or zoomed size.
 * @returns {number} a whole number between the limits; the default when it is not a number.
 */
export function clampFontSize(size: unknown): number {
  const { min, max, default: fallback } = TERMINAL_DEFAULTS.live.fontSize;
  const value = Number(size);
  if (size === "" || size === null || !Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, Math.round(value)));
}
