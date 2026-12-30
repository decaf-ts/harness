import { TestBed } from "@angular/core/testing";
import type { ComponentFixture } from "@angular/core/testing";
import { provideTranslateService } from "@ngx-translate/core";
import { NgxMediaService } from "@decaf-ts/for-angular";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { PALETTE_ATTRIBUTE, PALETTE_STORAGE_KEY } from "../../theme/theme-palette.service";
import { DcfHarnessThemeModeComponent } from "./harness-theme-mode.component";

describe("DcfHarnessThemeModeComponent", () => {
  let fixture: ComponentFixture<DcfHarnessThemeModeComponent>;
  const reset = () => {
    localStorage.removeItem(PALETTE_STORAGE_KEY);
    localStorage.removeItem(NgxMediaService.STORAGE_THEME_KEY);
    document.documentElement.removeAttribute(PALETTE_ATTRIBUTE);
  };
  const palette = () => document.documentElement.getAttribute(PALETTE_ATTRIBUTE);
  const button = (mode: string) =>
    (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>(
      `[data-testid="theme-mode-${mode}"] button, button[data-testid="theme-mode-${mode}"]`
    )!;

  beforeEach(async () => {
    reset();
    localStorage.setItem(PALETTE_STORAGE_KEY, "nord");
    TestBed.configureTestingModule({
      imports: [DcfHarnessThemeModeComponent],
      providers: [provideTranslateService()],
    });
    fixture = TestBed.createComponent(DcfHarnessThemeModeComponent);
    await fixture.whenStable();
  });
  afterEach(reset);

  it("keeps the palette on load and in light or dark, and resets it on system", async () => {
    expect(palette()).toBe("nord");
    for (const mode of ["light", "dark"]) {
      button(mode).click();
      await fixture.whenStable();
      expect(button(mode).getAttribute("aria-pressed")).toBe("true");
      expect(palette()).toBe("nord");
    }

    button("system").click();
    await fixture.whenStable();
    expect(button("system").getAttribute("aria-pressed")).toBe("true");
    expect(button("dark").getAttribute("aria-pressed")).toBe("false");
    expect(palette()).toBeNull();
    expect(localStorage.getItem(PALETTE_STORAGE_KEY)).toBe("harness");
  });

  it("stacks the buttons when collapsed", async () => {
    const group = (fixture.nativeElement as HTMLElement).querySelector('[role="group"]')!;
    expect(group.classList).not.toContain("flex-col");
    fixture.componentRef.setInput("collapsed", true);
    await fixture.whenStable();
    expect(group.classList).toContain("flex-col");
  });
});
