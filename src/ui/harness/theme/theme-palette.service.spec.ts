import { TestBed } from "@angular/core/testing";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { THEME_PALETTES } from "@decaf-ts/harness/shared";
import {
  PALETTE_ATTRIBUTE,
  PALETTE_STORAGE_KEY,
  ThemePaletteService,
  buildPaletteStylesheet,
} from "./theme-palette.service";

describe("ThemePaletteService", () => {
  const applied = () => document.documentElement.getAttribute(PALETTE_ATTRIBUTE);
  const create = () => TestBed.inject(ThemePaletteService);

  beforeEach(() => {
    TestBed.resetTestingModule();
    localStorage.removeItem(PALETTE_STORAGE_KEY);
    document.documentElement.removeAttribute(PALETTE_ATTRIBUTE);
  });
  afterEach(() => vi.restoreAllMocks());

  it("applies the stored preset on creation and removes it for the default", () => {
    localStorage.setItem(PALETTE_STORAGE_KEY, "nord");
    const service = create();
    expect(applied()).toBe("nord");

    service.setPreset("harness");
    expect(applied()).toBeNull();
    expect(localStorage.getItem(PALETTE_STORAGE_KEY)).toBe("harness");
  });

  it("falls back to the default for an unknown preset", () => {
    localStorage.setItem(PALETTE_STORAGE_KEY, "nope");
    expect(create().preset()).toBe("harness");
    expect(applied()).toBeNull();
  });

  it("still applies a preset when storage throws", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    const service = create();
    service.setPreset("dracula");
    expect(service.preset()).toBe("dracula");
    expect(applied()).toBe("dracula");
  });

  it("gives dark icons and focus outlines a colour with 3:1 on every surface", () => {
    const css = buildPaletteStylesheet();
    const light = (hex: string) => {
      const [r, g, b] = [1, 3, 5].map((at) => {
        const c = parseInt(hex.slice(at, at + 2), 16) / 255;
        return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    for (const { id, dark } of THEME_PALETTES.slice(1)) {
      const block = css.split(`:root[${PALETTE_ATTRIBUTE}="${id}"].dcf-palette-dark`)[1].split("}")[0];
      const tint = /--dcf-harness-color-primary-tint:([^;]+)/.exec(block)![1];
      expect(tint, id).toMatch(/^#[0-9a-f]{6}$/i);
      for (const surface of [dark.bg, dark.panel, dark.element]) {
        const [low, high] = [light(tint), light(surface)].sort((a, b) => a - b);
        expect((high + 0.05) / (low + 0.05), `${id} on ${surface}`).toBeGreaterThanOrEqual(3);
      }
    }
  });

  it("emits light and dark overrides for every preset except the default", () => {
    const css = buildPaletteStylesheet();
    expect(THEME_PALETTES.length).toBe(21);
    expect(css).not.toContain(`[${PALETTE_ATTRIBUTE}="harness"]`);
    for (const { id, light, dark } of THEME_PALETTES.slice(1)) {
      const root = `:root[${PALETTE_ATTRIBUTE}="${id}"]`;
      expect(css).toContain(`${root}{--dcf-harness-bg:${light.bg};`);
      expect(css).toContain(
        `${root}.dcf-palette-dark,${root} .dcf-palette-dark{--dcf-harness-bg:${dark.bg};`
      );
    }
  });

  /** Declarations of the first rule of a selector. */
  const rule = (css: string, selector: string): Record<string, string> => {
    const start = css.indexOf(`${selector}{`) + selector.length + 1;
    return Object.fromEntries(
      css
        .slice(start, css.indexOf("}", start))
        .split(";")
        .filter(Boolean)
        .map((declaration) => {
          const at = declaration.indexOf(":");
          return [declaration.slice(0, at), declaration.slice(at + 1)];
        })
    );
  };
  const modes = THEME_PALETTES.slice(1).flatMap(({ id, light, dark }) => {
    const root = `:root[${PALETTE_ATTRIBUTE}="${id}"]`;
    const item = `[data-dcf-swatch="${id}"]`;
    return [
      { name: `${id} light`, palette: light, page: root, item },
      {
        name: `${id} dark`,
        palette: dark,
        page: `${root}.dcf-palette-dark,${root} .dcf-palette-dark`,
        item: `.dcf-palette-dark ${item}`,
      },
    ];
  });

  it.each(modes)("$name: the swatch shows the tokens the page gets", ({ page, item }) => {
    const css = buildPaletteStylesheet();
    const tokens = rule(css, page);
    expect(rule(css, item)).toEqual({
      "--dcf-swatch-bg": tokens["--dcf-harness-bg"],
      "--dcf-swatch-primary": tokens["--dcf-harness-color-primary"],
      "--dcf-swatch-success": tokens["--dcf-harness-color-success"],
      "--dcf-swatch-danger": tokens["--dcf-harness-color-danger"],
    });
  });

  const luminance = (hex: string): number => {
    const [r, g, b] = [1, 3, 5].map((at) => {
      const c = parseInt(hex.slice(at, at + 2), 16) / 255;
      return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const contrast = (a: string, b: string): number => {
    const [low, high] = [luminance(a), luminance(b)].sort((x, y) => x - y);
    return (high + 0.05) / (low + 0.05);
  };

  it.each(modes)("$name: state and code colours are readable", ({ page, palette }) => {
    const tokens = rule(buildPaletteStylesheet(), page);
    for (const name of ["color-text-danger", "color-text-success"])
      for (const surface of [palette.panel, palette.bg])
        expect(contrast(tokens[`--dcf-harness-${name}`], surface), name).toBeGreaterThanOrEqual(4.5);
    for (const name of ["color-danger", "color-success", "color-warning", "color-info"])
      expect(contrast(tokens[`--dcf-harness-${name}`], palette.panel), name).toBeGreaterThanOrEqual(3);
    for (const name of ["comment", "keyword", "number", "string", "title", "type", "variable"])
      expect(contrast(tokens[`--dcf-harness-code-${name}`], palette.element), name).toBeGreaterThanOrEqual(4.5);
  });

  it("themes the Tailwind gray scale", () => {
    const tokens = rule(buildPaletteStylesheet(), modes.find(({ name }) => name === "nord light")!.page);
    for (const step of [50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950])
      expect(tokens[`--color-gray-${step}`], String(step)).toBeTruthy();
  });

  it("leaves the grays of the library to the For Angular preset", () => {
    expect(THEME_PALETTES[1].id).toBe("for-angular");
    for (const { page } of modes.filter(({ name }) => name.startsWith("for-angular"))) {
      const tokens = rule(buildPaletteStylesheet(), page);
      expect(tokens["--dcf-harness-color-primary"]).toBe("#5b2ecc");
      expect(Object.keys(tokens).filter((name) => name.startsWith("--color-gray-"))).toEqual([]);
    }
  });
});
