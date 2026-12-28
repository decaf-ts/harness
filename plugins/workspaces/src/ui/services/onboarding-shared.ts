/**
 * @module harness-workspaces/ui/services/onboarding-shared
 * @description Rules shared by the two services of the workspace onboarding steps: approval modes, error
 * shapes, stored-value readers and the state both hold (opening number, busy flag, reset and dispose).
 * @summary The settings step and the workspace step each have a service of their own, held by
 * `OnboardingStepScope` of the workspaces plugin injector and disposed when the plugin is off; both
 * extend {@link OnboardingStepState}. The step components only draw the fields; the window calls the
 * hooks (`complete`, `status`, `leave`, `closed`) in the injector of the workspaces plugin.
 */
import { Injectable, effect, inject, signal, untracked } from "@angular/core";
import { SESSION_PERMISSION_MODES } from "@decaf-ts/harness-core/shared";
import type { SessionPermissionMode } from "@decaf-ts/harness-core/shared";
import { HarnessPreferencesService, harnessErrorMessage } from "@decaf-ts/harness-core/ui/common";
import { DcfHarnessOnboardingService } from "@decaf-ts/harness-core/ui/shell";
import type { OnboardingScopedService } from "@decaf-ts/harness-core/ui/shell";
import { DEFAULT_WORKSPACE_SETTINGS } from "../../shared/settings";

/** Approval mode of the steps: the stored modes without the empty "server default" value. */
export type OnboardingApprovalMode = Exclude<SessionPermissionMode, "">;

/** Approval modes offered by the steps, in the order the chat names them. */
export const ONBOARDING_APPROVAL_MODES: readonly OnboardingApprovalMode[] = SESSION_PERMISSION_MODES.filter(
  (mode): mode is OnboardingApprovalMode => mode !== ""
);

/** Mode a fresh install starts at: file edits apply without asking. */
export const ONBOARDING_DEFAULT_APPROVAL_MODE: OnboardingApprovalMode = "edits";

/** Translation key and parameters of an error shown under a field of the steps. */
export interface OnboardingWorkspaceError {
  /** Translation key of the message. */
  readonly key: string;
  /** Interpolation parameters of the message, when it has any. */
  readonly params?: Readonly<Record<string, unknown>>;
}

/**
 * @description Error text under a field for any failure that is not a refused value
 * @param {unknown} error - the failure of the save or the server.
 * @return {OnboardingWorkspaceError} the translation key and the reason of the server.
 * @function onboardingFailedError
 */
export function onboardingFailedError(error: unknown): OnboardingWorkspaceError {
  return { key: "onboarding.workspace.error.failed", params: { reason: harnessErrorMessage(error) } };
}

/**
 * @description Approval mode stored in the general settings, or the default for an empty one
 * @param {HarnessPreferencesService} preferences - the preferences store.
 * @return {OnboardingApprovalMode} the stored mode, or `edits`.
 * @function storedOnboardingMode
 */
export function storedOnboardingMode(preferences: HarnessPreferencesService): OnboardingApprovalMode {
  const stored = preferences.general().sessionPermission;
  return ONBOARDING_APPROVAL_MODES.includes(stored as OnboardingApprovalMode)
    ? (stored as OnboardingApprovalMode)
    : ONBOARDING_DEFAULT_APPROVAL_MODE;
}

/**
 * @description Work folder stored in the workspace settings, or the default for an empty one
 * @param {HarnessPreferencesService} preferences - the preferences store.
 * @return {string} the stored folder, or `workdocs/ai`.
 * @function storedOnboardingWorkFolder
 */
export function storedOnboardingWorkFolder(preferences: HarnessPreferencesService): string {
  const stored = preferences.workspace().workFolder;
  return typeof stored === "string" && stored.trim() ? stored : DEFAULT_WORKSPACE_SETTINGS.workFolder;
}

/**
 * @description State shared by the services of the two workspace onboarding steps
 * @summary Held by `OnboardingStepScope` of the workspaces plugin injector, so it lives and dies with
 * the plugin. Every opening of the window (number of `DcfHarnessOnboardingService`) drops what was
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
