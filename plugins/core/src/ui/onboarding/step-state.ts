/**
 * @module harness-core/ui/onboarding/step-state
 * @description What the services of the onboarding steps share: the state of one opening of the window (number,
 * busy flag, reset and dispose) and the shape of an error under a field.
 * @summary A plugin that gives a step extends {@link OnboardingStepState} and hands its service to
 * `OnboardingStepScope`; the step component only draws the fields and the window calls the hooks.
 */
import { Injectable, effect, inject, signal, untracked } from "@angular/core";
import { harnessErrorMessage } from "../api/errors";
import { HarnessPreferencesService } from "../preferences/harness-preferences.service";
import { DcfHarnessOnboardingService } from "./onboarding.service";
import type { OnboardingScopedService } from "./step-scope";

/** Translation key and parameters of an error shown under a field of the steps. */
export interface OnboardingFieldError {
  /** Translation key of the message. */
  readonly key: string;
  /** Interpolation parameters of the message, when it has any. */
  readonly params?: Readonly<Record<string, unknown>>;
}

/**
 * @description Error text under a field for any failure that is not a refused value
 * @param {unknown} error - the failure of the save or the server.
 * @return {OnboardingFieldError} the translation key and the reason of the server.
 * @function onboardingFailedError
 */
export function onboardingFailedError(error: unknown): OnboardingFieldError {
  return { key: "onboarding.error.failed", params: { reason: harnessErrorMessage(error) } };
}

/**
 * @description State shared by the services of the onboarding steps
 * @summary Held by `OnboardingStepScope` of the injector of its plugin, so it lives and dies with the plugin. Every opening of the window (number of `DcfHarnessOnboardingService`) drops what was
 * typed, reads the stored values again and drops answers of an earlier opening.
 * @class OnboardingStepState
 * @category Harness UI
 */
@Injectable()
export abstract class OnboardingStepState implements OnboardingScopedService {
  /** Preferences store the steps read and save. */
  protected readonly preferences = inject(HarnessPreferencesService);
  /** Window of the onboarding; absent when the step is drawn alone. */
  protected readonly onboarding = inject(DcfHarnessOnboardingService, { optional: true });
  /** `true` while the gate of Next works. */
  readonly busy = signal(false);
  /** Number of the opening: answers of an earlier opening are dropped. */
  protected session = 0;
  /** Opening this service last read; a repeated call in the same opening does nothing. */
  private openedAt = -1;

  constructor() {
    effect(() => {
      // Every opening of the window is a new one: typed values are dropped and stored values read again.
      const opening = this.onboarding?.opening();
      if (opening === undefined) return;
      untracked(() => this.open(opening));
    });
  }

  /**
   * @description Starts the step for the opening of the window: drops what was typed and reads the stored values again
   * @param {number} [opening] - opening number; the current one by default.
   * @return {void}
   * @method
   */
  open(opening = this.onboarding?.opening() ?? 0): void {
    if (this.openedAt === opening) return;
    this.openedAt = opening;
    this.session += 1;
    this.clear();
    this.afterOpen();
  }

  /** The window was left without finishing the step: forget what was typed. */
  closed(): void {
    this.session += 1;
    this.openedAt = -1;
    this.clear();
  }

  /**
   * @description The plugin was turned off: forget what was typed
   * @return {void}
   * @method
   */
  dispose(): void {
    this.closed();
  }

  /**
   * @description Reads the stored values of the step and applies them again once the preferences load
   * @summary Called after {@link clear} on each opening.
   * @return {void}
   * @method
   */
  protected afterOpen(): void {}

  /**
   * @description Runs `apply` once the preferences load, only while the same opening is still in progress
   * @param {() => void} apply - applies the stored values that arrived late.
   * @return {void}
   * @method
   */
  protected whenLoaded(apply: () => void): void {
    const session = this.session;
    void this.preferences.loaded.then(() => {
      if (session === this.session) apply();
    });
  }

  /**
   * @description Asks the window to move the focus to the field the step names
   * @param {string} selector - CSS selector of the field, inside the window.
   * @return {void}
   * @method
   */
  protected requestFocus(selector: string): void {
    this.onboarding?.requestFocus(selector);
  }

  /**
   * @description Drops the typed and derived state of the step
   * @return {void}
   * @method
   */
  protected abstract clear(): void;
}
