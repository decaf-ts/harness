/**
 * @module harness-core/ui/onboarding/types
 * @description The contract between the onboarding window and a step a plugin gives it.
 * @summary A step declares a panel of the slot `onboarding.step` with `props` of {@link OnboardingStepProps}
 * and, in the static hooks of its panel class, the functions of {@link OnboardingStepHooks}. The window draws
 * the title, the description, the buttons and the status line; the step draws only its content.
 */
import type { Signal } from "@angular/core";

/** Extra button of a step, drawn between Back and Next. */
export interface OnboardingStepAction {
  /** Text of the button. */
  readonly label: string;
  /** True while the action works: the button is disabled. */
  readonly busy: boolean;
  /** Runs the action. */
  run(): void;
}

/** Status line of a step, drawn beside its extra button. */
export interface OnboardingStepStatus {
  /** `busy` while work goes on; `ok` with a check when it finished well. */
  readonly kind: "busy" | "ok";
  readonly text: string;
}

/**
 * @description Functions a step gives the window through the static hooks of its panel class
 * @summary They run in the injector of the plugin of the step, so they may `inject`.
 * @interface OnboardingStepHooks
 */
export interface OnboardingStepHooks {
  /**
   * Gate of Next: `true` moves the page, `false` or a rejection keeps it with what was typed.
   * @return {Promise<boolean>} whether the page may change.
   */
  complete(): Promise<boolean>;
  /**
   * Extra button of the step, or `null` for none.
   * @return {Signal<OnboardingStepAction | null>} the button's text, busy state and action.
   */
  action?(): Signal<OnboardingStepAction | null>;
  /**
   * Status line of the step, or `null` for none.
   * @return {Signal<OnboardingStepStatus | null>} the status line.
   */
  status?(): Signal<OnboardingStepStatus | null>;
  /**
   * Translation prefix of the wizard buttons (previous, next, submit, saving), or `null` for the default.
   * @return {Signal<string>} the prefix.
   */
  locale?(): Signal<string | null>;
  /**
   * Where Skip (or the last step's finish) leads.
   * @return {Promise<string>} the address to open.
   */
  leave?(): Promise<string>;
  /** Called when the window is left without finishing a step. */
  closed?(): void;
}

/** Data a step declares in `props` of its `@panel`. */
export interface OnboardingStepProps {
  /** The step may be skipped with "Skip for now". */
  readonly skippable?: true;
  /** Without this step the window has no reason to open by itself. */
  readonly required?: true;
}
