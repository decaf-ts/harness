/**
 * @module harness-prompt-studio/ui/components/row/spec
 * @summary Row of the side menu: name, count, open and menu events; datasets carry no menu.
 */
import { TestBed, type ComponentFixture } from "@angular/core/testing";
import { I18nParser } from "@decaf-ts/for-angular";
import {
  TranslateService,
  provideTranslateParser,
  provideTranslateService,
} from "@ngx-translate/core";
import { en as appEn } from "@harness/testing/catalogs";
import { beforeEach, describe, expect, it } from "vitest";
import pluginEn from "../../i18n/en.json";
import { DcfHarnessPromptStudioRowComponent } from "./row.component";

function translate(): void {
  const service = TestBed.inject(TranslateService);
  const base = appEn as unknown as {
    harness?: Record<string, unknown>;
  };
  service.setTranslation("en", {
    ...(appEn as object),
    harness: { ...(base.harness ?? {}), ...pluginEn.harness },
  });
  service.use("en");
}

describe("DcfHarnessPromptStudioRowComponent", () => {
  let fixture: ComponentFixture<DcfHarnessPromptStudioRowComponent>;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [DcfHarnessPromptStudioRowComponent],
      providers: [provideTranslateService({ parser: provideTranslateParser(I18nParser) })],
    });
    translate();
    fixture = TestBed.createComponent(DcfHarnessPromptStudioRowComponent);
    fixture.detectChanges();
  });

  it("shows the name and the count and emits open and menu with the anchored button", () => {
    fixture.componentRef.setInput("item", {
      id: "p1",
      kind: "prompt",
      name: "Alpha",
      count: 3,
      countKey: "completionsCount",
    });
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;
    expect(host.querySelector('[data-slot="row-name"]')?.textContent).toContain("Alpha");
    expect(host.querySelector('[data-slot="row-count"]')?.textContent).toContain("3 completions");
    let opened: unknown = null;
    let menu: unknown = null;
    fixture.componentInstance.openEvent.subscribe((event) => (opened = event));
    fixture.componentInstance.menuEvent.subscribe((event) => (menu = event));
    host.querySelector<HTMLButtonElement>('[data-action="open"] button')!.click();
    expect(opened).toEqual({ id: "p1", kind: "prompt" });
    host.querySelector<HTMLButtonElement>('[data-action="menu"] button')!.click();
    expect(menu).toMatchObject({ id: "p1", kind: "prompt", title: "Alpha" });
  });

  it("shows the items count of a dataset and no menu button", () => {
    fixture.componentRef.setInput("item", {
      id: "d1",
      kind: "dataset",
      name: "Tickets",
      count: 7,
      countKey: "itemsCount",
    });
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;
    expect(host.querySelector('[data-slot="row-name"]')?.textContent).toContain("Tickets");
    expect(host.querySelector('[data-slot="row-count"]')?.textContent).toContain("7 items");
    expect(host.querySelector('[data-action="menu"]')).toBeNull();
  });
});
