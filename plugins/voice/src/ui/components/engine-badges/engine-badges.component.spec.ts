/**
 * @module harness-voice/ui/components/engine-badges/engine-badges.component.spec
 * @summary The badges of a field and the phrase a screen reader hears.
 */
import { TestBed } from "@angular/core/testing";
import { I18nParser } from "@decaf-ts/for-angular";
import { TranslateService, provideTranslateParser, provideTranslateService } from "@ngx-translate/core";
import { describe, expect, it } from "vitest";
import en from "../../i18n/en.json";
import { DcfHarnessVoiceEngineBadgesComponent } from "./engine-badges.component";

function draw(field: string): HTMLElement {
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: [provideTranslateService({ parser: provideTranslateParser(I18nParser) })],
  });
  const translate = TestBed.inject(TranslateService);
  translate.setTranslation("en", en);
  translate.use("en");
  const fixture = TestBed.createComponent(DcfHarnessVoiceEngineBadgesComponent);
  fixture.componentRef.setInput("field", field);
  fixture.detectChanges();
  return fixture.nativeElement as HTMLElement;
}

describe("DcfHarnessVoiceEngineBadgesComponent", () => {
  it("shows one badge for each engine of the field and says them in one phrase", () => {
    const host = draw("language");
    expect([...host.querySelectorAll("[data-engine]")].map((badge) => badge.textContent!.trim())).toEqual([
      "for-os",
      "Browser",
      "Whisper",
      "OpenAI",
    ]);
    expect(host.querySelector(".sr-only")!.textContent!.trim()).toBe("Applies to: for-os, Browser, Whisper, OpenAI");
  });

  it("draws nothing for a field every engine uses", () => {
    const host = draw("backend");
    expect(host.children).toHaveLength(0);
    expect(host.textContent!.trim()).toBe("");
  });
});
