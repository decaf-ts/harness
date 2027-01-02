/**
 * @module harness-core/ui/onboarding/onboarding-account.service
 * @description Rules of the account step of the onboarding window.
 * @summary Owns the user name, password and confirmation of the step. The step is the last and
 * optional: with no account the person may create it (the session cookie signs the browser in, so
 * no login screen follows), pressing Finish with empty fields creates nothing, and an existing
 * account is only told. Mismatches and out-of-bounds passwords mark their field and send nothing.
 * The window calls the hooks (`complete`, `closed`) in the injector of the core plugin; the
 * instance is held by `OnboardingStepScope` of that injector and dies with the plugin.
 */
import { Injector, Injectable, computed, inject, signal } from "@angular/core";
import { createAccount } from "../handlers/account.handler";
import { checkAccountPassword, checkAccountUsername } from "../helpers/account-rules";
import { DcfHarnessAuthService } from "../services/auth.service";
import { OnboardingStepState, onboardingFailedError } from "./step-state";
import type { OnboardingFieldError } from "./step-state";

function statusOf(error: unknown): number | undefined {
  const status = (error as { status?: unknown } | null)?.status;
  return typeof status === "number" ? status : undefined;
}

/**
 * @description Rules and state of the account onboarding step
 * @summary Held by `OnboardingStepScope` of the core plugin injector, so it lives and dies with
 * the plugin. It reads `GET /auth/session` from {@link DcfHarnessAuthService}: when an account
 * exists it creates nothing and the step finishes; otherwise Finish creates the account when a
 * user name or a password was typed. A refusal keeps the page and says why under the field.
 * @class DcfHarnessOnboardingAccountService
 * @category Harness UI
 */
@Injectable()
export class DcfHarnessOnboardingAccountService extends OnboardingStepState {
  private readonly auth = inject(DcfHarnessAuthService);
  private readonly injector = inject(Injector);

  /** User name typed in the step. */
  readonly username = signal("");
  /** Password typed in the step. */
  readonly password = signal("");
  /** Confirmation typed in the step. */
  readonly confirm = signal("");
  /** Error under the user name field, or `null`. */
  readonly usernameError = signal<OnboardingFieldError | null>(null);
  /** Error under the password field, or `null`. */
  readonly passwordError = signal<OnboardingFieldError | null>(null);
  /** Error under the confirmation field, or `null`. */
  readonly confirmError = signal<OnboardingFieldError | null>(null);
  /** Failure of the step that is not tied to one field, or `null`. */
  readonly formError = signal<OnboardingFieldError | null>(null);
  /** Account token of the account just created, shown once until the next press. */
  readonly createdToken = signal<string | null>(null);
  /** Whether an account already exists on the server. */
  readonly existing = computed(() => this.auth.session()?.account === true);
  /** User name of the existing account, while admitted. */
  readonly existingUsername = computed(() => this.auth.session()?.username ?? "");

  /** Forgets the typed state of the step. */
  protected clear(): void {
    this.username.set("");
    this.password.set("");
    this.confirm.set("");
    this.usernameError.set(null);
    this.passwordError.set(null);
    this.confirmError.set(null);
    this.formError.set(null);
    this.createdToken.set(null);
    this.busy.set(false);
  }

  /** Reads the sign-in answer again on each opening of the window. */
  protected override afterOpen(): void {
    void this.auth.ensure().catch(() => undefined);
  }

  /**
   * @description Store the user name typed in the step
   * @param {string} value - typed user name.
   * @returns {void}
   * @method
   */
  setUsername(value: string): void {
    this.username.set(value ?? "");
    if (this.usernameError()) this.usernameError.set(null);
  }

  /**
   * @description Store the password typed in the step
   * @param {string} value - typed password.
   * @returns {void}
   * @method
   */
  setPassword(value: string): void {
    this.password.set(value ?? "");
    if (this.passwordError()) this.passwordError.set(null);
  }

  /**
   * @description Store the confirmation typed in the step
   * @param {string} value - typed confirmation.
   * @returns {void}
   * @method
   */
  setConfirm(value: string): void {
    this.confirm.set(value ?? "");
    if (this.confirmError()) this.confirmError.set(null);
  }

  /**
   * @description Finish: create the account when one was typed and none exists
   * @summary An existing account finishes with nothing created; empty fields finish without
   * creating; a mismatch or an out-of-bounds value marks its field and takes the focus. A created
   * account signs the browser in through the session cookie, shows its token once and stays; the
   * next press finishes.
   * @return {Promise<boolean>} `true` when the window may end; `false` to stay with the reason or the token.
   * @method
   */
  async complete(): Promise<boolean> {
    if (this.busy()) return false;
    const session = this.session;
    this.busy.set(true);
    this.usernameError.set(null);
    this.passwordError.set(null);
    this.confirmError.set(null);
    this.formError.set(null);
    try {
      await this.auth.ensure().catch(() => undefined);
      if (session !== this.session) return false;
      if (this.createdToken()) return true;
      if (this.existing()) return true;
      const username = this.username().trim();
      const password = this.password();
      const confirm = this.confirm();
      if (!username && !password && !confirm) return true;
      const usernameProblem = checkAccountUsername(username);
      const passwordProblems = checkAccountPassword(password, confirm);
      this.usernameError.set(usernameProblem ? { key: "onboarding.account.errors.username" } : null);
      this.passwordError.set(passwordProblems.password ? { key: "onboarding.account.errors.password" } : null);
      this.confirmError.set(passwordProblems.confirm ? { key: "onboarding.account.errors.mismatch" } : null);
      if (usernameProblem || passwordProblems.password || passwordProblems.confirm) {
        this.focusFirstProblem(usernameProblem, passwordProblems.password);
        return false;
      }
      try {
        const token = await createAccount(this.injector, username, password);
        await this.auth.refresh().catch(() => undefined);
        if (session !== this.session) return false;
        if (token) {
          this.createdToken.set(token);
          return false;
        }
        return true;
      } catch (cause: unknown) {
        if (session !== this.session) return false;
        const status = statusOf(cause);
        if (status === 409) {
          await this.auth.refresh().catch(() => undefined);
          return session === this.session;
        }
        if (status === 403) {
          this.formError.set({ key: "onboarding.account.errors.managed" });
        } else if (status === 429) {
          this.formError.set({ key: "onboarding.account.errors.limited" });
        } else {
          this.formError.set(onboardingFailedError(cause));
        }
        return false;
      }
    } finally {
      if (session === this.session) this.busy.set(false);
    }
  }

  /** Asks the window to move the focus to the first field with a problem. */
  private focusFirstProblem(usernameProblem: unknown, passwordProblem: unknown): void {
    const selector = usernameProblem
      ? 'ngx-decaf-input[data-testid="onboarding-account-username"] input'
      : passwordProblem
        ? 'ngx-decaf-password-field[data-testid="onboarding-account-password"] input'
        : 'ngx-decaf-password-field[data-testid="onboarding-account-confirm"] input';
    this.requestFocus(selector);
  }
}
