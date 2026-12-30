import { SlicePipe } from "@angular/common";
import { Component, signal, viewChild } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import type { ComponentFixture } from "@angular/core/testing";
import { By } from "@angular/platform-browser";
import { provideRouter } from "@angular/router";
import { DcfListComponent } from "@decaf-ts/for-angular";
import type { Model } from "@decaf-ts/decorator-validation";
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

@Component({
  imports: [DcfHarnessSettingsRowsComponent, SlicePipe],
  template: `<ngx-decaf-harness-settings-rows #list [rows]="rows()" [theme]="{ scroller: 'h-40 overflow-y-auto' }">
    @for (row of rows() | slice: 0 : list.count(); track row.id) {
      <div role="listitem"><button type="button">{{ row.id }} {{ row.on }}</button></div>
    }
  </ngx-decaf-harness-settings-rows>`,
})
class BoxHostComponent {
  readonly rows = signal(rowsOf(120));
  readonly list = viewChild.required(DcfHarnessSettingsRowsComponent);
}

@Component({
  imports: [DcfHarnessSettingsRowsComponent, SlicePipe],
  template: `<ngx-decaf-harness-settings-rows #list [rows]="rows()" [pageSize]="12">
    @for (row of rows() | slice: 0 : list.count(); track row.id) {
      <div role="listitem"><button type="button">{{ row.id }} {{ row.on }}</button></div>
    }
  </ngx-decaf-harness-settings-rows>`,
})
class PageSizeHostComponent {
  readonly rows = signal(rowsOf(30));
  readonly list = viewChild.required(DcfHarnessSettingsRowsComponent);
}

@Component({
  imports: [DcfHarnessSettingsRowsComponent, SlicePipe],
  host: { "data-long": "" },
  template: `<ngx-decaf-harness-settings-rows #list [rows]="rows()" [pageSize]="12">
    @for (row of rows() | slice: 0 : list.count(); track row.id) {
      <div role="listitem"><button type="button">{{ row.id }} {{ row.on }}</button></div>
    }
  </ngx-decaf-harness-settings-rows>`,
})
class LongHostComponent {
  readonly rows = signal(rowsOf(100));
  readonly list = viewChild.required(DcfHarnessSettingsRowsComponent);
}

@Component({
  imports: [DcfHarnessSettingsRowsComponent, SlicePipe],
  template: `<ngx-decaf-harness-settings-rows #list [rows]="rows()" [total]="total()" [moreError]="error()" (moreEvent)="asked.push(rows().length)">
    @for (row of rows() | slice: 0 : list.count(); track row.id) {
      <div role="listitem">{{ row.id }}</div>
    }
  </ngx-decaf-harness-settings-rows>`,
})
class PagedHostComponent {
  readonly rows = signal(rowsOf(60));
  readonly total = signal(150);
  readonly error = signal<string | null>(null);
  readonly asked: number[] = [];
  readonly list = viewChild.required(DcfHarnessSettingsRowsComponent);
}

type Host = HostComponent | BoxHostComponent | PageSizeHostComponent | LongHostComponent | PagedHostComponent;

describe("DcfHarnessSettingsRowsComponent", () => {
  let fixture: ComponentFixture<Host>;
  let root: HTMLElement;
  let page: HTMLElement;
  let box: HTMLElement | undefined;
  let pageHeight = 400;
  const drawn = (): HTMLElement[] => [...root.querySelectorAll<HTMLElement>('ion-list [role="listitem"]')];
  const until = (count: number): Promise<void> =>
    vi.waitFor(() => {
      fixture.detectChanges();
      expect(drawn()).toHaveLength(count);
    });
  const scroller = (): HTMLElement => root.querySelector<HTMLElement>('[data-testid="settings-rows-scroller"]')!;
  /** jsdom has no layout: the page (and the box, when the list has one) shows `pageHeight` of rows of 40px; the rest is 50px. */
  const layout = (): void => {
    const hosts = (element: Element): boolean => element === page || element === box;
    vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockImplementation(function (this: HTMLElement) {
      return hosts(this) ? pageHeight : 50;
    });
    vi.spyOn(Element.prototype, "clientHeight", "get").mockImplementation(function (this: Element) {
      return hosts(this) ? pageHeight : 50;
    });
    vi.spyOn(Element.prototype, "scrollHeight", "get").mockImplementation(function (this: Element) {
      return hosts(this) ? drawn().length * 40 : 50;
    });
  };
  const scroll = async (target: EventTarget = page): Promise<void> => {
    const host = target instanceof HTMLElement ? target : page;
    host.scrollTop = host.scrollHeight - 400;
    // The element finds its scroll host on its own turn.
    await new Promise((resolve) => setTimeout(resolve, 20));
    target.dispatchEvent(new Event("scroll"));
  };
  const mount = (host: typeof HostComponent | typeof BoxHostComponent | typeof PageSizeHostComponent | typeof LongHostComponent | typeof PagedHostComponent): void => {
    TestBed.configureTestingModule({
      imports: [host],
      providers: [provideTranslateService(), provideRouter([])],
    });
    fixture = TestBed.createComponent(host);
    root = fixture.nativeElement as HTMLElement;
    // The page scrolls too, as in the application. jsdom does not upgrade `ion-content`: give it what Ionic asks.
    page = document.createElement("ion-content");
    Object.assign(page, { getScrollElement: () => Promise.resolve(page) });
    document.body.appendChild(page);
    page.appendChild(root);
    layout();
  };

  beforeEach(() => {
    box = undefined;
    pageHeight = 400;
  });

  afterEach(() => {
    fixture?.destroy();
    document.body.replaceChildren();
    vi.restoreAllMocks();
  });

  it("draws one page and the next ones as it is scrolled, each row once", async () => {
    mount(HostComponent);
    await until(60);
    await scroll();
    await until(120);
    expect(new Set(drawn().map((row) => row.textContent)).size).toBe(120);
    expect(root.querySelector("ion-infinite-scroll")).toBeNull();
  });

  it("follows the scroll of the page, never a box of its own", async () => {
    mount(HostComponent);
    await until(60);
    expect(root.querySelector("ion-infinite-scroll")!.closest("ion-content, .ion-content-scroll-host")).toBe(page);
    expect(scroller().classList).not.toContain("ion-content-scroll-host");
    await scroll();
    await until(120);
  });

  it("shows a change of a row in place, with the focus and the pages kept", async () => {
    mount(HostComponent);
    await until(60);
    await scroll();
    await until(120);
    const button = drawn()[60].querySelector("button")!;
    button.focus();
    fixture.componentInstance.rows.update((rows) => rows.map((row) => (row.id === 60 ? { ...row, on: true } : row)));
    fixture.detectChanges();
    await fixture.whenStable();
    expect(drawn()).toHaveLength(120);
    expect(drawn()[60].textContent).toContain("60 true");
    expect(document.activeElement).toBe(button);
  });

  it("draws the page size given, and adds that many on each scroll", async () => {
    mount(PageSizeHostComponent);
    await until(12);
    await scroll();
    await until(24);
    await scroll();
    await until(30);
  });

  it("adds pages by itself while the scroll host fits them, stops when it overflows, and resumes on resize", async () => {
    pageHeight = 1000;
    mount(LongHostComponent);
    // 12 rows (480px) fit, 24 (960px) fit, 36 (1440px) overflow.
    await until(36);
    await new Promise((resolve) => setTimeout(resolve, 50));
    fixture.detectChanges();
    expect(drawn()).toHaveLength(36);
    pageHeight = 2000;
    window.dispatchEvent(new Event("resize"));
    // 48 rows (1920px) fit, 60 (2400px) overflow.
    await until(60);
    await new Promise((resolve) => setTimeout(resolve, 50));
    fixture.detectChanges();
    expect(drawn()).toHaveLength(60);
  });

  it("adds nothing while the scroll host has zero height", async () => {
    pageHeight = 0;
    mount(LongHostComponent);
    await until(12);
    await new Promise((resolve) => setTimeout(resolve, 50));
    fixture.detectChanges();
    expect(drawn()).toHaveLength(12);
  });

  it("stops asking for pages when a refresh does not grow the count, and retries when the viewport changes", async () => {
    pageHeight = 0;
    mount(LongHostComponent);
    await until(12);
    const list = fixture.debugElement.query(By.directive(DcfListComponent)).componentInstance as DcfListComponent<Model>;
    let calls = 0;
    vi.spyOn(list, "refresh").mockImplementation(async () => {
      calls += 1;
      list.refreshing.set(true);
      await Promise.resolve();
      list.refreshing.set(false);
    });
    const pump = async (): Promise<void> => {
      for (let i = 0; i < 30; i++) {
        fixture.detectChanges();
        await Promise.resolve();
      }
    };
    pageHeight = 1000;
    window.dispatchEvent(new Event("resize"));
    await pump();
    // The refresh did not grow the count: the component asked once and stopped.
    expect(calls).toBe(1);
    pageHeight = 2000;
    window.dispatchEvent(new Event("resize"));
    await pump();
    expect(calls).toBe(2);
  });

  it("draws a short list whole, restarts on other rows and can draw all of them", async () => {
    mount(HostComponent);
    fixture.componentInstance.rows.set(rowsOf(3));
    await until(3);
    // Asked in the same turn the rows change, before they are drawn.
    fixture.componentInstance.rows.set(rowsOf(200));
    const setTop = vi.fn();
    Object.defineProperty(scroller(), "scrollTop", { configurable: true, get: () => 0, set: setTop });
    fixture.componentInstance.list().restart();
    await until(60);
    expect(setTop).not.toHaveBeenCalled();
    fixture.componentInstance.list().showAll();
    await until(200);
  });

  describe("read by page", () => {
    const host = (): PagedHostComponent => fixture.componentInstance as PagedHostComponent;
    const part = (id: string): HTMLElement | null => root.querySelector(`[data-testid="settings-rows-${id}"]`);

    it("asks for the next page only when the scroll passes the rows, and draws nothing it was not given", async () => {
      mount(PagedHostComponent);
      await until(60);
      expect(host().asked).toEqual([]);
      expect(part("loading")).toBeNull();
      await scroll();
      await vi.waitFor(() => {
        fixture.detectChanges();
        expect(host().asked).toEqual([60]);
      });
      expect(part("loading")).not.toBeNull();
      expect(drawn()).toHaveLength(60);
      host().rows.set(rowsOf(120));
      await until(120);
      expect(part("loading")).toBeNull();
      expect(host().asked).toEqual([60]);
      await scroll();
      await vi.waitFor(() => expect(host().asked).toEqual([60, 120]));
      host().rows.set(rowsOf(150));
      await until(150);
      expect(host().asked).toEqual([60, 120]);
    });

    it("says that a page failed after the rows, asks nothing by itself, and asks on Retry", async () => {
      mount(PagedHostComponent);
      await until(60);
      await scroll();
      await vi.waitFor(() => {
        fixture.detectChanges();
        expect(host().asked).toEqual([60]);
      });
      host().error.set("offline");
      fixture.detectChanges();
      expect(part("error")!.textContent).toContain("offline");
      expect(part("loading")).toBeNull();
      expect(host().asked).toEqual([60]);
      part("retry")!.querySelector("button")!.click();
      expect(host().asked).toEqual([60, 60]);
    });

    it("asks nothing when other rows come with restart(), also after a list that was drawn whole", async () => {
      mount(PagedHostComponent);
      host().rows.set(rowsOf(3));
      host().total.set(3);
      await until(3);
      host().rows.set(rowsOf(60));
      host().total.set(5000);
      host().list().restart();
      await until(60);
      await new Promise((resolve) => setTimeout(resolve, 20));
      fixture.detectChanges();
      expect(host().asked).toEqual([]);
    });
  });

  describe("inside a box", () => {
    beforeEach(() => {
      mount(BoxHostComponent);
      box = scroller();
    });

    it("keeps the box, follows its scroll and nothing of the page, and restarts at its top", async () => {
      await until(60);
      expect(scroller().classList).toContain("ion-content-scroll-host");
      expect(scroller().classList).toContain("h-40");
      expect(scroller().classList).toContain("overflow-y-auto");
      await scroll(page);
      await new Promise((resolve) => setTimeout(resolve, 50));
      fixture.detectChanges();
      expect(drawn()).toHaveLength(60);
      await scroll(box);
      await until(120);
      let top = 80;
      Object.defineProperty(scroller(), "scrollTop", {
        configurable: true,
        get: () => top,
        set: (value: number) => (top = value),
      });
      fixture.componentInstance.list().restart();
      await until(60);
      expect(top).toBe(0);
    });

    it("holds the wheel at its end only while the rows overflow", async () => {
      await until(60);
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
  });
});
