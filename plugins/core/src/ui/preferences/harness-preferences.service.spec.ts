import { TestBed } from "@angular/core/testing";
import { TranslateService, provideTranslateService } from "@ngx-translate/core";
import { DCF_LANG_STORAGE_KEY, NgxStorage } from "@decaf-ts/for-angular";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { HARNESS_PREFERENCES_API } from "./harness-preferences-api";
import { HARNESS_PROVIDERS_API } from "./harness-providers-api";
import type { HarnessGeneralValues, HarnessWorkspaceValues } from "./harness-preferences-api";
import { HarnessPreferencesService } from "./harness-preferences.service";
import { GENERAL_VALUES, WORKSPACE_VALUES } from "@harness/testing/general-values";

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

  it("tells an unread general settings row from an empty one", async () => {
    const read = await start({ onboarding: "core.onboarding" });
    expect(read.generalLoaded()).toBe(true);
    expect(read.general().onboarding).toBe("core.onboarding");
    TestBed.resetTestingModule();
    generalSettings.mockRejectedValueOnce(new Error("offline"));
    const unread = await start({ onboarding: "core.onboarding" });
    expect(unread.generalLoaded()).toBe(false);
    expect(unread.general().onboarding).toBe("");
  });

  it("answers the general settings alone before the other settings answer", async () => {
    const never = new Promise<never>(() => undefined);
    TestBed.resetTestingModule();
    stored = { ...GENERAL_VALUES, onboarding: "providers.onboarding" };
    const settings = vi.fn(() => never);
    const workspace = vi.fn(() => never);
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService({ lang: "en" }),
        { provide: HARNESS_PROVIDERS_API, useValue: { providerDefault: () => never } },
        {
          provide: HARNESS_PREFERENCES_API,
          useValue: {
            settings,
            generalDefaults: GENERAL_VALUES,
            workspaceDefaults: WORKSPACE_VALUES,
            workspaceSettings: workspace,
            saveWorkspaceSettings,
            generalSettings,
            saveGeneralSettings,
          },
        },
      ],
    });
    const service = TestBed.inject(HarnessPreferencesService);
    await service.generalReady;
    expect(service.generalLoaded()).toBe(true);
    expect(service.general().onboarding).toBe("providers.onboarding");
    await Promise.resolve();
    expect(settings).toHaveBeenCalledTimes(1);
    expect(workspace).toHaveBeenCalledTimes(1);
  });

  it("reads the general settings again when refresh is called again", async () => {
    const service = await start({ onboarding: "" });
    const before = generalSettings.mock.calls.length;
    generalSettings.mockResolvedValueOnce({ ...GENERAL_VALUES, onboarding: "core.onboarding" });
    await service.refresh();
    expect(generalSettings.mock.calls.length).toBe(before + 1);
    expect(service.general().onboarding).toBe("core.onboarding");
    expect(service.generalLoaded()).toBe(true);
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
  const { style } = document.documentElement;
  const inline = () => ["--dcf-font-size-narrow", "--dcf-font-size-wide"].map((name) => style.getPropertyValue(name));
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

  it("leaves no inline value at the defaults and writes each size on its own variable", async () => {
    const service = await start({});
    expect(inline()).toEqual(["", ""]);
    await service.saveGeneral({ fontSize: 18 });
    TestBed.tick();
    expect(inline()).toEqual(["1.125rem", ""]);
    await service.saveGeneral({ fontSize: 14, wideFontSize: 20 });
    TestBed.tick();
    expect(inline()).toEqual(["", "1.25rem"]);
    // The stylesheet picks one of them: an inline value of its own would beat the width of the window.
    expect(style.getPropertyValue("--dcf-font-size")).toBe("");
  });

  it("drops the overrides when the service dies, so specs share the document", async () => {
    await start({ fontSize: 20, wideFontSize: 22 });
    expect(inline()).toEqual(["1.25rem", "1.375rem"]);
    TestBed.resetTestingModule();
    TestBed.tick();
    expect(inline()).toEqual(["", ""]);
  });
});
