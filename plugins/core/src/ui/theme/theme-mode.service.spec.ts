import { TestBed } from "@angular/core/testing";
import { NgxMediaService, provideDecafDarkMode } from "@decaf-ts/for-angular";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_THEME_MODE, ThemeModeService } from "./theme-mode.service";

const STORAGE_KEY = NgxMediaService.STORAGE_THEME_KEY;

/** Makes the OS preference answer `dark` for the color-scheme query. */
function systemDark(dark: boolean): void {
  vi.spyOn(window, "matchMedia").mockImplementation(
    (query: string) =>
      ({
        matches: dark && query.includes("prefers-color-scheme: dark"),
        media: query,
        onchange: null,
        addListener: () => undefined,
        removeListener: () => undefined,
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
        dispatchEvent: () => false,
      }) as MediaQueryList
  );
}

const isDark = (): boolean => document.documentElement.classList.contains("dcf-palette-dark");

async function start(stored?: string): Promise<ThemeModeService> {
  document.documentElement.classList.remove("dcf-palette-dark");
  localStorage.removeItem(STORAGE_KEY);
  if (stored !== undefined) localStorage.setItem(STORAGE_KEY, stored);
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({ providers: [provideDecafDarkMode(DEFAULT_THEME_MODE)] });
  const service = TestBed.inject(ThemeModeService);
  for (let turn = 0; turn < 6; turn += 1) await new Promise((resolve) => setTimeout(resolve));
  return service;
}

describe("ThemeModeService", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.removeItem(STORAGE_KEY);
    document.documentElement.classList.remove("dcf-palette-dark");
  });

  it("defaults to dark when nothing is stored, with the system in light", async () => {
    systemDark(false);
    const service = await start();
    expect(service.mode()).toBe("dark");
    expect(isDark()).toBe(true);
    expect(localStorage.getItem(STORAGE_KEY)).toBeNull();
  });

  it("follows the system when system was stored", async () => {
    systemDark(false);
    const light = await start("system");
    expect(light.mode()).toBe("system");
    expect(isDark()).toBe(false);
    expect(localStorage.getItem(STORAGE_KEY)).toBe("system");
    systemDark(true);
    const dark = await start("system");
    expect(dark.mode()).toBe("system");
    expect(isDark()).toBe(true);
  });

  it("keeps light when light was stored", async () => {
    systemDark(true);
    const service = await start("light");
    expect(service.mode()).toBe("light");
    expect(isDark()).toBe(false);
  });

  it("stores system and follows it when chosen, and keeps light and dark as chosen", async () => {
    systemDark(false);
    const service = await start();
    await service.setMode("system");
    expect(service.mode()).toBe("system");
    expect(localStorage.getItem(STORAGE_KEY)).toBe("system");
    expect(isDark()).toBe(false);
    await service.setMode("light");
    expect(service.mode()).toBe("light");
    expect(localStorage.getItem(STORAGE_KEY)).toBe("light");
    expect(isDark()).toBe(false);
    await service.setMode("dark");
    expect(service.mode()).toBe("dark");
    expect(localStorage.getItem(STORAGE_KEY)).toBe("dark");
    expect(isDark()).toBe(true);
  });
});
