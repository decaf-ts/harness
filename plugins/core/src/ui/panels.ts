/**
 * @module harness-core/ui/panels
 * @description The panels the core plugin gives to the slots it owns or takes part in, declared with `@panel`.
 * @summary Nothing here may import a component.
 */
import { inject } from "@angular/core";
import { panel } from "@decaf-ts/ui-decorators/plugin";
import { ONBOARDING_STEP_SLOT } from "./onboarding/slot";
import { DcfHarnessOnboardingPluginsService } from "./onboarding/onboarding-plugins.service";
import type { OnboardingStepHooks } from "./onboarding/types";

/** Plugins step of the onboarding window: lists the plugins of the manifests and turns on the chosen ones. */
@panel({
  id: "core.onboarding",
  pluginId: "core",
  slot: ONBOARDING_STEP_SLOT,
  title: "onboarding.plugins.title",
  description: "onboarding.plugins.description",
  order: 20,
  component: "OnboardingPluginsComponent",
})
export class OnboardingPluginsPanel {
  static readonly components = {
    OnboardingPluginsComponent: () =>
      import("./components/onboarding-plugins/onboarding-plugins.component").then(
        (m) => m.DcfHarnessOnboardingPluginsComponent
      ),
  };

  static readonly hooks: OnboardingStepHooks = {
    complete: () => inject(DcfHarnessOnboardingPluginsService).complete(),
    status: () => inject(DcfHarnessOnboardingPluginsService).status,
  };
}
