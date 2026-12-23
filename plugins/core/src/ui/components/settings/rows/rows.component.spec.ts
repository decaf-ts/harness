import { SlicePipe } from "@angular/common";
import { Component, signal, viewChild } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import type { ComponentFixture } from "@angular/core/testing";
import { provideRouter } from "@angular/router";
import { provideTranslateService } from "@ngx-translate/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DcfHarnessSettingsRowsComponent } from "./rows.component";

const rowsOf = (length: number) => Array.from({ length }, (_, id) => ({ id, on: false }));

@Component({
  imports: [DcfHarnessSettingsRowsComponent, SlicePipe],
  template: `<ngx-decaf-harness-settings-rows #list [rows]="rows()">
    @for (row of rows() | slice: 0 : list.count(); track row.id) {
      <div role="listitem"><button type="button">{{ row.id }} {{ row.on }}</button></div>
    }
  </ngx-decaf-harness-settings-rows>`,
})
class HostComponent {
  readonly rows = signal(rowsOf(120));
  readonly list = viewChild.required(DcfHarnessSettingsRowsComponent);
}

describe("DcfHarnessSettingsRowsComponent", () => {
  let fixture: ComponentFixture<HostComponent>;
  let root: HTMLElement;
  const drawn = (): HTMLElement[] => [...root.querySelectorAll<HTMLElement>('ion-list [role="listitem"]')];
  const until = (count: number): Promise<void> =>
    vi.waitFor(() => {
      fixture.detectChanges();
      expect(drawn()).toHaveLength(count);
    });
  const scroller = (): HTMLElement => root.querySelector<HTMLElement>('[data-testid="settings-rows-scroller"]')!;
  /** jsdom has no layout: the box shows 400px of rows of 40px, and is scrolled to its end. */
  const layout = (): void => {
    vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockImplementation(function (this: HTMLElement) {
      return this === scroller() ? 400 : 50;
    });
    vi.spyOn(Element.prototype, "clientHeight", "get").mockReturnValue(400);
    vi.spyOn(Element.prototype, "scrollHeight", "get").mockImplementation(() => drawn().length * 40);
  };
  const scroll = async (target: EventTarget = scroller()): Promise<void> => {
    scroller().scrollTop = scroller().scrollHeight - 400;
    // The element finds its scroll host on its own turn.
    await new Promise((resolve) => setTimeout(resolve, 20));
    target.dispatchEvent(new Event("scroll"));
  };

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [HostComponent],
      providers: [provideTranslateService(), provideRouter([])],
    });
    fixture = TestBed.createComponent(HostComponent);
    root = fixture.nativeElement as HTMLElement;
    // The page scrolls too, as in the application.
    const page = document.body.appendChild(document.createElement("ion-content"));
    page.appendChild(root);
    layout();
  });

  afterEach(() => {
    fixture.destroy();
    document.body.replaceChildren();
    vi.restoreAllMocks();
  });

  it("draws one page and the next ones as it is scrolled, each row once", async () => {
    await until(40);
    await scroll();
    await until(80);
    await scroll();
    await until(120);
    expect(new Set(drawn().map((row) => row.textContent)).size).toBe(120);
    expect(root.querySelector("ion-infinite-scroll")).toBeNull();
  });

  it("follows the scroll of its own box, never the one of the page", async () => {
    await until(40);
    expect(root.querySelector("ion-infinite-scroll")!.closest("ion-content, .ion-content-scroll-host")).toBe(scroller());
    await scroll(document.querySelector("ion-content")!);
    await scroll(document);
    await new Promise((resolve) => setTimeout(resolve, 50));
    fixture.detectChanges();
    expect(drawn()).toHaveLength(40);
    await scroll();
    await until(80);
  });

  it("holds the wheel at its end only while the rows overflow", async () => {
    await until(40);
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(scroller().classList).toContain("overscroll-contain");
    });
    fixture.componentInstance.rows.set(rowsOf(3));
    await until(3);
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(scroller().classList).not.toContain("overscroll-contain");
    });
  });

  it("shows a change of a row in place, with the focus and the pages kept", async () => {
    await until(40);
    await scroll();
    await until(80);
    const button = drawn()[60].querySelector("button")!;
    button.focus();
    fixture.componentInstance.rows.update((rows) => rows.map((row) => (row.id === 60 ? { ...row, on: true } : row)));
    fixture.detectChanges();
    await fixture.whenStable();
    expect(drawn()).toHaveLength(80);
    expect(drawn()[60].textContent).toContain("60 true");
    expect(document.activeElement).toBe(button);
  });

  it("draws a short list whole, restarts on other rows and can draw all of them", async () => {
    fixture.componentInstance.rows.set(rowsOf(3));
    await until(3);
    // Asked in the same turn the rows change, before they are drawn.
    fixture.componentInstance.rows.set(rowsOf(200));
    scroller().scrollTop = 80;
    fixture.componentInstance.list().restart();
    await until(40);
    expect(scroller().scrollTop).toBe(0);
    fixture.componentInstance.list().showAll();
    await until(200);
  });
});
