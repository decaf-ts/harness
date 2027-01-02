/**
 * @module harness-core/ui/components/account
 * @description Account block of Settings > General.
 * @summary Draws the account of the harness from the answer of `GET /auth/session` kept by
 * {@link DcfHarnessAuthService}: with no account it offers user name, password and confirmation to
 * create it; with an account it shows the user name, the change-password form (current, new and
 * confirmation) and Sign out. A mismatch or a password out of bounds marks the field and sends
 * nothing. A limited device is told the account is managed on the computer and is offered no form.
 * @class DcfHarnessAccountComponent
 * @category Harness UI
 */
import {
  ChangeDetectionStrategy,
  Component,
  Injector,
  OnInit,
  computed,
  inject,
  input,
  signal,
} from "@angular/core";
import {
  DcfButtonComponent,
  DcfFieldErrorComponent,
  DcfInputFieldComponent,
  DcfLabelComponent,
  DcfPasswordFieldComponent,
  DcfTranslatePipe,
  Dynamic,
  generateRandomValue,
  mergeTheme,
} from "@decaf-ts/for-angular";
import { harnessErrorMessage } from "../../api/errors";
import {
  changeAccountPassword,
  createAccount,
  generateAccountToken,
  signOutAccount,
} from "../../handlers/account.handler";
import { checkAccountPassword, checkAccountUsername } from "../../helpers/account-rules";
import { DcfHarnessAuthService } from "../../services/auth.service";
import { harnessAccountTheme } from "./theme";
import type { IHarnessAccountTheme } from "./theme";

/** Error of the form that is not tied to one field. */
interface AccountFormError {
  readonly key: string;
  readonly params?: Readonly<Record<string, unknown>>;
}

function statusOf(error: unknown): number | undefined {
  const status = (error as { status?: unknown } | null)?.status;
  return typeof status === "number" ? status : undefined;
}

/**
 * @description Root account block of Settings > General (`ngx-decaf-harness-account`)
 * @summary It calls the account methods of {@link HarnessUiApi} through the helpers of the core
 * plugin and asks {@link DcfHarnessAuthService} again after every change, so the block and the
 * rest of the page see the new answer.
 * @class DcfHarnessAccountComponent
 * @category Harness UI
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-account",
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
  templateUrl: "./account.component.html",
  styleUrl: "./account.component.scss",
})
export class DcfHarnessAccountComponent implements OnInit {
  /** Theme override, merged one level over the default slots. */
  readonly theme = input<Partial<IHarnessAccountTheme>>();
  /** Effective theme slots. */
  protected readonly resolvedTheme = computed<IHarnessAccountTheme>(() =>
    mergeTheme<IHarnessAccountTheme>(harnessAccountTheme, this.theme())
  );

  private readonly auth = inject(DcfHarnessAuthService);
  private readonly injector = inject(Injector);

  /** Answer of `GET /auth/session` while there is one. */
  protected readonly answer = this.auth.session;
  /** Set when the server refused a write with `403`: a limited device. */
  private readonly managed = signal(false);
  /** Whether the account record cannot be read (`503`). */
  protected readonly unreadable = computed(() => this.auth.state().kind === "unreadable");
  /** Whether the caller is a limited device or the server refused a write for one. */
  protected readonly limited = computed(() => this.managed() || this.answer()?.limited === true);
  /** Whether an account exists on the server. */
  protected readonly accountExists = computed(() => this.answer()?.account === true);
  /** User name of the account, while admitted. */
  protected readonly username = computed(() => this.answer()?.username ?? "");
  /** Whether a request of the block works. */
  protected readonly busy = signal(false);
  /** Account token shown once after creating the account or generating a new one. */
  protected readonly revealedToken = signal<string | null>(null);
  /** Whether the last copy of the token worked. */
  protected readonly copied = signal(false);
  /** Label key of the generate-token button: a new token, or the first one. */
  protected readonly generateTokenLabel = computed(() =>
    this.answer()?.accountToken
      ? "settings.general.account.regenerateToken"
      : "settings.general.account.generateToken"
  );

  /** Fields of the create-account form. */
  protected readonly createUsername = signal("");
  protected readonly createPassword = signal("");
  protected readonly createConfirm = signal("");
  /** Errors under the fields of the create-account form. */
  protected readonly createUsernameError = signal<string | null>(null);
  protected readonly createPasswordError = signal<string | null>(null);
  protected readonly createConfirmError = signal<string | null>(null);

  /** Fields of the change-password form. */
  protected readonly changeCurrent = signal("");
  protected readonly changePassword = signal("");
  protected readonly changeConfirm = signal("");
  /** Errors under the fields of the change-password form. */
  protected readonly changeCurrentError = signal<string | null>(null);
  protected readonly changePasswordError = signal<string | null>(null);
  protected readonly changeConfirmError = signal<string | null>(null);

  /** Failure of the form that is not tied to one field. */
  protected readonly formError = signal<AccountFormError | null>(null);

  /** Id of the create user name field and its message. */
  readonly createUsernameId = `dcf-harness-account-username-${generateRandomValue()}`;
  readonly createPasswordId = `dcf-harness-account-password-${generateRandomValue()}`;
  readonly createConfirmId = `dcf-harness-account-confirm-${generateRandomValue()}`;
  readonly createUsernameErrorId = `dcf-harness-account-username-error-${generateRandomValue()}`;
  readonly createPasswordErrorId = `dcf-harness-account-password-error-${generateRandomValue()}`;
  readonly createConfirmErrorId = `dcf-harness-account-confirm-error-${generateRandomValue()}`;
  /** Id of the change-password fields and their messages. */
  readonly changeCurrentId = `dcf-harness-account-current-${generateRandomValue()}`;
  readonly changePasswordId = `dcf-harness-account-new-${generateRandomValue()}`;
  readonly changeConfirmId = `dcf-harness-account-new-confirm-${generateRandomValue()}`;
  readonly changeCurrentErrorId = `dcf-harness-account-current-error-${generateRandomValue()}`;
  readonly changePasswordErrorId = `dcf-harness-account-new-error-${generateRandomValue()}`;
  readonly changeConfirmErrorId = `dcf-harness-account-new-confirm-error-${generateRandomValue()}`;

  /** Reads the sign-in answer once for the block. */
  ngOnInit(): void {
    void this.auth.ensure().catch(() => undefined);
  }

  /**
   * @description Store the user name typed in the create form
   * @param {unknown} value - raw value from the input `inputEvent`.
   * @returns {void}
   * @method
   */
  setCreateUsername(value: unknown): void {
    this.createUsername.set((value ?? "").toString());
    if (this.createUsernameError()) this.createUsernameError.set(null);
  }

  /**
   * @description Store the password typed in the create form
   * @param {unknown} value - raw value from the input `inputEvent`.
   * @returns {void}
   * @method
   */
  setCreatePassword(value: unknown): void {
    this.createPassword.set((value ?? "").toString());
    if (this.createPasswordError()) this.createPasswordError.set(null);
  }

  /**
   * @description Store the confirmation typed in the create form
   * @param {unknown} value - raw value from the input `inputEvent`.
   * @returns {void}
   * @method
   */
  setCreateConfirm(value: unknown): void {
    this.createConfirm.set((value ?? "").toString());
    if (this.createConfirmError()) this.createConfirmError.set(null);
  }

  /**
   * @description Store the current password typed in the change form
   * @param {unknown} value - raw value from the input `inputEvent`.
   * @returns {void}
   * @method
   */
  setChangeCurrent(value: unknown): void {
    this.changeCurrent.set((value ?? "").toString());
    if (this.changeCurrentError()) this.changeCurrentError.set(null);
  }

  /**
   * @description Store the new password typed in the change form
   * @param {unknown} value - raw value from the input `inputEvent`.
   * @returns {void}
   * @method
   */
  setChangePassword(value: unknown): void {
    this.changePassword.set((value ?? "").toString());
    if (this.changePasswordError()) this.changePasswordError.set(null);
  }

  /**
   * @description Store the confirmation typed in the change form
   * @param {unknown} value - raw value from the input `inputEvent`.
   * @returns {void}
   * @method
   */
  setChangeConfirm(value: unknown): void {
    this.changeConfirm.set((value ?? "").toString());
    if (this.changeConfirmError()) this.changeConfirmError.set(null);
  }

  /**
   * @description Create the account: marks the invalid fields or sends the creation and asks the state again
   * @return {Promise<void>} resolves when the request ended.
   * @method
   */
  async create(): Promise<void> {
    if (this.busy()) return;
    const username = this.createUsername().trim();
    const password = this.createPassword();
    const usernameProblem = checkAccountUsername(username);
    const passwordProblems = checkAccountPassword(password, this.createConfirm());
    this.createUsernameError.set(usernameProblem ? "settings.general.account.errors.username" : null);
    this.createPasswordError.set(passwordProblems.password ? "settings.general.account.errors.password" : null);
    this.createConfirmError.set(passwordProblems.confirm ? "settings.general.account.errors.mismatch" : null);
    this.formError.set(null);
    if (usernameProblem || passwordProblems.password || passwordProblems.confirm) return;
    this.busy.set(true);
    try {
      const token = await createAccount(this.injector, username, password);
      await this.auth.refresh().catch(() => undefined);
      this.resetCreate();
      if (token) {
        this.revealedToken.set(token);
        this.copied.set(false);
      }
    } catch (error: unknown) {
      this.applyError(error);
    } finally {
      this.busy.set(false);
    }
  }

  /**
   * @description Generate a new account token: shows it once and asks the state again
   * @return {Promise<void>} resolves when the request ended.
   * @method
   */
  async generateToken(): Promise<void> {
    if (this.busy()) return;
    this.formError.set(null);
    this.busy.set(true);
    try {
      const token = await generateAccountToken(this.injector);
      this.revealedToken.set(token);
      this.copied.set(false);
      await this.auth.refresh().catch(() => undefined);
    } catch (error: unknown) {
      this.applyError(error);
    } finally {
      this.busy.set(false);
    }
  }

  /**
   * @description Copy the token shown once to the clipboard
   * @return {Promise<void>} resolves after the copy attempt.
   * @method
   */
  async copyToken(): Promise<void> {
    const token = this.revealedToken();
    if (!token) return;
    try {
      await navigator.clipboard.writeText(token);
      this.copied.set(true);
    } catch {
      this.copied.set(false);
    }
  }

  /**
   * @description Change the password: marks the invalid fields or sends the change and asks the state again
   * @return {Promise<void>} resolves when the request ended.
   * @method
   */
  async change(): Promise<void> {
    if (this.busy()) return;
    const current = this.changeCurrent();
    const password = this.changePassword();
    const problems = checkAccountPassword(password, this.changeConfirm());
    this.changeCurrentError.set(current ? null : "settings.general.account.errors.current");
    this.changePasswordError.set(problems.password ? "settings.general.account.errors.password" : null);
    this.changeConfirmError.set(problems.confirm ? "settings.general.account.errors.mismatch" : null);
    this.formError.set(null);
    if (!current || problems.password || problems.confirm) return;
    this.busy.set(true);
    try {
      await changeAccountPassword(this.injector, current, password);
      await this.auth.refresh().catch(() => undefined);
      this.resetChange();
    } catch (error: unknown) {
      if (statusOf(error) === 401) {
        this.changeCurrentError.set("settings.general.account.errors.wrongCurrent");
      } else {
        this.applyError(error);
      }
    } finally {
      this.busy.set(false);
    }
  }

  /** Signs out: ends the session, deletes a saved token and loads the login screen. */
  signOut(): void {
    void signOutAccount(this.injector);
  }

  private resetCreate(): void {
    this.createUsername.set("");
    this.createPassword.set("");
    this.createConfirm.set("");
    this.createUsernameError.set(null);
    this.createPasswordError.set(null);
    this.createConfirmError.set(null);
  }

  private resetChange(): void {
    this.changeCurrent.set("");
    this.changePassword.set("");
    this.changeConfirm.set("");
    this.changeCurrentError.set(null);
    this.changePasswordError.set(null);
    this.changeConfirmError.set(null);
  }

  private applyError(error: unknown): void {
    const status = statusOf(error);
    if (status === 403) {
      this.managed.set(true);
      return;
    }
    if (status === 429) {
      this.formError.set({ key: "settings.general.account.errors.limited" });
      return;
    }
    if (status === 503) {
      this.formError.set({ key: "settings.general.account.errors.unreadable" });
      return;
    }
    this.formError.set({
      key: "settings.general.account.errors.failed",
      params: { reason: harnessErrorMessage(error) },
    });
  }
}
