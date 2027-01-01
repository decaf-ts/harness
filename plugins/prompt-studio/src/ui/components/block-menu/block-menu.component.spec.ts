/**
 * @module harness-prompt-studio/ui/components/block-menu/spec
 * @summary Block menus: Add Block offers Text and Data (Data disabled until spec 3); the block
 * actions offer Move up and Move down for the keyboard.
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
import { DcfHarnessPromptStudioBlockMenuComponent } from "./block-menu.component";

function translate(): void {
  const service = TestBed.inject(TranslateService);
  const base = appEn as unknown as { harness?: Record<string, unknown> };
  service.setTranslation("en", {
    ...(appEn as object),
    harness: { ...(base.harness ?? {}), ...pluginEn.harness },
  });
  service.use("en");
}

describe("DcfHarnessPromptStudioBlockMenuComponent", () => {
  let fixture: ComponentFixture<DcfHarnessPromptStudioBlockMenuComponent>;

  beforeEach(() => {
    document.body.replaceChildren();
    TestBed.configureTestingModule({
      imports: [DcfHarnessPromptStudioBlockMenuComponent],
      providers: [provideTranslateService({ parser: provideTranslateParser(I18nParser) })],
    });
    translate();
    fixture = TestBed.createComponent(DcfHarnessPromptStudioBlockMenuComponent);
    document.body.appendChild(fixture.nativeElement);
    fixture.componentRef.setInput("mode", "add");
    fixture.detectChanges();
  });

  afterEach(() => {
    fixture?.destroy();
    document.body.replaceChildren();
  });

  it("[C3] Add Block offers Text and Data, and Data is disabled", () => {
    const chosen: string[] = [];
    fixture.componentInstance.selectEvent.subscribe((action) => chosen.push(action));
    const host = fixture.nativeElement as HTMLElement;
    host.querySelector<HTMLButtonElement>('[data-testid="prompt-studio-add-block"] button')!.click();
    fixture.detectChanges();
    const text = document.body.querySelector<HTMLButtonElement>(
      '[data-testid="prompt-studio-block-menu-text"]'
    );
    const data = document.body.querySelector<HTMLButtonElement>(
      '[data-testid="prompt-studio-block-menu-data"]'
    );
    expect(text).not.toBeNull();
    expect(data).not.toBeNull();
    expect(text?.textContent).toContain("Text");
    expect(data?.textContent).toContain("Data");
    expect(data?.disabled).toBe(true);
    expect(
      document.body.querySelector('[data-testid="prompt-studio-block-menu-data-hint"]')?.textContent
    ).toBe("Available soon");
    data!.click();
    expect(chosen).toEqual([]);
    text!.click();
    expect(chosen).toEqual(["text"]);
  });

  it("[C5] block actions offer Move up and Move down, refused at the edges", () => {
    const chosen: string[] = [];
    fixture.componentInstance.selectEvent.subscribe((action) => chosen.push(action));
    fixture.componentRef.setInput("mode", "block");
    fixture.componentRef.setInput("canMoveUp", false);
    fixture.componentRef.setInput("canMoveDown", true);
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;
    host.querySelector<HTMLButtonElement>('[data-testid="prompt-studio-block-actions"] button')!.click();
    fixture.detectChanges();
    const up = document.body.querySelector<HTMLButtonElement>('[data-testid="prompt-studio-block-menu-up"]');
    const down = document.body.querySelector<HTMLButtonElement>(
      '[data-testid="prompt-studio-block-menu-down"]'
    );
    expect(up?.textContent).toContain("Move up");
    expect(down?.textContent).toContain("Move down");
    expect(up?.disabled).toBe(true);
    expect(down?.disabled).toBe(false);
    down!.click();
    expect(chosen).toEqual(["down"]);
  });
});
