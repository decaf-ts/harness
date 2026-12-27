/**
 * @module harness-workspaces/ui/components/onboarding
 * @description Content of the first-workspace step of the onboarding window.
 * @summary Draws the folder field with its Choose button and the shared folder browser, the name
 * that follows the folder until typed, and the approval mode with the text of the chosen one. The
 * rules live in {@link DcfHarnessWorkspacesOnboardingService}; the window draws the title, the
 * text, the buttons and the status line.
 */
import { CommonModule } from "@angular/common";
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  computed,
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
  DcfSelectComponent,
  DcfTranslatePipe,
  Dynamic,
  generateRandomValue,
} from "@decaf-ts/for-angular";
import { DcfHarnessHomeRowComponent } from "@decaf-ts/harness-core/ui";
import { DcfHarnessWorkspacesFolderBrowserComponent } from "../folder-browser/folder-browser.component";
import { DcfHarnessWorkspacesOnboardingService } from "../../services/onboarding.service";
import type { OnboardingApprovalMode } from "../../services/onboarding.service";
import { onboardingTheme } from "./theme";
import type { IOnboardingTheme } from "./theme";

/**
 * @description First-workspace step content (`ngx-decaf-harness-workspaces-onboarding`)
 * @summary A folder field and its Choose button on one line that open the shared folder browser
 * below; a name that follows the folder until the person types another; the approval mode with the
 * text of the chosen one below; the work folder field with its explanation; and the shared global
 * folder row of the core plugin. An error under the folder or work folder field marks the field and
 * takes the focus. The step services every rule through {@link DcfHarnessWorkspacesOnboardingService}.
 * @class DcfHarnessWorkspacesOnboardingComponent
 * @category Harness UI
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-workspaces-onboarding",
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    CommonModule,
    DcfButtonComponent,
    DcfFieldErrorComponent,
    DcfInputFieldComponent,
    DcfLabelComponent,
    DcfSelectComponent,
    DcfTranslatePipe,
    DcfHarnessHomeRowComponent,
    DcfHarnessWorkspacesFolderBrowserComponent,
  ],
  templateUrl: "./onboarding.component.html",
  styleUrl: "./onboarding.component.scss",
})
export class DcfHarnessWorkspacesOnboardingComponent {
  /** Theme slots of the step content. */
  readonly theme: IOnboardingTheme = onboardingTheme;
  protected readonly service = inject(DcfHarnessWorkspacesOnboardingService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  /** Id of the folder input, shared with its label. */
  readonly folderInputId = `dcf-harness-workspaces-onboarding-folder-${generateRandomValue()}`;
  /** Id of the error line under the folder field. */
  readonly folderErrorId = `dcf-harness-workspaces-onboarding-folder-error-${generateRandomValue()}`;
  /** Id of the name input, shared with its label. */
  readonly nameInputId = `dcf-harness-workspaces-onboarding-name-${generateRandomValue()}`;
  /** Id of the approval mode select, shared with its label. */
  readonly modeSelectId = `dcf-harness-workspaces-onboarding-mode-${generateRandomValue()}`;
  /** Id of the work folder input, shared with its label. */
  readonly workFolderInputId = `dcf-harness-workspaces-onboarding-workfolder-${generateRandomValue()}`;
  /** Id of the helper line of the work folder field. */
  readonly workFolderHintId = `dcf-harness-workspaces-onboarding-workfolder-hint-${generateRandomValue()}`;
  /** Id of the error line under the work folder field. */
  readonly workFolderErrorId = `dcf-harness-workspaces-onboarding-workfolder-error-${generateRandomValue()}`;

  /** Whether the shared folder browser is open below the folder line. */
  readonly browserOpen = signal(false);
  /** New folder name typed in the browser's create row. */
  readonly browserNewFolderName = signal("");

  /** The four approval modes with the names the chat gives them. */
  readonly modeOptions = this.service.modes.map((mode) => ({
    value: mode,
    text: `harness.workspace.approval.mode.${mode}`,
  }));
  /** Translation key of the text of the chosen approval mode. */
  readonly modeDescriptionKey = computed(() => `harness.workspace.approval.description.${this.service.mode()}`);

  constructor() {
    effect(() => {
      const workFolderError = this.service.workFolderError();
      const folderError = this.service.error();
      if (!workFolderError && !folderError) return;
      untracked(() => {
        const testId = workFolderError ? "onboarding-workspace-workfolder" : "onboarding-workspace-folder";
        this.host.nativeElement
          .querySelector<HTMLInputElement>(`ngx-decaf-input[data-testid="${testId}"] input`)
          ?.focus();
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
   * @description Store a work folder typed in its field
   * @param {unknown} value - raw value from the input `inputEvent`.
   * @returns {void}
   * @method
   */
  handleWorkFolderInput(value: unknown): void {
    this.service.setWorkFolder((value ?? "").toString());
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
   * @description Choose the approval mode of the select
   * @param {unknown} event - the select `changeEvent` carrying the chosen value.
   * @returns {void}
   * @method
   */
  handleModeChange(event: unknown): void {
    const value = (event as { value?: unknown } | null)?.value;
    this.service.setMode((value ?? "") as OnboardingApprovalMode);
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
    this.host.nativeElement
      .querySelector<HTMLElement>('[data-testid="onboarding-workspace-choose"] button')
      ?.focus();
  }

  /** Move focus to the folder input after a folder is chosen. */
  private focusFolderInput(): void {
    this.host.nativeElement
      .querySelector<HTMLElement>('ngx-decaf-input[data-testid="onboarding-workspace-folder"] input')
      ?.focus();
  }
}
