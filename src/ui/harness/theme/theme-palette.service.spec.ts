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

  it("emits light and dark overrides for every preset except the default", () => {
    const css = buildPaletteStylesheet();
    expect(THEME_PALETTES.length).toBe(20);
    expect(css).not.toContain(`[${PALETTE_ATTRIBUTE}="harness"]`);
    for (const { id, light, dark } of THEME_PALETTES.slice(1)) {
      const root = `:root[${PALETTE_ATTRIBUTE}="${id}"]`;
      expect(css).toContain(`${root}{--dcf-harness-bg:${light.bg};`);
      expect(css).toContain(
        `${root}.dcf-palette-dark,${root} .dcf-palette-dark{--dcf-harness-bg:${dark.bg};`
      );
    }
  });
});
