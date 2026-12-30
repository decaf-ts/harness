/**
 * @module harness-terminal/ui/helpers/font-list
 * @description Terminal fonts installed on the computer of the person.
 * @summary Only the browser knows them: the terminal may be open from another computer than the
 * server. No font is downloaded; a text is measured in a canvas against the generic families.
 */
import { GENERIC, terminalFontFamily } from "./terminal-font";

/** Fonts terminals usually use, by operating system. */
export const TERMINAL_FONTS = {
  linux: ["Ubuntu Mono", "Ubuntu Sans Mono", "DejaVu Sans Mono", "Liberation Mono", "Noto Sans Mono"],
  mac: ["Menlo", "Monaco", "Courier New"],
  windows: ["Cascadia Mono", "Cascadia Code", "Consolas", "Lucida Console", "Courier New"],
} as const;

const GENERICS = ["monospace", "serif", "sans-serif"];
const SAMPLE = "mmmmmmmmmmlliWW0O@#";

/**
 * @description Operating system of the browser
 * @returns {keyof TERMINAL_FONTS} `linux` when it is neither macOS nor Windows.
 */
export function terminalSystem(): keyof typeof TERMINAL_FONTS {
  const nav = navigator as Navigator & { userAgentData?: { platform?: string } };
  const platform = nav.userAgentData?.platform || nav.platform || nav.userAgent;
  // macOS goes first: "Darwin" holds "win".
  if (/mac|darwin|iphone|ipad/i.test(platform)) return "mac";
  return /win/i.test(platform) ? "windows" : "linux";
}

/**
 * Tells whether the browser draws a CSS family entry (a quoted name or a generic keyword); nothing
 * when it cannot measure a text.
 */
function detector(): ((family: string) => boolean) | undefined {
  const context = document.createElement("canvas").getContext("2d");
  if (!context) return undefined;
  const width = (font: string): number => {
    context.font = `72px ${font}`;
    return context.measureText(SAMPLE).width;
  };
  // A missing family falls back to the generic and measures the same as it.
  return (family) => GENERICS.some((generic) => width(`${family}, ${generic}`) !== width(generic));
}

/**
 * @description Fonts of the system that are installed
 * @returns {string[]} the whole list of the system when a text cannot be measured.
 */
export function installedTerminalFonts(): string[] {
  const installed = detector();
  const fonts: readonly string[] = TERMINAL_FONTS[terminalSystem()];
  return installed ? fonts.filter((family) => installed(`"${family}"`)) : [...fonts];
}

/**
 * @description The font the terminal draws with when the settings name none
 * @summary The first family of the stack the browser resolves. A generic family that resolves ends
 * the search: the emulator never reaches the families after it.
 * @param {string} code - code font stack of the application; may be empty.
 * @returns {string | undefined} the name of that family, `SF Mono` for `ui-monospace`; nothing when
 * it is another generic family, when none resolves or when a text cannot be measured.
 */
export function defaultTerminalFont(code: string): string | undefined {
  const installed = detector();
  if (!installed) return undefined;
  const entry = terminalFontFamily("", code)
    .split(", ")
    // The symbol fonts carry no letters.
    .filter((family) => !family.includes("Symbols"))
    .find((family) => installed(GENERIC.test(family) ? family : `"${family.replace(/["']/g, "")}"`));
  if (!entry || !GENERIC.test(entry)) return entry?.replace(/["']/g, "");
  return entry.toLowerCase() === "ui-monospace" ? "SF Mono" : undefined;
}
