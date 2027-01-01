/**
 * @module harness-prompt-studio/ui/components/fingerprint/spec
 * @summary Fingerprint line: shows the SHA-256 hash of the composed prompt.
 */
import { TestBed } from "@angular/core/testing";
import { TranslateService, provideTranslateParser, provideTranslateService } from "@ngx-translate/core";
import { I18nParser } from "@decaf-ts/for-angular";
import { en as appEn } from "@harness/testing/catalogs";
import { describe, expect, it } from "vitest";
import pluginEn from "../../i18n/en.json";
import { DcfHarnessPromptStudioFingerprintComponent } from "./fingerprint.component";

function translate(): void {
  const service = TestBed.inject(TranslateService);
  const base = appEn as unknown as { harness?: Record<string, unknown> };
  service.setTranslation("en", {
    ...(appEn as object),
    harness: { ...(base.harness ?? {}), ...pluginEn.harness },
  });
  service.use("en");
}

describe("DcfHarnessPromptStudioFingerprintComponent", () => {
  it("shows the SHA-256 label and the hash text", () => {
    TestBed.configureTestingModule({
      imports: [DcfHarnessPromptStudioFingerprintComponent],
      providers: [provideTranslateService({ parser: provideTranslateParser(I18nParser) })],
    });
    translate();
    const fixture = TestBed.createComponent(DcfHarnessPromptStudioFingerprintComponent);
    fixture.componentRef.setInput("hash", "abc123");
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;
    expect(host.querySelector('[data-testid="prompt-studio-fingerprint-hash"]')?.textContent?.trim()).toBe(
      "abc123"
    );
    expect(host.textContent).toContain("SHA-256");
    fixture.destroy();
  });
});
