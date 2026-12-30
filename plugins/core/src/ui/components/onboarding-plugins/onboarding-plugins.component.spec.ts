import { ComponentFixture, TestBed } from "@angular/core/testing";
import { TranslateService, provideTranslateService } from "@ngx-translate/core";
import { describe, expect, it, vi } from "vitest";
import { signal } from "@angular/core";
import { HarnessPreferencesService } from "../../preferences/harness-preferences.service";
import { DcfHarnessNoticesService } from "../../services/notices.service";
import type {
  HarnessPluginOnboardingView,
  HarnessPluginStatusView,
} from "../../services/notices.service";
import { DcfHarnessOnboardingPluginsService } from "../../onboarding/onboarding-plugins.service";
import { DcfHarnessOnboardingPluginsComponent } from "./onboarding-plugins.component";
import { DcfHarnessOnboardingService } from "../../onboarding/onboarding.service";
import { OnboardingStepScope } from "../../onboarding/step-scope";

const text = (en: string, pt: string) => ({ en, pt });

const block = (over: Partial<HarnessPluginOnboardingView> = {}): HarnessPluginOnboardingView => ({
  title: text("Name", "Nome"),
  description: text("Description", "Descrição"),
  ...over,
});

const status = (
  id: string,
  options: { enabled?: boolean; onboarding?: HarnessPluginOnboardingView } = {}
): HarnessPluginStatusView => ({
  name: `@decaf-ts/harness-${id}`,
  id,
  version: "1.0.0",
  directory: `/tmp/${id}`,
  bundles: [],
  enabled: options.enabled === true,
  ...(options.onboarding ? { onboarding: options.onboarding } : {}),
});

const TRANSLATIONS = {
  onboarding: {
    plugins: {
      headings: { information: "Already on", optional: "Optional" },
      refused: {
        on: "It could not be turned on. Try again, or untick it to go on.",
        off: "It could not be turned off. Try again, or tick it to go on.",
      },
    },
  },
};

function setup(list: readonly HarnessPluginStatusView[], setPluginEnabled = vi.fn()) {
  const focus = vi.fn();
  TestBed.configureTestingModule({
    imports: [DcfHarnessOnboardingPluginsComponent],
    providers: [
      provideTranslateService(),
      OnboardingStepScope,
      { provide: DcfHarnessOnboardingService, useValue: { requestFocus: focus, opening: signal(1) } },
      { provide: DcfHarnessNoticesService, useValue: { statuses: signal(list), ready: Promise.resolve(), setPluginEnabled } },
      { provide: HarnessPreferencesService, useValue: { general: signal({ onboarding: "", language: "en" }), loaded: Promise.resolve() } },
    ],
  });
  const translate = TestBed.inject(TranslateService);
  translate.setTranslation("en", TRANSLATIONS);
  translate.use("en");
  const service = TestBed.inject(OnboardingStepScope).get(DcfHarnessOnboardingPluginsService);
  const fixture: ComponentFixture<DcfHarnessOnboardingPluginsComponent> = TestBed.createComponent(
    DcfHarnessOnboardingPluginsComponent
  );
  fixture.detectChanges();
  return { fixture, service, setPluginEnabled, focus, root: fixture.nativeElement as HTMLElement };
}

const switchOf = (root: HTMLElement, id: string): HTMLInputElement =>
  root.querySelector(`[data-testid="onboarding-plugin-${id}"] input[role="switch"]`)!;

describe("DcfHarnessOnboardingPluginsComponent", () => {
  it("C17 a switch is only a choice", () => {
    const { root, setPluginEnabled } = setup([
      status("sample", { enabled: false, onboarding: block({ order: 10, optional: true, selected: true }) }),
    ]);
    const control = switchOf(root, "sample");
    expect(control.checked).toBe(true);
    expect(setPluginEnabled).not.toHaveBeenCalled();
    control.click();
    expect(setPluginEnabled).not.toHaveBeenCalled();
    expect(control.checked).toBe(false);
    // Named by the name of the plugin and described by its text.
    expect(control.getAttribute("aria-labelledby")).toBe("onboarding-plugin-sample-name");
    expect(control.getAttribute("aria-describedby")).toBe("onboarding-plugin-sample-description");
    const name = root.querySelector("#onboarding-plugin-sample-name")!;
    const description = root.querySelector("#onboarding-plugin-sample-description")!;
    expect(name.textContent).toBe("Name");
    expect(description.textContent).toBe("Description");
  });

  it("C20 a refused plugin holds the page", async () => {
    const list = [
      status("first", { enabled: false, onboarding: block({ order: 10, optional: true, selected: true, title: text("First", "Primeiro") }) }),
      status("second", { enabled: false, onboarding: block({ order: 20, optional: true, selected: true, title: text("Second", "Segundo") }) }),
      status("third", { enabled: false, onboarding: block({ order: 30, optional: true, selected: true, title: text("Third", "Terceiro") }) }),
    ];
    const answers: Record<string, "ok" | "no"> = { first: "ok", second: "no", third: "ok" };
    const asked: Array<[string, boolean]> = [];
    const setPluginEnabled = vi.fn(async (name: string, enabled: boolean) => {
      asked.push([name, enabled]);
      const id = name.split("-").pop()!;
      if (answers[id] === "no") throw new Error("refused");
      return status(id, { enabled });
    });
    const { fixture, service, root, focus } = setup(list, setPluginEnabled);
    await expect(service.complete()).resolves.toBe(false);
    fixture.detectChanges();
    // The focus goes to the first refused switch, through the window.
    expect(focus).toHaveBeenLastCalledWith('[data-testid="onboarding-plugin-second"] input[role="switch"]');
    // The others are done; the reason is under the refused row only.
    expect(asked).toEqual([
      ["@decaf-ts/harness-first", true],
      ["@decaf-ts/harness-second", true],
      ["@decaf-ts/harness-third", true],
    ]);
    const refused = root.querySelector('[data-testid="onboarding-plugin-second"] [role="alert"]');
    expect(refused?.textContent?.trim()).toBe("It could not be turned on. Try again, or untick it to go on.");
    expect(root.querySelector('[data-testid="onboarding-plugin-first"] [role="alert"]')).toBeNull();
    expect(root.querySelector('[data-testid="onboarding-plugin-third"] [role="alert"]')).toBeNull();
    // Next again asks only for the refused one.
    answers["second"] = "ok";
    asked.length = 0;
    await expect(service.complete()).resolves.toBe(true);
    expect(asked).toEqual([["@decaf-ts/harness-second", true]]);
    fixture.detectChanges();
    expect(root.querySelector('[role="alert"]')).toBeNull();
  });

  it("C20 the switch put back moves the page with no request", async () => {
    const list = [
      status("refused", { enabled: false, onboarding: block({ order: 10, optional: true, selected: true }) }),
    ];
    const setPluginEnabled = vi.fn(async () => {
      throw new Error("refused");
    });
    const { fixture, service, root } = setup(list, setPluginEnabled);
    await expect(service.complete()).resolves.toBe(false);
    fixture.detectChanges();
    setPluginEnabled.mockClear();
    const control = switchOf(root, "refused");
    control.click();
    fixture.detectChanges();
    expect(root.querySelector('[role="alert"]')).toBeNull();
    await expect(service.complete()).resolves.toBe(true);
    expect(setPluginEnabled).not.toHaveBeenCalled();
  });
});
