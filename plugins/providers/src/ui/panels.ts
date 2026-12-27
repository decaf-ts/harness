/**
 * @module harness-providers/ui/panels
 * @description The first step of the onboarding window, the default provider, declared with `@panel`.
 * @summary Nothing here may import a component.
 */
import { inject } from "@angular/core";
import { panel } from "@decaf-ts/ui-decorators/plugin";
import { ONBOARDING_STEP_SLOT } from "@decaf-ts/harness-core/ui/shell";
import type { OnboardingStepHooks } from "@decaf-ts/harness-core/ui/shell";
import { DcfHarnessProvidersOnboardingService } from "./services/onboarding.service";

/** Step of the onboarding window that connects the default provider; it is required. */
@panel({
  id: "providers.onboarding",
  pluginId: "providers",
  slot: ONBOARDING_STEP_SLOT,
  title: "onboarding.provider.title",
  description: "onboarding.provider.description",
  order: 10,
  component: "OnboardingComponent",
  props: { required: true },
})
export class ProvidersOnboardingPanel {
  static readonly components = {
    OnboardingComponent: () =>
      import("./components/onboarding/onboarding.component").then((m) => m.DcfHarnessProvidersOnboardingComponent),
  };
  static readonly hooks: OnboardingStepHooks = {
    complete: () => inject(DcfHarnessProvidersOnboardingService).complete(),
    action: () => inject(DcfHarnessProvidersOnboardingService).action,
    status: () => inject(DcfHarnessProvidersOnboardingService).status,
    closed: () => inject(DcfHarnessProvidersOnboardingService).closed(),
  };
}
