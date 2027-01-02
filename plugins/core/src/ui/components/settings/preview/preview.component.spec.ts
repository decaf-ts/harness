/**
 * @module harness-core/ui/components/settings/preview/spec
 * @summary The source preview drawn alone.
 */
import { TestBed, type ComponentFixture } from "@angular/core/testing";
import { provideTranslateService } from "@ngx-translate/core";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DcfHarnessSettingsPreviewComponent } from "./preview.component";

let fixture: ComponentFixture<DcfHarnessSettingsPreviewComponent>;
let root: HTMLElement;

async function open(): Promise<ReturnType<typeof vi.fn>> {
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({ providers: [provideTranslateService()] });
  fixture = TestBed.createComponent(DcfHarnessSettingsPreviewComponent);
  root = fixture.nativeElement as HTMLElement;
  document.body.appendChild(root);
  for (const [key, value] of Object.entries({ open: true, heading: "my skill", path: "/a/SKILL.md", content: "<b>x</b>", closeLabel: "close" }))
    fixture.componentRef.setInput(key, value);
  const closed = vi.fn();
  fixture.componentInstance.closed.subscribe(closed);
  fixture.detectChanges();
  await fixture.whenStable();
  fixture.detectChanges();
  return closed;
}

afterEach(() => {
  fixture.destroy();
  document.body.replaceChildren();
});

describe("DcfHarnessSettingsPreviewComponent", () => {
  it("C23 shows the source as text", async () => {
    await open();

    const text = root.querySelector('[data-testid="settings-preview"]')!;
    expect(text.textContent).toBe("<b>x</b>");
    expect(root.querySelector("b")).toBeNull();
    expect(root.querySelector("h2")!.textContent!.trim()).toBe("my skill");
    expect(root.querySelector('[data-testid="dialog-description"]')!.textContent!.trim()).toBe("/a/SKILL.md");
  });

  it("C24 closes in three ways", async () => {
    const ways = [
      () => root.querySelector<HTMLElement>('[data-testid="settings-preview-close"] button')!.click(),
      () => root.querySelector<HTMLElement>('[data-testid="dialog-close"] button')!.click(),
      () => document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })),
    ];
    for (const close of ways) {
      const closed = await open();
      close();
      fixture.detectChanges();
      expect(closed).toHaveBeenCalledTimes(1);
      fixture.destroy();
      document.body.replaceChildren();
    }
  });
});
