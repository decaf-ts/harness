import { TestBed } from "@angular/core/testing";
import { TranslateService, provideTranslateService } from "@ngx-translate/core";
import { DCF_LANG_STORAGE_KEY, NgxStorage } from "@decaf-ts/for-angular";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_HARNESS_GENERAL_VALUES, HARNESS_PREFERENCES_API } from "./harness-preferences-api";
import type { HarnessGeneralValues } from "./harness-preferences-api";
import { HarnessPreferencesService } from "./harness-preferences.service";

describe("HarnessPreferencesService general preferences", () => {
  let stored: HarnessGeneralValues;
  const saveGeneralSettings = vi.fn(async (values: Partial<HarnessGeneralValues>) => (stored = { ...stored, ...values }));
  const generalSettings = vi.fn(async () => stored);
  let translate: TranslateService;

  async function start(preferences: Partial<HarnessGeneralValues>): Promise<HarnessPreferencesService> {
    saveGeneralSettings.mockClear();
    stored = { ...DEFAULT_HARNESS_GENERAL_VALUES, ...preferences };
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService({ lang: "en" }),
        {
          provide: HARNESS_PREFERENCES_API,
          useValue: {
            settings: async () => ({ values: { branding: { logoVersion: 2 } } }),
            generalSettings,
            providerDefault: async () => null,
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

  it("stores the language picked with the button of the sidebar, and nothing else changes", async () => {
    const service = await start({ fontSize: 18 });
    expect(saveGeneralSettings).not.toHaveBeenCalled();
    translate.use("pt");
    await vi.waitFor(() => expect(service.general().language).toBe("pt"));
    expect(saveGeneralSettings).toHaveBeenCalledTimes(1);
    expect(saveGeneralSettings).toHaveBeenCalledWith({ language: "pt" });
    expect(service.general().fontSize).toBe(18);
  });

  it("keeps the defaults and the logo while the settings plugin is off", async () => {
    generalSettings.mockRejectedValueOnce(new Error("404"));
    const service = await start({ fontSize: 18 });
    expect(service.general()).toEqual(DEFAULT_HARNESS_GENERAL_VALUES);
    expect(service.logoVersion()).toBe(2);
    translate.use("pt");
    await Promise.resolve();
    expect(saveGeneralSettings).not.toHaveBeenCalled();
  });
});
