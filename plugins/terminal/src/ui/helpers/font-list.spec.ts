import { afterEach, describe, expect, it, vi } from "vitest";
import { TERMINAL_FONTS, defaultTerminalFont, installedTerminalFonts, terminalSystem } from "./font-list";

/** A canvas where only the given families are installed. */
function installed(...families: string[]): void {
  const context = {
    font: "",
    measureText(): { width: number } {
      const first = /"([^"]+)"/.exec(this.font)?.[1];
      // Anything else is missing and falls back to the generic, the last of the list.
      return { width: first && families.includes(first) ? 999 : this.font.split(/px |, /).at(-1)!.length };
    },
  };
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(context as never);
}

const system = (platform: string): void => void vi.spyOn(navigator, "platform", "get").mockReturnValue(platform);

describe("terminal font list", () => {
  afterEach(() => vi.restoreAllMocks());

  it.each([
    ["Linux x86_64", "linux"],
    ["MacIntel", "mac"],
    ["Win32", "windows"],
  ] as const)("reads %s as %s", (platform, expected) => {
    system(platform);
    expect(terminalSystem()).toBe(expected);
  });

  it("offers only the installed fonts of the system", () => {
    system("Win32");
    installed("Consolas", "Menlo", "Courier New");
    expect(installedTerminalFonts()).toEqual(["Consolas", "Courier New"]);
  });

  it("offers the whole list of the system when it cannot measure", () => {
    system("MacIntel");
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
    expect(installedTerminalFonts()).toEqual([...TERMINAL_FONTS.mac]);
    expect(defaultTerminalFont("Menlo, monospace")).toBeUndefined();
  });

  it("names the first installed font of the code stack as the default", () => {
    installed("Liberation Mono", "Courier New");
    const code = '"Geist Mono", ui-monospace, "Liberation Mono", "Courier New", monospace';
    expect(defaultTerminalFont(code)).toBe("Liberation Mono");
    installed();
    expect(defaultTerminalFont(code)).toBeUndefined();
  });

  /** `monospace` is always known to the browser, with the width of the fallback. */
  const known = (generic: string): number => (generic === "monospace" ? 10 : 50);

  /** A canvas where the given CSS entries (quoted family or generic keyword) have these widths. */
  function widths(known: Record<string, number>): void {
    const context = {
      font: "",
      measureText(): { width: number } {
        const [first, generic] = this.font.replace("72px ", "").split(", ");
        const base: Record<string, number> = { monospace: 10, serif: 20, "sans-serif": 30 };
        return { width: known[first] ?? base[generic ?? first] };
      },
    };
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(context as never);
  }

  it.each([
    ["ui-monospace", "SF Mono"],
    ["system-ui", undefined],
    ["monospace", undefined],
  ])("stops at %s when the browser resolves it", (generic, expected) => {
    widths({ [generic]: known(generic), '"Menlo"': 40 });
    expect(defaultTerminalFont(`"Geist Mono", ${generic}, "Menlo", monospace`)).toBe(expected);
  });

  it("finds a font as wide as monospace", () => {
    widths({ '"Liberation Mono"': 10 });
    expect(defaultTerminalFont('"Geist Mono", ui-monospace, "Liberation Mono", monospace')).toBe("Liberation Mono");
  });
});
