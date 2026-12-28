/**
 * @module harness-core/ui/plugin
 * @description The core plugin in the browser: its texts, the slot of the onboarding window and its own step.
 */
import { DestroyRef, inject } from "@angular/core";
import { HarnessPlugin } from "./plugin/plugin";
import { OnboardingStepScope } from "./onboarding/step-scope";
import { registerPanelSlots } from "./plugin/panels";
import { ONBOARDING_STEP_SLOT } from "./onboarding/slot";
import { registerOnboardingStep } from "./onboarding/registry";
import { OnboardingPluginsPanel, OnboardingSettingsPanel } from "./panels";
import en from "./i18n/en.json";
import pt from "./i18n/pt.json";

/**
 * @description Core plugin of the browser
 * @summary It owns the window of the first-run onboarding, so it names the one slot `onboarding.step`; its own
 * steps are the general settings one (`core.onboarding-settings`, order 25) and the plugins one (`core.onboarding`, order 20).
 * @class CorePlugin
 * @extends HarnessPlugin
 */
export class CorePlugin extends HarnessPlugin {
  readonly id = "core";
  override readonly settingsGroup = "basics";
  override readonly sections = [
    {
      key: "shortcuts",
      title: "settings.menu.shortcuts",
      icon: "ti-keyboard",
      order: 10,
      group: "basics" as const,
      layout: () => import("./layout/ShortcutsLayoutModel").then((m) => m.ShortcutsLayoutModel),
    },
  ];
  override readonly panels = [OnboardingPluginsPanel, OnboardingSettingsPanel];
  override readonly providers = [OnboardingStepScope];
  override readonly texts = { en, pt };

  override start(): void {
    const destroyRef = inject(DestroyRef);
    destroyRef.onDestroy(
      registerPanelSlots({
        [ONBOARDING_STEP_SLOT]: (entry) => registerOnboardingStep(entry),
      })
    );
  }
}
