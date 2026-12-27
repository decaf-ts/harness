import { ComponentFixture, TestBed } from "@angular/core/testing";
import { provideRouter, Router } from "@angular/router";
import { provideTranslateService, TranslateService } from "@ngx-translate/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DcfHarnessOnboardingRowComponent } from "./onboarding-row.component";

describe("DcfHarnessOnboardingRowComponent", () => {
  let fixture: ComponentFixture<DcfHarnessOnboardingRowComponent>;
  let root: HTMLElement;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [DcfHarnessOnboardingRowComponent],
      providers: [provideRouter([]), provideTranslateService()],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation("en", { onboarding: { settings: { open: "Open" } } });
    translate.use("en");
    fixture = TestBed.createComponent(DcfHarnessOnboardingRowComponent);
    fixture.detectChanges();
    root = fixture.nativeElement as HTMLElement;
  });

  afterEach(() => {
    fixture?.destroy();
    vi.restoreAllMocks();
  });

  it("opens the onboarding window with its Open button", async () => {
    const button = root.querySelector<HTMLButtonElement>('[data-testid="onboarding-open"]')!;
    expect(button.textContent?.trim()).toBe("Open");
    const navigate = vi.spyOn(TestBed.inject(Router), "navigateByUrl").mockResolvedValue(true);
    button.click();
    expect(navigate).toHaveBeenCalledWith("/onboarding");
  });
});
