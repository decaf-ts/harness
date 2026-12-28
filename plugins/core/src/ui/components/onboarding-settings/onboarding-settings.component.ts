/**
 * @module harness-core/ui/components/onboarding-settings
 * @description Content of the general-settings step of the onboarding window.
 * @summary Draws the work folder field, the shared global folder row and the approval mode select
 * with the text of the chosen one. The rules live in
 * {@link DcfHarnessOnboardingSettingsService}; the window draws the title, the text, the buttons
 * and the status line.
 */
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
} from "@angular/core";
import {
  DcfFieldErrorComponent,
  DcfLabelComponent,
  DcfSelectComponent,
  DcfTranslatePipe,
  Dynamic,
  generateRandomValue,
} from "@decaf-ts/for-angular";
import { OnboardingStepScope } from "@decaf-ts/harness-core/ui/shell";
import { DcfHarnessFolderFieldComponent } from "../folder-field/folder-field.component";
import { DcfHarnessHomeRowComponent } from "../home-row/home-row.component";
import { DcfHarnessOnboardingSettingsService } from "../../onboarding/onboarding-settings.service";
import type { OnboardingApprovalMode } from "../../onboarding/onboarding-settings.service";
import { onboardingSettingsTheme } from "./theme";
import type { IOnboardingSettingsTheme } from "./theme";

/**
 * @description General-settings step content (`ngx-decaf-harness-onboarding-settings`)
 * @summary The work folder field with its explanation (typed only: the folder is relative to
 * each workspace), the shared global folder row and the approval mode with the text of the chosen
 * one below; an error under the work folder or mode field marks the field and takes the focus. The
 * step services every rule through {@link DcfHarnessOnboardingSettingsService}.
 * @class DcfHarnessOnboardingSettingsComponent
 * @category Harness UI
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-onboarding-settings",
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    DcfFieldErrorComponent,
    DcfLabelComponent,
    DcfSelectComponent,
    DcfTranslatePipe,
    DcfHarnessFolderFieldComponent,
    DcfHarnessHomeRowComponent,
  ],
  templateUrl: "./onboarding-settings.component.html",
  styleUrl: "./onboarding-settings.component.scss",
})
export class DcfHarnessOnboardingSettingsComponent {
  /** Theme slots of the step content. */
  readonly theme: IOnboardingSettingsTheme = onboardingSettingsTheme;
  protected readonly service = inject(OnboardingStepScope).get(DcfHarnessOnboardingSettingsService);

  /** Id of the approval mode select, shared with its label. */
  readonly modeSelectId = `dcf-harness-onboarding-settings-mode-${generateRandomValue()}`;
  /** Id of the text of the chosen approval mode. */
  readonly modeDescriptionId = `dcf-harness-onboarding-settings-mode-description-${generateRandomValue()}`;
  /** Id of the error line under the approval mode select. */
  readonly modeErrorId = `dcf-harness-onboarding-settings-mode-error-${generateRandomValue()}`;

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
