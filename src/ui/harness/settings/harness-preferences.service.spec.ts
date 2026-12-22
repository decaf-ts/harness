import { TestBed } from "@angular/core/testing";
import { TranslateService, provideTranslateService } from "@ngx-translate/core";
import { DCF_LANG_STORAGE_KEY, NgxStorage } from "@decaf-ts/for-angular";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { HARNESS_PREFERENCES_API } from "./harness-preferences-api";
import { HarnessPreferencesService } from "./harness-preferences.service";

describe("HarnessPreferencesService general preferences", () => {
  const updateSettings = vi.fn(async (values: Record<string, unknown>) => ({ values }));
  let translate: TranslateService;

  async function start(preferences: Record<string, unknown>): Promise<HarnessPreferencesService> {
    updateSettings.mockClear();
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService({ lang: "en" }),
        {
          provide: HARNESS_PREFERENCES_API,
          useValue: { settings: async () => ({ values: { preferences } }), providerDefault: async () => null, updateSettings },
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
    expect(updateSettings).not.toHaveBeenCalled();
  });

  it("stores the language picked with the button of the sidebar, and nothing else changes", async () => {
    const service = await start({ fontSize: 18 });
    expect(updateSettings).not.toHaveBeenCalled();
    translate.use("pt");
    await vi.waitFor(() => expect(service.general().language).toBe("pt"));
    expect(updateSettings).toHaveBeenCalledTimes(1);
    expect(service.general().fontSize).toBe(18);
  });
});
