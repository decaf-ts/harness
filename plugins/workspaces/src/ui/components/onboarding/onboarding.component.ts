/**
 * @module harness-workspaces/ui/components/onboarding
 * @description Content of the first-workspace step of the onboarding window.
 * @summary Draws the required shared folder field (typed or chosen in its folder browser below)
 * and the name that follows the folder until typed. The rules live in
 * {@link DcfHarnessWorkspacesOnboardingService}; the window draws the title, the text, the buttons
 * ("Next"/"Próximo" on this step, Skip), the status line and the destination.
 */
import {
  ChangeDetectionStrategy,
  Component,
  effect,
  inject,
  signal,
  untracked,
} from "@angular/core";
import {
  DcfInputFieldComponent,
  DcfLabelComponent,
  DcfTranslatePipe,
  Dynamic,
  generateRandomValue,
} from "@decaf-ts/for-angular";
import { DcfHarnessOnboardingService, OnboardingStepScope } from "@decaf-ts/harness-core/ui/shell";
import { DcfHarnessFolderFieldComponent } from "@decaf-ts/harness-core/ui";
import { DcfHarnessWorkspacesOnboardingService } from "../../services/onboarding.service";
import { onboardingTheme } from "./theme";
import type { IOnboardingTheme } from "./theme";

/**
 * @description First-workspace step content (`ngx-decaf-harness-workspaces-onboarding`)
 * @summary A required folder field from the core (`ngx-decaf-harness-folder-field`) whose "Choose"
 * opens the shared folder browser below it, and a name that follows the folder until the person
 * types another. An error under the folder field marks the field and takes the focus. The step
 * services every rule through {@link DcfHarnessWorkspacesOnboardingService}.
 * @class DcfHarnessWorkspacesOnboardingComponent
 * @category Harness UI
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-workspaces-onboarding",
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    DcfInputFieldComponent,
    DcfLabelComponent,
    DcfTranslatePipe,
    DcfHarnessFolderFieldComponent,
  ],
  templateUrl: "./onboarding.component.html",
  styleUrl: "./onboarding.component.scss",
})
export class DcfHarnessWorkspacesOnboardingComponent {
  /** Theme slots of the step content. */
  readonly theme: IOnboardingTheme = onboardingTheme;
  protected readonly service = inject(OnboardingStepScope).get(DcfHarnessWorkspacesOnboardingService);
  private readonly onboarding = inject(DcfHarnessOnboardingService);

  /** Id of the name input, shared with its label. */
  readonly nameInputId = `dcf-harness-workspaces-onboarding-name-${generateRandomValue()}`;

  /** Whether the shared folder browser of the folder field is open. */
  readonly browserOpen = signal(false);

  constructor() {
    effect(() => {
      // A new opening starts with the folder browser closed, whatever this cached component held.
      this.onboarding.opening();
      untracked(() => this.browserOpen.set(false));
    });
  }

  /**
   * @description Follow a folder typed or chosen in the folder field
   * @param {unknown} value - raw value from the field `inputEvent`.
   * @returns {void}
   * @method
   */
  handleFolderInput(value: unknown): void {
    this.service.setFolder((value ?? "").toString());
  }

  /**
   * @description Store a name typed in the name field
   * @param {unknown} value - raw value from the input `inputEvent`.
   * @returns {void}
   * @method
   */
  handleNameInput(value: unknown): void {
    this.service.setName((value ?? "").toString());
  }
}
