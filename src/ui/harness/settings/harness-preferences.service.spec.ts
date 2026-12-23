import { TestBed } from "@angular/core/testing";
import { TranslateService, provideTranslateService } from "@ngx-translate/core";
import { DCF_LANG_STORAGE_KEY, NgxStorage } from "@decaf-ts/for-angular";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { HARNESS_PREFERENCES_API } from "./harness-preferences-api";
import { HARNESS_PROVIDERS_API } from "./harness-providers-api";
import type { HarnessGeneralValues, HarnessWorkspaceValues } from "./harness-preferences-api";
import { HarnessPreferencesService } from "./harness-preferences.service";
import { GENERAL_VALUES, WORKSPACE_VALUES } from "../testing/general-values";

describe("HarnessPreferencesService general preferences", () => {
  let stored: HarnessGeneralValues;
  const saveGeneralSettings = vi.fn(async (values: Partial<HarnessGeneralValues>) => (stored = { ...stored, ...values }));
  const generalSettings = vi.fn(async () => stored);
  const workspaceSettings = vi.fn(async (): Promise<HarnessWorkspaceValues> => ({ ...WORKSPACE_VALUES, sidebarActions: "list" }));
  const saveWorkspaceSettings = vi.fn(async (values: Partial<HarnessWorkspaceValues>) => ({ ...WORKSPACE_VALUES, ...values }));
  let translate: TranslateService;

  async function start(preferences: Partial<HarnessGeneralValues>): Promise<HarnessPreferencesService> {
    saveGeneralSettings.mockClear();
    stored = { ...GENERAL_VALUES, ...preferences };
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService({ lang: "en" }),
        { provide: HARNESS_PROVIDERS_API, useValue: { providerDefault: async () => null } },
        {
          provide: HARNESS_PREFERENCES_API,
          useValue: {
            settings: async () => ({ values: { branding: { logoVersion: 2 } } }),
            generalDefaults: GENERAL_VALUES,
            workspaceDefaults: WORKSPACE_VALUES,
            workspaceSettings,
            saveWorkspaceSettings,
            generalSettings,
            saveGeneralSettings,
          },
        },
      ],
    });
    translate = TestBed.inject(TranslateService);
    const service = TestBed.inject(HarnessPreferencesService);
    await service.refresh();
    TestBed.tick();
    return service;
  }

  beforeEach(() => vi.spyOn(NgxStorage, "set").mockResolvedValue(undefined as never));

  it("uses the stored language and keeps it for the next start, without writing it back", async () => {
    await start({ language: "pt" });
    expect(translate.currentLang).toBe("pt");
    expect(NgxStorage.set).toHaveBeenCalledWith(DCF_LANG_STORAGE_KEY, "pt");
    expect(saveGeneralSettings).not.toHaveBeenCalled();
  });

  it("follows the browser when the language is empty, without storing a choice", async () => {
    const languages = vi.spyOn(navigator, "languages", "get").mockReturnValue(["fr-FR", "pt-BR", "en"]);
    const service = await start({});
    expect(translate.currentLang).toBe("pt");
    await service.saveGeneral({ language: "en" });
    TestBed.tick();
    expect(translate.currentLang).toBe("en");
    await service.saveGeneral({ language: "" });
    TestBed.tick();
    expect(translate.currentLang).toBe("pt");
    expect(NgxStorage.set).toHaveBeenLastCalledWith(DCF_LANG_STORAGE_KEY, "pt");
    expect(saveGeneralSettings).toHaveBeenCalledTimes(2);
    expect(service.general().language).toBe("");
    languages.mockReturnValue(["fr"]);
    await service.saveGeneral({ language: "" });
    TestBed.tick();
    expect(translate.currentLang).toBe("en");
    languages.mockRestore();
  });

  it("stores the language picked with the button of the sidebar, and nothing else changes", async () => {
    const service = await start({ fontSize: 18 });
    expect(saveGeneralSettings).not.toHaveBeenCalled();
    translate.use("pt");
    await vi.waitFor(() => expect(service.general().language).toBe("pt"));
    expect(saveGeneralSettings).toHaveBeenCalledTimes(1);
    expect(saveGeneralSettings).toHaveBeenCalledWith({ language: "pt" });
    expect(service.general().fontSize).toBe(18);
  });

  it("reads and saves the workspace settings, and keeps their defaults when they do not answer", async () => {
    const service = await start({});
    expect(service.workspace().sidebarActions).toBe("list");
    await service.saveWorkspace({ sidebarCollapse: "hidden" });
    expect(saveWorkspaceSettings).toHaveBeenCalledWith({ sidebarCollapse: "hidden" });
    expect(service.workspace()).toEqual({ ...WORKSPACE_VALUES, sidebarCollapse: "hidden" });
    TestBed.resetTestingModule();
    workspaceSettings.mockRejectedValueOnce(new Error("404"));
    expect((await start({})).workspace()).toEqual(WORKSPACE_VALUES);
  });

  it("keeps the defaults and the logo while the core plugin is off", async () => {
    generalSettings.mockRejectedValueOnce(new Error("404"));
    const languages = vi.spyOn(navigator, "languages", "get").mockReturnValue(["pt"]);
    const service = await start({ fontSize: 18 });
    expect(translate.currentLang).toBe("en");
    languages.mockRestore();
    expect(service.general()).toEqual(GENERAL_VALUES);
    expect(service.logoVersion()).toBe(2);
    translate.use("pt");
    await Promise.resolve();
    expect(saveGeneralSettings).not.toHaveBeenCalled();
  });
});

describe("HarnessPreferencesService font size", () => {
  const inline = () => document.documentElement.style.getPropertyValue("--dcf-font-size");
  let stored: HarnessGeneralValues;

  async function start(preferences: Partial<HarnessGeneralValues>): Promise<HarnessPreferencesService> {
    TestBed.resetTestingModule();
    stored = { ...GENERAL_VALUES, ...preferences };
    TestBed.configureTestingModule({
      providers: [
        { provide: HARNESS_PROVIDERS_API, useValue: { providerDefault: async () => null } },
        {
          provide: HARNESS_PREFERENCES_API,
          useValue: {
            settings: async () => ({ values: {} }),
            generalDefaults: GENERAL_VALUES,
            workspaceDefaults: WORKSPACE_VALUES,
            workspaceSettings: async () => WORKSPACE_VALUES,
            saveWorkspaceSettings: vi.fn(),
            generalSettings: async () => stored,
            saveGeneralSettings: async (values: Partial<HarnessGeneralValues>) => (stored = { ...stored, ...values }),
          },
        },
      ],
    });
    const service = TestBed.inject(HarnessPreferencesService);
    await service.refresh();
    TestBed.tick();
    return service;
  }

  afterEach(() => document.documentElement.style.removeProperty("--dcf-font-size"));

  it("leaves no inline value at the default and drives the base size otherwise", async () => {
    const service = await start({ fontSize: 14 });
    expect(inline()).toBe("");
    await service.saveGeneral({ fontSize: 18 });
    TestBed.tick();
    expect(inline()).toBe("1.125rem");
    await service.saveGeneral({ fontSize: 14 });
    TestBed.tick();
    expect(inline()).toBe("");
  });

  it("drops the override when the service dies, so specs share the document", async () => {
    await start({ fontSize: 20 });
    expect(inline()).toBe("1.25rem");
    TestBed.resetTestingModule();
    TestBed.tick();
    expect(inline()).toBe("");
  });

  it("never sends a touch screen below 16px", async () => {
    const coarse = vi.spyOn(window, "matchMedia").mockImplementation(
      (query) =>
        ({
          matches: query === "(pointer: coarse)",
          media: query,
          onchange: null,
          addListener: () => undefined,
          removeListener: () => undefined,
          addEventListener: () => undefined,
          removeEventListener: () => undefined,
          dispatchEvent: () => false,
        }) as MediaQueryList
    );
    try {
      await start({ fontSize: 12 });
      expect(inline()).toBe("1rem");
      await start({ fontSize: 14 });
      expect(inline()).toBe("");
    } finally {
      coarse.mockRestore();
    }
  });
});
