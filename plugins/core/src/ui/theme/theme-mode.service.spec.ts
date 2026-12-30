import { TestBed } from "@angular/core/testing";
import { NgxMediaService, provideDecafDarkMode } from "@decaf-ts/for-angular";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_THEME_MODE, ThemeModeService } from "./theme-mode.service";

const STORAGE_KEY = NgxMediaService.STORAGE_THEME_KEY;

interface FakeQuery {
  readonly media: string;
  matches: boolean;
  readonly listeners: Set<(event: { matches: boolean; media: string }) => void>;
  addEventListener(type: string, listener: (event: { matches: boolean; media: string }) => void): void;
  removeEventListener(type: string, listener: (event: { matches: boolean; media: string }) => void): void;
}

let systemIsDark = false;
let queries = new Map<string, FakeQuery>();

/** Installs a mutable OS color scheme and returns the function that changes it while the app runs. */
function installSystem(initialDark: boolean): (dark: boolean) => void {
  systemIsDark = initialDark;
  queries = new Map();
  const queryFor = (media: string): FakeQuery => {
    const existing = queries.get(media);
    if (existing) return existing;
    const listeners = new Set<(event: { matches: boolean; media: string }) => void>();
    const query: FakeQuery = {
      media,
      get matches() {
        return media.includes("prefers-color-scheme: dark") ? systemIsDark : !systemIsDark;
      },
      set matches(_value: boolean) {
        // derived from the system state
      },
      listeners,
      addEventListener: (type, listener) => {
        if (type === "change") listeners.add(listener);
      },
      removeEventListener: (type, listener) => {
        if (type === "change") listeners.delete(listener);
      },
    };
    queries.set(media, query);
    return query;
  };
  vi.spyOn(window, "matchMedia").mockImplementation(
    (media: string) =>
      ({
        ...queryFor(media),
        media,
        onchange: null,
        addListener: () => undefined,
        removeListener: () => undefined,
        dispatchEvent: () => false,
      }) as unknown as MediaQueryList
  );
  return (dark: boolean): void => {
    systemIsDark = dark;
    for (const query of queries.values()) {
      for (const listener of [...query.listeners]) {
        listener({ matches: query.matches, media: query.media });
      }
    }
  };
}

const isDark = (): boolean => document.documentElement.classList.contains("dcf-palette-dark");

async function settle(): Promise<void> {
  for (let turn = 0; turn < 6; turn += 1) await new Promise((resolve) => setTimeout(resolve));
}

async function start(stored?: string): Promise<ThemeModeService> {
  document.documentElement.classList.remove("dcf-palette-dark");
  localStorage.removeItem(STORAGE_KEY);
  if (stored !== undefined) localStorage.setItem(STORAGE_KEY, stored);
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({ providers: [provideDecafDarkMode(DEFAULT_THEME_MODE)] });
  const service = TestBed.inject(ThemeModeService);
  await settle();
  return service;
}

describe("ThemeModeService", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.removeItem(STORAGE_KEY);
    document.documentElement.classList.remove("dcf-palette-dark");
  });

  it("defaults to dark when nothing is stored, with the system in light", async () => {
    installSystem(false);
    const service = await start();
    expect(service.mode()).toBe("dark");
    expect(isDark()).toBe(true);
    expect(localStorage.getItem(STORAGE_KEY)).toBeNull();
  });

  it("keeps the dark default when the system changes while the app runs and nothing was stored", async () => {
    const changeSystem = installSystem(false);
    const service = await start();
    expect(isDark()).toBe(true);
    // The system turns dark and then light: the default dark holds both times.
    changeSystem(true);
    await settle();
    expect(service.mode()).toBe("dark");
    expect(isDark()).toBe(true);
    changeSystem(false);
    await settle();
    expect(service.mode()).toBe("dark");
    expect(isDark()).toBe(true);
    expect(localStorage.getItem(STORAGE_KEY)).toBeNull();
  });

  it("follows the system when system was stored, also when it changes while the app runs", async () => {
    const changeSystem = installSystem(false);
    const service = await start("system");
    expect(service.mode()).toBe("system");
    expect(isDark()).toBe(false);
    expect(localStorage.getItem(STORAGE_KEY)).toBe("system");
    changeSystem(true);
    await settle();
    expect(service.mode()).toBe("system");
    expect(isDark()).toBe(true);
    expect(localStorage.getItem(STORAGE_KEY)).toBe("system");
  });

  it("keeps light when light was stored, also when the system changes", async () => {
    const changeSystem = installSystem(true);
    const service = await start("light");
    expect(service.mode()).toBe("light");
    expect(isDark()).toBe(false);
    changeSystem(true);
    await settle();
    expect(isDark()).toBe(false);
    expect(localStorage.getItem(STORAGE_KEY)).toBe("light");
  });

  it("stores system and follows it when chosen, and keeps light and dark as chosen", async () => {
    const changeSystem = installSystem(false);
    const service = await start();
    await service.setMode("system");
    expect(service.mode()).toBe("system");
    expect(localStorage.getItem(STORAGE_KEY)).toBe("system");
    expect(isDark()).toBe(false);
    changeSystem(true);
    await settle();
    expect(isDark()).toBe(true);
    await service.setMode("light");
    expect(service.mode()).toBe("light");
    expect(localStorage.getItem(STORAGE_KEY)).toBe("light");
    expect(isDark()).toBe(false);
    changeSystem(false);
    await settle();
    expect(isDark()).toBe(false);
    await service.setMode("dark");
    expect(service.mode()).toBe("dark");
    expect(localStorage.getItem(STORAGE_KEY)).toBe("dark");
    expect(isDark()).toBe(true);
    changeSystem(true);
    await settle();
    expect(isDark()).toBe(true);
  });
});
