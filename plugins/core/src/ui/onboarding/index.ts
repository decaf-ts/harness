/**
 * @module harness-core/ui/onboarding
 * @description Contract of the onboarding window: types, slot and registry of the steps, and the services of the window.
 */
export { ONBOARDING_STEP_SLOT } from "./slot";
export {
  onboardingStepOf,
  onboardingStepPanels,
  onboardingSteps,
  onboardingStepsOf,
  registerOnboardingStep,
} from "./registry";
export type { OnboardingStep } from "./registry";
export type {
  OnboardingStepAction,
  OnboardingStepHooks,
  OnboardingStepProps,
  OnboardingStepStatus,
} from "./types";
