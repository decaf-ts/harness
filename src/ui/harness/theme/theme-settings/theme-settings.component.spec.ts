import { TestBed } from "@angular/core/testing";
import { provideRouter } from "@angular/router";
import { provideTranslateService } from "@ngx-translate/core";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  PALETTE_ATTRIBUTE,
  PALETTE_STORAGE_KEY,
} from "../theme-palette.service";
import { HarnessThemeSettingsComponent } from "./theme-settings.component";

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
    expect(items.length).toBe(20);

    [...items].find((item) => item.textContent?.includes("Nord"))!.click();
    await fixture.whenStable();
    expect(document.documentElement.getAttribute(PALETTE_ATTRIBUTE)).toBe("nord");
    expect(trigger.textContent).toContain("Nord");
    expect(el.querySelector('[role="menu"]')).toBeNull();
    // Both menus fill the control column of the row.
    for (const menu of el.querySelectorAll("ngx-decaf-button")) {
      expect(menu.getAttribute("expand")).toBe("block");
      expect(menu.querySelector("button")!.classList).toContain("w-full");
      expect(menu.parentElement!.classList).toContain("flex-1");
    }
  });
});
