/**
 * @module harness-workspaces/ui/components/onboarding
 * @description Content of the first-workspace step of the onboarding window.
 * @summary Draws the required folder field with its Choose button and the shared folder browser,
 * and the name that follows the folder until typed. The rules live in
 * {@link DcfHarnessWorkspacesOnboardingService}; the window draws the title, the text, the buttons
 * (Create and start, Skip), the status line and the destination.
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
  DcfButtonComponent,
  DcfFieldErrorComponent,
  DcfInputFieldComponent,
  DcfLabelComponent,
  DcfTranslatePipe,
  Dynamic,
  generateRandomValue,
} from "@decaf-ts/for-angular";
import { DcfHarnessOnboardingService, OnboardingStepScope } from "@decaf-ts/harness-core/ui/shell";
import { DcfHarnessWorkspacesFolderBrowserComponent } from "../folder-browser/folder-browser.component";
import { DcfHarnessWorkspacesOnboardingService } from "../../services/onboarding.service";
import { onboardingTheme } from "./theme";
import type { IOnboardingTheme } from "./theme";

/**
 * @description First-workspace step content (`ngx-decaf-harness-workspaces-onboarding`)
 * @summary A required folder field and its Choose button on one line that open the shared folder
 * browser below; a name that follows the folder until the person types another. An error under the
 * folder field marks the field and takes the focus. The step services every rule through
 * {@link DcfHarnessWorkspacesOnboardingService}.
 * @class DcfHarnessWorkspacesOnboardingComponent
 * @category Harness UI
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-workspaces-onboarding",
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    DcfButtonComponent,
    DcfFieldErrorComponent,
    DcfInputFieldComponent,
    DcfLabelComponent,
    DcfTranslatePipe,
    DcfHarnessWorkspacesFolderBrowserComponent,
  ],
  templateUrl: "./onboarding.component.html",
  styleUrl: "./onboarding.component.scss",
})
export class DcfHarnessWorkspacesOnboardingComponent {
  /** Theme slots of the step content. */
  readonly theme: IOnboardingTheme = onboardingTheme;
  protected readonly service = inject(OnboardingStepScope).get(DcfHarnessWorkspacesOnboardingService);
  private readonly onboarding = inject(DcfHarnessOnboardingService);

  /** Id of the folder input, shared with its label. */
  readonly folderInputId = `dcf-harness-workspaces-onboarding-folder-${generateRandomValue()}`;
  /** Id of the error line under the folder field. */
  readonly folderErrorId = `dcf-harness-workspaces-onboarding-folder-error-${generateRandomValue()}`;
  /** Id of the helper line under the folder field. */
  readonly folderHintId = `dcf-harness-workspaces-onboarding-folder-hint-${generateRandomValue()}`;
  /** Id of the name input, shared with its label. */
  readonly nameInputId = `dcf-harness-workspaces-onboarding-name-${generateRandomValue()}`;

  /** Whether the shared folder browser is open below the folder line. */
  readonly browserOpen = signal(false);
  /** New folder name typed in the browser's create row. */
  readonly browserNewFolderName = signal("");

  constructor() {
    effect(() => {
      // A new opening starts with the folder browser closed, whatever this cached component held.
      this.onboarding.opening();
      untracked(() => {
        this.browserOpen.set(false);
        this.browserNewFolderName.set("");
      });
    });
  }

  /**
   * @description Follow a folder typed in the folder field
   * @param {unknown} value - raw value from the input `inputEvent`.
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

  /**
   * @description Open or close the folder browser below the folder line
   * @returns {void}
   * @method
   */
  toggleBrowser(): void {
    this.browserNewFolderName.set("");
    this.browserOpen.update((open) => !open);
  }

  /**
   * @description Fill the folder with the directory chosen in the browser and close it
   * @param {string} path - absolute directory chosen with the browser's "Use this folder".
   * @returns {void}
   * @method
   */
  handleUseFolder(path: string): void {
    if (!path) return;
    this.service.setFolder(path);
    this.browserOpen.set(false);
    this.focusFolderInput();
  }

  /**
   * @description Close the folder browser and give the focus back to Choose
   * @summary Runs on Escape from the browser; the dialog and the onboarding window stay open.
   * @returns {void}
   * @method
   */
  handleBrowserClose(): void {
    this.browserOpen.set(false);
    this.onboarding.requestFocus('[data-testid="onboarding-workspace-choose"] button');
  }

  /** Move focus to the folder input after a folder is chosen. */
  private focusFolderInput(): void {
    this.onboarding.requestFocus('ngx-decaf-input[data-testid="onboarding-workspace-folder"] input');
  }
}
