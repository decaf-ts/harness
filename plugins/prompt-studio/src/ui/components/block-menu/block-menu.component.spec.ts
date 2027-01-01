/**
 * @module harness-prompt-studio/ui/components/block-menu/spec
 * @summary Block menus: Add Block offers Text and Data (both enabled); the block actions offer
 * Move up, Move down and Execute for all variants or items.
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

  it("[C3] Add Block offers Text and Data, both enabled", () => {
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
    expect(data?.disabled).toBe(false);
    expect(
      document.body.querySelector('[data-testid="prompt-studio-block-menu-data-hint"]')
    ).toBeNull();
    data!.click();
    fixture.detectChanges();
    host.querySelector<HTMLButtonElement>('[data-testid="prompt-studio-add-block"] button')!.click();
    fixture.detectChanges();
    document.body
      .querySelector<HTMLButtonElement>('[data-testid="prompt-studio-block-menu-text"]')!
      .click();
    expect(chosen).toEqual(["data", "text"]);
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

  it("[C26] block actions offer Execute for all variants or items", () => {
    const chosen: string[] = [];
    fixture.componentInstance.selectEvent.subscribe((action) => chosen.push(action));
    fixture.componentRef.setInput("mode", "block");
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;
    host.querySelector<HTMLButtonElement>('[data-testid="prompt-studio-block-actions"] button')!.click();
    fixture.detectChanges();
    const execute = document.body.querySelector<HTMLButtonElement>(
      '[data-testid="prompt-studio-block-menu-execute"]'
    );
    expect(execute?.textContent).toContain("Execute for all variants");
    execute!.click();
    expect(chosen).toEqual(["execute"]);
  });
});
