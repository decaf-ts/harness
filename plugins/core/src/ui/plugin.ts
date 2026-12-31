/**
 * @module harness-core/ui/plugin
 * @description The core plugin in the browser: its texts, the slot of the onboarding window and its own step.
 */
import { DestroyRef, inject } from "@angular/core";
import { HarnessPlugin, type WarmRead } from "./plugin/plugin";
import { HARNESS_PREFERENCES_API } from "./preferences/harness-preferences-api";
import { DcfHarnessNoticesService } from "./services/notices.service";
import { OnboardingStepScope } from "./onboarding/step-scope";
import { registerPanelSlots } from "./plugin/panels";
import { ONBOARDING_STEP_SLOT } from "./onboarding/slot";
import { registerOnboardingStep } from "./onboarding/registry";
import { OnboardingAccountPanel, OnboardingPluginsPanel, OnboardingSettingsPanel } from "./panels";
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
  override readonly panels = [OnboardingPluginsPanel, OnboardingSettingsPanel, OnboardingAccountPanel];
  override readonly providers = [OnboardingStepScope];
  override readonly texts = { en, pt };

  /** General settings and the plugin list: both hold the splash while they load. */
  override warm(): readonly WarmRead[] {
    const preferences = inject(HARNESS_PREFERENCES_API, { optional: true });
    const notices = inject(DcfHarnessNoticesService, { optional: true });
    const reads: WarmRead[] = [];
    if (preferences) reads.push({ load: () => preferences.generalSettings() });
    if (notices) reads.push({ load: () => notices.pluginStatuses() });
    return reads;
  }

  override page(): void {
    const destroyRef = inject(DestroyRef);
    destroyRef.onDestroy(
      registerPanelSlots({
        [ONBOARDING_STEP_SLOT]: (entry) => registerOnboardingStep(entry),
      })
    );
  }
}
