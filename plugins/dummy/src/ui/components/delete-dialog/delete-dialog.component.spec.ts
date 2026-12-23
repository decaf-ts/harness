import { TestBed, type ComponentFixture } from "@angular/core/testing";
import { provideTranslateService } from "@ngx-translate/core";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { DcfHarnessDummyDeleteDialogComponent } from "./delete-dialog.component";
import { dummyDeleteDialogTheme } from "./theme";

let fixture: ComponentFixture<DcfHarnessDummyDeleteDialogComponent>;
let root: HTMLElement;
const button = (id: string): HTMLButtonElement => root.querySelector(`[data-testid="dummy-delete-dialog-${id}"] button`)!;

beforeEach(async () => {
  TestBed.configureTestingModule({ providers: [provideTranslateService()] });
  fixture = TestBed.createComponent(DcfHarnessDummyDeleteDialogComponent);
  root = fixture.nativeElement as HTMLElement;
  // The focus needs a connected element.
  document.body.appendChild(root);
  for (const [key, value] of Object.entries({ open: true, text: "<b>mine</b>" })) fixture.componentRef.setInput(key, value);
  fixture.detectChanges();
  await fixture.whenStable();
  fixture.detectChanges();
});

afterEach(() => {
  fixture.destroy();
  root.remove();
});

it("is a harness modal that shows the text as text, with the first focus on Cancel and Delete last", () => {
  expect(root.querySelector('ngx-decaf-harness-modal [role="dialog"]')!.getAttribute("aria-label")).toBe("dummy.notes.confirm.title");
  expect(root.querySelector('[data-testid="dummy-delete-dialog-text"]')!.textContent).toBe("<b>mine</b>");
  expect(document.activeElement).toBe(button("cancel"));
  const names = [...root.querySelectorAll('[data-testid="modal-footer"] button')].map((item) => item.textContent!.trim());
  expect(names).toEqual(["dummy.notes.confirm.cancel", "dummy.notes.confirm.confirm"]);
  for (const [slot, classes] of Object.entries(dummyDeleteDialogTheme)) {
    const drawn = [...root.querySelectorAll("*")].some((item) => classes.split(" ").every((name) => item.classList.contains(name)));
    expect(drawn, slot).toBe(true);
  }
});

it("emits the answer, and neither answers again nor closes while busy", () => {
  const confirmed = vi.fn();
  fixture.componentInstance.confirmEvent.subscribe(confirmed);
  button("confirm").click();
  expect(confirmed).toHaveBeenCalledTimes(1);
  fixture.componentRef.setInput("busy", true);
  fixture.detectChanges();
  button("confirm").click();
  root.querySelector<HTMLElement>('[data-testid="modal-close"] button')!.click();
  document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
  expect(confirmed).toHaveBeenCalledTimes(1);
  expect(fixture.componentInstance.open()).toBe(true);
  fixture.componentRef.setInput("busy", false);
  fixture.detectChanges();
  button("cancel").click();
  expect(fixture.componentInstance.open()).toBe(false);
});
