import { Component, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import type { ComponentFixture } from "@angular/core/testing";
import { provideTranslateService } from "@ngx-translate/core";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { DcfHarnessSettingsCardComponent } from "./card.component";
import { harnessSettingsCardTheme } from "./theme";

@Component({
  imports: [DcfHarnessSettingsCardComponent],
  template: `<ngx-decaf-harness-settings-card [title]="title()" [theme]="theme()"><p id="row">Row</p></ngx-decaf-harness-settings-card>`,
})
class HostComponent {
  readonly title = signal<string | undefined>("Branding");
  readonly theme = signal<Record<string, string> | undefined>(undefined);
}

describe("DcfHarnessSettingsCardComponent", () => {
  let fixture: ComponentFixture<HostComponent>;
  let root: HTMLElement;

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [HostComponent], providers: [provideTranslateService()] });
    fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
    root = fixture.nativeElement as HTMLElement;
  });

  afterEach(() => fixture.destroy());

  it("draws the title above the card, which it names, and drops it when it is empty", () => {
    const title = root.querySelector('[data-testid="settings-card-title"]')!;
    expect(title.tagName).toBe("H2");
    expect(title.textContent).toContain("Branding");
    expect(title.closest(".dcf-card")).toBeNull();
    expect(root.querySelector("section")!.getAttribute("aria-labelledby")).toBe(title.id);
    expect(root.querySelector('[data-testid="settings-card-body"] #row')).not.toBeNull();
    fixture.componentInstance.title.set(undefined);
    fixture.detectChanges();
    expect(root.querySelector('[data-testid="settings-card-title"]')).toBeNull();
    expect(root.querySelector("section")!.hasAttribute("aria-labelledby")).toBe(false);
    expect(root.querySelector("#row")).not.toBeNull();
  });

  it("does not clip and gives the rows no inset", () => {
    const card = root.querySelector(".dcf-card")!;
    expect(card.classList).toContain("overflow-visible!");
    for (let node = root.querySelector("#row")!.parentElement!; node !== card; node = node.parentElement!)
      expect(node.className).not.toMatch(/(^|\s)-?(p|px|m|mx)-/);
  });

  it("an override replaces only its slot", () => {
    fixture.componentInstance.theme.set({ body: "text-lg" });
    fixture.detectChanges();
    expect(root.querySelector('[data-testid="settings-card-body"]')!.className).toBe("text-lg");
    expect(root.querySelector(".dcf-card")!.classList).toContain(harnessSettingsCardTheme.card);
  });
});
