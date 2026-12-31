/**
 * @module harness-core/ui/onboarding/onboarding-settings.service
 * @description Rules of the general-settings step of the onboarding window.
 * @summary Owns the work folder and the approval mode shown in the step and stores them: Next saves
 * `WorkspaceSettings.workFolder` (default `workdocs/ai`) and then `sessionPermission` of the general
 * settings. A refused value keeps the field and says why under it; the window calls the hooks
 * (`complete`, `closed`) in the injector of the core plugin. The instance is held by
 * `OnboardingStepScope` of that injector and dies with the plugin.
 */
import { Injectable, signal } from "@angular/core";
import { SESSION_PERMISSION_MODES } from "../../shared/constants/general";
import type { SessionPermissionMode } from "../../shared/constants/general";
import { OnboardingStepState, onboardingFailedError } from "./step-state";
import type { OnboardingFieldError } from "./step-state";

/** Approval mode of the step: the stored modes without the empty "server default" value. */
export type OnboardingApprovalMode = Exclude<SessionPermissionMode, "">;

/** Approval modes offered by the step, in the order the chat names them. */
export const ONBOARDING_APPROVAL_MODES: readonly OnboardingApprovalMode[] = SESSION_PERMISSION_MODES.filter(
  (mode): mode is OnboardingApprovalMode => mode !== ""
);

/** Mode a fresh install starts at: file edits apply without asking. */
export const ONBOARDING_DEFAULT_APPROVAL_MODE: OnboardingApprovalMode = "edits";

/**
 * @description Rules and state of the general-settings onboarding step
 * @summary Held by `OnboardingStepScope` of the core plugin injector, so it lives and dies with
 * the plugin. Next stores the work folder in the workspace settings and the approval mode in
 * `sessionPermission` of the general settings. A refused folder or mode keeps the typed values and
 * says why under the field, which takes the focus. The values are read again at every opening of the
 * window and a late preferences load updates only what the person did not type.
 * @class DcfHarnessOnboardingSettingsService
 * @category Harness UI
 */
@Injectable()
export class DcfHarnessOnboardingSettingsService extends OnboardingStepState {
  /** Work folder of the AI inside a workspace, e.g. `workdocs/ai`. */
  readonly workFolder = signal<string>(this.preferences.workspaceDefaults.workFolder);
  /** Approval mode of the new sessions; starts at the stored one, or `edits`. */
  readonly mode = signal<OnboardingApprovalMode>(ONBOARDING_DEFAULT_APPROVAL_MODE);
  /** Error under the work folder field, or `null`. */
  readonly workFolderError = signal<OnboardingFieldError | null>(null);
  /** Error under the approval mode select, or `null`. */
  readonly modeError = signal<OnboardingFieldError | null>(null);
  /** The four approval modes offered, in the order of the chat. */
  readonly modes: readonly OnboardingApprovalMode[] = ONBOARDING_APPROVAL_MODES;
  /** Whether the person chose a mode; a late settings load no longer moves it. */
  private modeChosen = false;
  /** Whether the person typed a work folder; a late settings load no longer moves it. */
  private workFolderTyped = false;

  /** Forgets the typed state of the step. */
  protected clear(): void {
    this.modeChosen = false;
    this.workFolderTyped = false;
    this.workFolder.set(this.preferences.workspaceDefaults.workFolder);
    this.mode.set(ONBOARDING_DEFAULT_APPROVAL_MODE);
    this.workFolderError.set(null);
    this.modeError.set(null);
    this.busy.set(false);
  }

  /** Reads the stored work folder and approval mode, and applies a late load to what was not typed. */
  protected override afterOpen(): void {
    this.workFolder.set(this.storedWorkFolder());
    this.mode.set(this.storedMode());
    this.whenLoaded(() => {
      if (!this.workFolderTyped) this.workFolder.set(this.storedWorkFolder());
      if (!this.modeChosen) this.mode.set(this.storedMode());
    });
  }

  /** Work folder of the workspace settings, or the default for an empty one. */
  private storedWorkFolder(): string {
    return this.preferences.workspace().workFolder.trim() || this.preferences.workspaceDefaults.workFolder;
  }

  /** Approval mode of the general settings, or `edits` for an empty one. */
  private storedMode(): OnboardingApprovalMode {
    return this.preferences.general().sessionPermission || ONBOARDING_DEFAULT_APPROVAL_MODE;
  }

  /**
   * @description Store the work folder typed in the step
   * @param {string} value - relative folder inside the workspace.
   * @returns {void}
   * @method
   */
  setWorkFolder(value: string): void {
    this.workFolderTyped = true;
    this.workFolder.set(value ?? "");
    if (this.workFolderError()) this.workFolderError.set(null);
  }

  /**
   * @description Choose the approval mode of the new sessions
   * @param {OnboardingApprovalMode} mode - one of {@link modes}.
   * @returns {void}
   * @method
   */
  setMode(mode: OnboardingApprovalMode): void {
    if (!ONBOARDING_APPROVAL_MODES.includes(mode)) return;
    this.modeChosen = true;
    this.mode.set(mode);
    if (this.modeError()) this.modeError.set(null);
  }

  /**
   * @description Next: store the work folder and the approval mode
   * @summary A refused work folder (`400`) shows "Use a relative path inside the workspace." under
   * the field and takes the focus; any other failure keeps the values and says why under the field
   * that failed.
   * @return {Promise<boolean>} `true` when the page may move; `false` to stay with the reason.
   * @method
   */
  async complete(): Promise<boolean> {
    if (this.busy()) return false;
    const session = this.session;
    this.busy.set(true);
    this.workFolderError.set(null);
    this.modeError.set(null);
    try {
      const workFolder = this.workFolder().trim() || this.preferences.workspaceDefaults.workFolder;
      try {
        await this.preferences.saveWorkspace({ workFolder });
      } catch (cause: unknown) {
        if (session !== this.session) return false;
        this.workFolderError.set(workFolderError(cause));
        this.focusField("workFolder");
        return false;
      }
      if (session !== this.session) return false;
      try {
        await this.preferences.saveGeneral({ sessionPermission: this.mode() });
      } catch (cause: unknown) {
        if (session !== this.session) return false;
        this.modeError.set(onboardingFailedError(cause));
        this.focusField("mode");
        return false;
      }
      return session === this.session;
    } finally {
      if (session === this.session) this.busy.set(false);
    }
  }

  /** Asks the window to move the focus to the field the rule names. */
  private focusField(field: "workFolder" | "mode"): void {
    const selector =
      field === "mode"
        ? 'ngx-decaf-select[data-testid="onboarding-settings-mode"] [role="combobox"]'
        : 'ngx-decaf-folder-input[data-testid="onboarding-settings-workfolder"] input';
    this.requestFocus(selector);
  }
}

/** Error text under the work folder field for a folder settings save that failed. */
function workFolderError(error: unknown): OnboardingFieldError {
  const status = (error as { status?: unknown } | null)?.status;
  if (status === 400) return { key: "onboarding.general.workFolder.invalid" };
  return onboardingFailedError(error);
}
