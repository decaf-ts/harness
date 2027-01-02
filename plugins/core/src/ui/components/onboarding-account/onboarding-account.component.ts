/**
 * @module harness-core/ui/components/onboarding-account
 * @description Content of the account step of the onboarding window.
 * @summary Draws the optional account: with no account the one-line explanation and the user name,
 * password and confirmation fields with their errors; with an existing account only the line
 * saying so. The rules live in {@link DcfHarnessOnboardingAccountService}; the window draws the
 * title, the text, the buttons (Finish, Skip) and the status line.
 */
import { ChangeDetectionStrategy, Component, inject, signal } from "@angular/core";
import {
  DcfButtonComponent,
  DcfFieldErrorComponent,
  DcfInputFieldComponent,
  DcfLabelComponent,
  DcfPasswordFieldComponent,
  DcfTranslatePipe,
  Dynamic,
  generateRandomValue,
} from "@decaf-ts/for-angular";
import { OnboardingStepScope } from "@decaf-ts/harness-core/ui/shell";
import { DcfHarnessOnboardingAccountService } from "../../onboarding/onboarding-account.service";
import { onboardingAccountTheme } from "./theme";
import type { IOnboardingAccountTheme } from "./theme";

/**
 * @description Account step content (`ngx-decaf-harness-onboarding-account`)
 * @summary The optional account as the last step: the intro line, the three fields and their
 * errors, or the line of an existing account. Every rule lives in
 * {@link DcfHarnessOnboardingAccountService}.
 * @class DcfHarnessOnboardingAccountComponent
 * @category Harness UI
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-onboarding-account",
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    DcfButtonComponent,
    DcfFieldErrorComponent,
    DcfInputFieldComponent,
    DcfLabelComponent,
    DcfPasswordFieldComponent,
    DcfTranslatePipe,
  ],
  templateUrl: "./onboarding-account.component.html",
  styleUrl: "./onboarding-account.component.scss",
})
export class DcfHarnessOnboardingAccountComponent {
  /** Theme slots of the step content. */
  readonly theme: IOnboardingAccountTheme = onboardingAccountTheme;
  protected readonly service = inject(OnboardingStepScope).get(DcfHarnessOnboardingAccountService);

  /** Whether the last copy of the created token worked. */
  protected readonly copied = signal(false);

  /** Ids of the fields, shared with their labels. */
  readonly usernameId = `dcf-harness-onboarding-account-username-${generateRandomValue()}`;
  readonly passwordId = `dcf-harness-onboarding-account-password-${generateRandomValue()}`;
  readonly confirmId = `dcf-harness-onboarding-account-confirm-${generateRandomValue()}`;
  /** Ids of the error lines under the fields. */
  readonly usernameErrorId = `dcf-harness-onboarding-account-username-error-${generateRandomValue()}`;
  readonly passwordErrorId = `dcf-harness-onboarding-account-password-error-${generateRandomValue()}`;
  readonly confirmErrorId = `dcf-harness-onboarding-account-confirm-error-${generateRandomValue()}`;

  /**
   * @description Store the user name typed in its field
   * @param {unknown} value - raw value from the input `inputEvent`.
   * @returns {void}
   * @method
   */
  handleUsernameInput(value: unknown): void {
    this.service.setUsername((value ?? "").toString());
  }

  /**
   * @description Store the password typed in its field
   * @param {unknown} value - raw value from the input `inputEvent`.
   * @returns {void}
   * @method
   */
  handlePasswordInput(value: unknown): void {
    this.service.setPassword((value ?? "").toString());
  }

  /**
   * @description Store the confirmation typed in its field
   * @param {unknown} value - raw value from the input `inputEvent`.
   * @returns {void}
   * @method
   */
  handleConfirmInput(value: unknown): void {
    this.service.setConfirm((value ?? "").toString());
  }

  /**
   * @description Copy the token of the account just created to the clipboard
   * @return {Promise<void>} resolves after the copy attempt.
   * @method
   */
  async copyToken(): Promise<void> {
    const token = this.service.createdToken();
    if (!token) return;
    try {
      await navigator.clipboard.writeText(token);
      this.copied.set(true);
    } catch {
      this.copied.set(false);
    }
  }
}
