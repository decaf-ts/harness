/**
 * @module harness-voice/ui/helpers/draw-card
 * @description Draws one card of the voice settings alone, for its spec: English texts, a fake server and a fake browser.
 */
import type { Type } from "@angular/core";
import { TestBed, type ComponentFixture } from "@angular/core/testing";
import { provideRouter } from "@angular/router";
import { I18nParser } from "@decaf-ts/for-angular";
import { TranslateService, provideTranslateParser, provideTranslateService } from "@ngx-translate/core";
import { vi } from "vitest";
import en from "../i18n/en.json";
import { VOICE_CONFIRM } from "../services/confirm";
import { DcfHarnessVoiceSettingsService } from "../services/settings.service";
import { VOICE_SETTINGS_TRANSPORT } from "../transport/voice.client";
import { fakeBrowser, server } from "./fakes";

/** Draws the card and, unless `load` is false, reads the settings; `vi.unstubAllGlobals()` takes the browser away. */
export async function drawCard<T>(component: Type<T>, { api = server(), browser = fakeBrowser(), load = true } = {}) {
  const confirm = vi.fn<(title: string, message: string) => Promise<boolean>>();
  TestBed.configureTestingModule({
    providers: [
      provideTranslateService({ parser: provideTranslateParser(I18nParser) }),
      provideRouter([{ path: "**", children: [] }]),
      { provide: VOICE_SETTINGS_TRANSPORT, useValue: api },
      { provide: VOICE_CONFIRM, useValue: confirm },
    ],
  });
  const translate = TestBed.inject(TranslateService);
  translate.setTranslation("en", en);
  translate.use("en");
  const store = TestBed.inject(DcfHarnessVoiceSettingsService);
  if (load) await store.load();
  const fixture: ComponentFixture<T> = TestBed.createComponent(component);
  const host = fixture.nativeElement as HTMLElement;

  const id = <E extends HTMLElement = HTMLElement>(testid: string): E | null =>
    host.querySelector<E>(`[data-testid="${testid}"]`);
  const text = (element: Element | null): string => element?.textContent?.replace(/\s+/g, " ").trim() ?? "";
  const card = {
    fixture,
    host,
    api,
    browser,
    confirm,
    store,
    id,
    text,
    /** The texts of the alerts on the screen. */
    alerts: (): string[] => [...host.querySelectorAll('[role="alert"]')].map(text),
    /** The native button of a library button; `row` is the test id of what holds it. */
    button: (testid: string, row?: string): HTMLButtonElement | null =>
      (row ? id(row) : host)?.querySelector<HTMLButtonElement>(`[data-testid="${testid}"] button`) ?? null,
    /** The native field of a library field, by its name without `voice-`. */
    field: (name: string): HTMLInputElement | null => host.querySelector<HTMLInputElement>(`input[name="voice-${name}"]`),
    /** Draws again until `check` passes. */
    until: (check: () => void): Promise<void> =>
      vi.waitFor(() => {
        fixture.detectChanges();
        check();
      }, 4000),
    /** Lets what was asked end, for the checks that something did not happen. */
    settle: async (): Promise<void> => {
      for (let turn = 0; turn < 8; turn += 1) {
        fixture.detectChanges();
        await new Promise((resolve) => setTimeout(resolve));
      }
    },
    /** Writes in a field as a user does. */
    type: (name: string, value: string): void => {
      const input = card.field(name)!;
      input.value = value;
      input.dispatchEvent(new Event("input", { bubbles: true }));
      input.dispatchEvent(new Event("change", { bubbles: true }));
      fixture.detectChanges();
    },
  };
  await card.settle();
  return card;
}
