/**
 * @module harness-voice/ui/components/section/section.component.spec
 * @summary The cards of each engine, in order, on a fake server and a fake browser.
 */
import { TestBed } from "@angular/core/testing";
import { provideRouter } from "@angular/router";
import { I18nParser } from "@decaf-ts/for-angular";
import { provideTranslateParser, provideTranslateService } from "@ngx-translate/core";
import { afterEach, describe, expect, it, vi } from "vitest";
import { fakeBrowser, server } from "../../helpers/fakes";
import { VOICE_CONFIRM } from "../../services/confirm";
import { DcfHarnessVoiceSettingsService } from "../../services/settings.service";
import { VOICE_SETTINGS_TRANSPORT, VOICE_TRANSPORT } from "../../transport/voice.client";
import { DcfHarnessVoiceSectionComponent } from "./section.component";

afterEach(() => vi.unstubAllGlobals());

describe("DcfHarnessVoiceSectionComponent", () => {
  it("shows the cards of each engine in order and keeps a card that stays", async () => {
    fakeBrowser();
    const api = server();
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService({ parser: provideTranslateParser(I18nParser) }),
        provideRouter([]),
        { provide: VOICE_SETTINGS_TRANSPORT, useValue: api },
        { provide: VOICE_TRANSPORT, useValue: api },
        { provide: VOICE_CONFIRM, useValue: vi.fn() },
      ],
    });
    const fixture = TestBed.createComponent(DcfHarnessVoiceSectionComponent);
    const host = fixture.nativeElement as HTMLElement;
    const store = TestBed.inject(DcfHarnessVoiceSettingsService);
    const drawn = (): string[] =>
      [...host.children].map((card) => card.tagName.toLowerCase().replace("ngx-decaf-harness-voice-", ""));
    fixture.detectChanges();
    expect(drawn()).toEqual([]);

    await store.load();
    fixture.detectChanges();
    const microphone = host.querySelector("ngx-decaf-harness-voice-microphone");
    for (const [backend, engineCards] of [
      ["native", []],
      ["browser", []],
      ["whisper", ["models", "acceleration"]],
      ["parakeet", ["models"]],
      ["remote", []],
    ] as const) {
      await store.save({ backend });
      fixture.detectChanges();
      expect([backend, drawn()]).toEqual([backend, ["health", "recognition", ...engineCards, "microphone", "shortcut"]]);
    }
    expect(host.querySelector("ngx-decaf-harness-voice-microphone")).toBe(microphone);
    fixture.destroy();
  });
});
