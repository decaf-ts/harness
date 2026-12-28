/**
 * @module harness-workspaces/ui/components/onboarding-settings
 * @description Content of the general-settings step of the onboarding window.
 * @summary Draws the work folder field, the shared global folder row of the core plugin and the
 * approval mode select with the text of the chosen one. The rules live in
 * {@link DcfHarnessWorkspacesOnboardingSettingsService}; the window draws the title, the text, the
 * buttons and the status line.
 */
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
} from "@angular/core";
import {
  DcfFieldErrorComponent,
  DcfInputFieldComponent,
  DcfLabelComponent,
  DcfSelectComponent,
  DcfTranslatePipe,
  Dynamic,
  generateRandomValue,
} from "@decaf-ts/for-angular";
import { DcfHarnessHomeRowComponent } from "@decaf-ts/harness-core/ui";
import { OnboardingStepScope } from "@decaf-ts/harness-core/ui/shell";
import { DcfHarnessWorkspacesOnboardingSettingsService } from "../../services/onboarding-settings.service";
import type { OnboardingApprovalMode } from "../../services/onboarding-shared";
import { onboardingSettingsTheme } from "./theme";
import type { IOnboardingSettingsTheme } from "./theme";

/**
 * @description General-settings step content (`ngx-decaf-harness-workspaces-onboarding-settings`)
 * @summary The work folder field with its explanation, the shared global folder row of the core
 * plugin, and the approval mode with the text of the chosen one below; an error under the work
 * folder or mode field marks the field and takes the focus. The step services every rule through
 * {@link DcfHarnessWorkspacesOnboardingSettingsService}.
 * @class DcfHarnessWorkspacesOnboardingSettingsComponent
 * @category Harness UI
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-workspaces-onboarding-settings",
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    DcfFieldErrorComponent,
    DcfInputFieldComponent,
    DcfLabelComponent,
    DcfSelectComponent,
    DcfTranslatePipe,
    DcfHarnessHomeRowComponent,
  ],
  templateUrl: "./onboarding-settings.component.html",
  styleUrl: "./onboarding-settings.component.scss",
})
export class DcfHarnessWorkspacesOnboardingSettingsComponent {
  /** Theme slots of the step content. */
  readonly theme: IOnboardingSettingsTheme = onboardingSettingsTheme;
  protected readonly service = inject(OnboardingStepScope).get(DcfHarnessWorkspacesOnboardingSettingsService);

  /** Id of the work folder input, shared with its label. */
  readonly workFolderInputId = `dcf-harness-workspaces-onboarding-settings-workfolder-${generateRandomValue()}`;
  /** Id of the helper line of the work folder field. */
  readonly workFolderHintId = `dcf-harness-workspaces-onboarding-settings-workfolder-hint-${generateRandomValue()}`;
  /** Id of the error line under the work folder field. */
  readonly workFolderErrorId = `dcf-harness-workspaces-onboarding-settings-workfolder-error-${generateRandomValue()}`;
  /** Id of the approval mode select, shared with its label. */
  readonly modeSelectId = `dcf-harness-workspaces-onboarding-settings-mode-${generateRandomValue()}`;
  /** Id of the text of the chosen approval mode. */
  readonly modeDescriptionId = `dcf-harness-workspaces-onboarding-settings-mode-description-${generateRandomValue()}`;
  /** Id of the error line under the approval mode select. */
  readonly modeErrorId = `dcf-harness-workspaces-onboarding-settings-mode-error-${generateRandomValue()}`;

  /** The four approval modes with the names the chat gives them. */
  readonly modeOptions = this.service.modes.map((mode) => ({
    value: mode,
    text: `harness.workspace.approval.mode.${mode}`,
  }));
  /** Translation key of the text of the chosen approval mode. */
  readonly modeDescriptionKey = computed(() => `harness.workspace.approval.description.${this.service.mode()}`);

  /**
   * @description Store a work folder typed in its field
   * @param {unknown} value - raw value from the input `inputEvent`.
   * @returns {void}
   * @method
   */
  handleWorkFolderInput(value: unknown): void {
    this.service.setWorkFolder((value ?? "").toString());
  }

  /**
   * @description Choose the approval mode of the select
   * @param {unknown} event - the select `changeEvent` carrying the chosen value.
   * @returns {void}
   * @method
   */
  handleModeChange(event: unknown): void {
    const value = (event as { value?: unknown } | null)?.value;
    this.service.setMode((value ?? "") as OnboardingApprovalMode);
  }
}
