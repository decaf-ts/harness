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

  it("keeps the actions button in the row when the name is very long", () => {
    fixture.componentRef.setInput("item", {
      id: "p1",
      kind: "prompt",
      name: `A very long prompt name ${"with many words ".repeat(20)}`,
      count: 12,
      countKey: "completionsCount",
    });
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;
    expect(host.classList.contains("block")).toBe(true);
    expect(host.classList.contains("w-full")).toBe(true);
    expect(host.classList.contains("min-w-0")).toBe(true);
    const open = host.querySelector('[data-action="open"]')!;
    expect(open.classList.contains("min-w-0")).toBe(true);
    expect(open.classList.contains("flex-1")).toBe(true);
    const more = host.querySelector('[data-action="menu"]')!;
    expect(more.classList.contains("shrink-0")).toBe(true);
    const name = host.querySelector('[data-slot="row-name"]')!;
    expect(name.classList.contains("truncate")).toBe(true);
    expect(name.classList.contains("min-w-0")).toBe(true);
  });

  it("shows the items count of a dataset and offers the dataset actions menu", () => {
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
    const menu = host.querySelector<HTMLButtonElement>('[data-action="menu"] button');
    expect(menu).not.toBeNull();
    const emitted: { id: string; kind: string }[] = [];
    fixture.componentInstance.menuEvent.subscribe((event) => emitted.push(event));
    menu!.click();
    expect(emitted.at(-1)).toMatchObject({ id: "d1", kind: "dataset" });
  });
});
