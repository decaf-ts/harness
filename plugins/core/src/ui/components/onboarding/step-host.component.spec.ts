import { Component, EnvironmentInjector, InjectionToken, inject, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { provideTranslateService, TranslateService } from "@ngx-translate/core";
import { afterEach, describe, expect, it } from "vitest";
import { createEnvironmentInjector } from "@angular/core";
import { registerOnboardingStep } from "../../onboarding/registry";
import { ONBOARDING_STEP_SLOT } from "../../onboarding/slot";
import { DcfHarnessOnboardingService } from "../../onboarding/onboarding.service";
import { DcfHarnessOnboardingStepHostComponent } from "./step-host.component";

const PLUGIN_TOKEN = new InjectionToken<string>("host-plugin-token");

@Component({
  standalone: true,
  selector: "test-host-step",
  template: `<p data-testid="host-body">{{ value }}</p>`,
})
class HostStepComponent {
  protected readonly value = inject(PLUGIN_TOKEN);
}

describe("DcfHarnessOnboardingStepHostComponent", () => {
  const disposers: Array<() => void> = [];

  afterEach(() => {
    while (disposers.length) disposers.pop()!();
  });

  it("mounts the step in the injector of its plugin, focuses the region and marks it inert", async () => {
    TestBed.configureTestingModule({
      imports: [DcfHarnessOnboardingStepHostComponent],
      providers: [provideTranslateService()],
    });
    TestBed.inject(TranslateService).setTranslation("en", { test: { title: "Step title" } });
    TestBed.inject(TranslateService).use("en");
    const injector = createEnvironmentInjector(
      [{ provide: PLUGIN_TOKEN, useValue: "from-plugin" }],
      TestBed.inject(EnvironmentInjector)
    );
    disposers.push(
      registerOnboardingStep({
        panel: { kind: "panel", id: "test.host", slot: ONBOARDING_STEP_SLOT, title: "test.title", description: "", order: 10 },
        load: () => Promise.resolve(HostStepComponent),
        injector,
        siblings: [],
      })
    );
    const fixture = TestBed.createComponent(DcfHarnessOnboardingStepHostComponent);
    fixture.componentRef.setInput("page", 1);
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve, 0));
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve, 0));
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    expect(root.querySelector('[data-testid="host-body"]')?.textContent?.trim()).toBe("from-plugin");
    const region = root.querySelector<HTMLElement>('[data-testid="onboarding-step-region"]')!;
    expect(region.getAttribute("aria-label")).toBe("Step title");
    expect(document.activeElement).toBe(region);
    TestBed.inject(DcfHarnessOnboardingService).busy.set(true);
    fixture.detectChanges();
    expect(region.hasAttribute("inert")).toBe(true);
  });
});
