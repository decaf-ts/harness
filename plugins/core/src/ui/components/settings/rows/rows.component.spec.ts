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
  const scroll = async (): Promise<void> => {
    root
      .querySelector("ion-infinite-scroll")!
      .dispatchEvent(new CustomEvent("ionInfinite", { detail: {} }));
  };

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [HostComponent],
      providers: [provideTranslateService(), provideRouter([])],
    });
    // The Ionic element is not upgraded in jsdom.
    (HTMLElement.prototype as unknown as { complete: () => void }).complete = () => undefined;
    fixture = TestBed.createComponent(HostComponent);
    root = fixture.nativeElement as HTMLElement;
    document.body.appendChild(root);
  });

  afterEach(() => {
    fixture.destroy();
    root.remove();
    delete (HTMLElement.prototype as unknown as { complete?: () => void }).complete;
  });

  it("draws one page and the next ones as it is scrolled, each row once", async () => {
    await until(50);
    await scroll();
    await until(100);
    await scroll();
    await until(120);
    expect(new Set(drawn().map((row) => row.textContent)).size).toBe(120);
    expect(root.querySelector("ion-infinite-scroll")).toBeNull();
  });

  it("shows a change of a row in place, with the focus and the pages kept", async () => {
    await until(50);
    await scroll();
    await until(100);
    const button = drawn()[70].querySelector("button")!;
    button.focus();
    fixture.componentInstance.rows.update((rows) => rows.map((row) => (row.id === 70 ? { ...row, on: true } : row)));
    fixture.detectChanges();
    await fixture.whenStable();
    expect(drawn()).toHaveLength(100);
    expect(drawn()[70].textContent).toContain("70 true");
    expect(document.activeElement).toBe(button);
  });

  it("draws a short list whole, restarts on other rows and can draw all of them", async () => {
    fixture.componentInstance.rows.set(rowsOf(3));
    await until(3);
    // Asked in the same turn the rows change, before they are drawn.
    fixture.componentInstance.rows.set(rowsOf(200));
    fixture.componentInstance.list().restart();
    await until(50);
    fixture.componentInstance.list().showAll();
    await until(200);
  });
});
