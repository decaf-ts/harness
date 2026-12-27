import { TestBed } from "@angular/core/testing";
import { provideRouter } from "@angular/router";
import { provideTranslateService } from "@ngx-translate/core";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { PALETTE_ATTRIBUTE, PALETTE_STORAGE_KEY } from "../../../theme/theme-palette.service";
import { HarnessThemeSettingsComponent } from "./palette.component";

describe("HarnessThemeSettingsComponent", () => {
  const reset = () => {
    localStorage.removeItem(PALETTE_STORAGE_KEY);
    document.documentElement.removeAttribute(PALETTE_ATTRIBUTE);
  };
  beforeEach(reset);
  afterEach(reset);

  it("picks a preset from the menu", async () => {
    TestBed.configureTestingModule({
      imports: [HarnessThemeSettingsComponent],
      providers: [provideRouter([]), provideTranslateService()],
    });
    const fixture = TestBed.createComponent(HarnessThemeSettingsComponent);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    const trigger = el.querySelector<HTMLButtonElement>(
      '[data-testid="theme-palette-trigger"] button, button[data-testid="theme-palette-trigger"]'
    )!;

    trigger.click();
    await fixture.whenStable();
    const items = el.querySelectorAll<HTMLButtonElement>('[role="menuitemradio"]');
    expect(items.length).toBe(21);

    [...items].find((item) => item.textContent?.includes("Nord"))!.click();
    await fixture.whenStable();
    expect(document.documentElement.getAttribute(PALETTE_ATTRIBUTE)).toBe("nord");
    expect(trigger.textContent).toContain("Nord");
    expect(el.querySelector('[role="menu"]')).toBeNull();
    // One menu, then the mode buttons beside it.
    expect(el.querySelectorAll("ngx-decaf-dropdown")).toHaveLength(1);
    const controls = el.querySelector("ngx-decaf-harness-theme-mode")!.parentElement!;
    expect(controls.children).toHaveLength(2);
    expect(controls.firstElementChild!.contains(trigger)).toBe(true);

    el.querySelector<HTMLButtonElement>(
      '[data-testid="theme-mode-system"] button, button[data-testid="theme-mode-system"]'
    )!.click();
    await fixture.whenStable();
    expect(document.documentElement.getAttribute(PALETTE_ATTRIBUTE)).toBeNull();
    expect(trigger.textContent).not.toContain("Nord");
  });
});
