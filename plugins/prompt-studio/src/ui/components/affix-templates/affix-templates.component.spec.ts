/**
 * @module harness-prompt-studio/ui/components/affix-templates/spec
 * @summary Affixation templates: each inline pair and each block marker fills the prefix and
 * suffix it declares, and a disabled component emits nothing.
 */
import { TestBed, type ComponentFixture } from "@angular/core/testing";
import { I18nParser } from "@decaf-ts/for-angular";
import {
  TranslateService,
  provideTranslateParser,
  provideTranslateService,
} from "@ngx-translate/core";
import { en as appEn } from "@harness/testing/catalogs";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import pluginEn from "../../i18n/en.json";
import { DcfHarnessPromptStudioAffixTemplatesComponent } from "./affix-templates.component";

function translate(): void {
  const service = TestBed.inject(TranslateService);
  const base = appEn as unknown as { harness?: Record<string, unknown> };
  service.setTranslation("en", {
    ...(appEn as object),
    harness: { ...(base.harness ?? {}), ...pluginEn.harness },
  });
  service.use("en");
}

describe("DcfHarnessPromptStudioAffixTemplatesComponent", () => {
  let fixture: ComponentFixture<DcfHarnessPromptStudioAffixTemplatesComponent>;

  const mount = (kind: "inline" | "block"): HTMLElement => {
    fixture = TestBed.createComponent(DcfHarnessPromptStudioAffixTemplatesComponent);
    fixture.componentRef.setInput("kind", kind);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  };

  beforeEach(() => {
    document.body.replaceChildren();
    TestBed.configureTestingModule({
      imports: [DcfHarnessPromptStudioAffixTemplatesComponent],
      providers: [provideTranslateService({ parser: provideTranslateParser(I18nParser) })],
    });
    translate();
  });

  afterEach(() => {
    fixture?.destroy();
    document.body.replaceChildren();
  });

  it("[C9] each inline affixation template fills prefix and suffix with its pair", () => {
    const host = mount("inline");
    const picked: Array<{ prefix: string; suffix: string }> = [];
    fixture.componentInstance.pickEvent.subscribe((event) => picked.push(event));
    const expected: Array<[string, string, string]> = [
      ["square", "[", "]"],
      ["double-square", "[[", "]]"],
      ["curly", "{", "}"],
      ["double-curly", "{{", "}}"],
      ["ticks", "'", "'"],
      ["triple-ticks", "'''", "'''"],
      ["quotes", '"', '"'],
      ["triple-quotes", '"""', '"""'],
    ];
    for (const [id, prefix, suffix] of expected) {
      const button = host.querySelector<HTMLButtonElement>(
        `[data-testid="prompt-studio-affix-${id}"] button`
      );
      expect(button, id).not.toBeNull();
      expect(button?.textContent?.trim().length, id).toBeGreaterThan(0);
      button!.click();
      fixture.detectChanges();
      expect(picked[picked.length - 1], id).toEqual({ prefix, suffix });
    }
    expect(picked).toHaveLength(expected.length);
  });

  it("[C10] each block template fills prefix and suffix with its marker on its own line", () => {
    const host = mount("block");
    const picked: Array<{ prefix: string; suffix: string }> = [];
    fixture.componentInstance.pickEvent.subscribe((event) => picked.push(event));
    const expected: Array<[string, string]> = [
      ["dashed", "---"],
      ["double", "==="],
      ["starred", "***"],
      ["quoted", '"""'],
    ];
    for (const [id, marker] of expected) {
      const button = host.querySelector<HTMLButtonElement>(
        `[data-testid="prompt-studio-affix-${id}"] button`
      );
      expect(button, id).not.toBeNull();
      button!.click();
      fixture.detectChanges();
      expect(picked[picked.length - 1], id).toEqual({
        prefix: `${marker}\n`,
        suffix: `\n${marker}`,
      });
    }
    expect(picked).toHaveLength(expected.length);
  });

  it("emits nothing while disabled", () => {
    const host = mount("inline");
    const picked: unknown[] = [];
    fixture.componentInstance.pickEvent.subscribe((event) => picked.push(event));
    fixture.componentRef.setInput("disabled", true);
    fixture.detectChanges();
    const button = host.querySelector<HTMLButtonElement>(
      '[data-testid="prompt-studio-affix-square"] button'
    );
    expect(button?.disabled).toBe(true);
    button!.click();
    expect(picked).toEqual([]);
  });
});
