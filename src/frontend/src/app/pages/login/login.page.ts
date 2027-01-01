/**
 * @module app/pages/login/login.page
 * @description Login screen of the harness client (`/login`).
 * @summary The core plugin serves the two decorated form models, their handlers and the sign-in
 * state; this page mounts them. Under the brand, the account form is drawn with the token button
 * beside Sign in; with no account the button stands alone. The button opens the shared token modal with the
 * token form; a wrong token is told inside it. With no account the page says the account is
 * created on the computer with `harness account set`; an unreadable account is told as such. An
 * admitted caller is sent on to the requested address instead of being shown the login screen.
 */
import { ChangeDetectionStrategy, Component, ElementRef, computed, effect, inject, signal } from "@angular/core";
import { Router } from "@angular/router";
import { DcfButtonComponent, DcfRendererComponent, DcfDialogComponent } from "@decaf-ts/for-angular";
import { TranslatePipe } from "@ngx-translate/core";
import {
  ACCOUNT_SIGN_IN_ERROR_EVENT,
  ACCOUNT_SIGN_IN_HANDLERS,
  ACCOUNT_TOKEN_ERROR_EVENT,
  ACCOUNT_TOKEN_HANDLERS,
  AccountSignInForm,
  AccountTokenForm,
  DcfHarnessAuthService,
  type SignInErrorKind,
} from "@decaf-ts/harness-core/ui/shell";
import { signInDestination } from "../../services/sign-in-destination";
import { harnessLoginTheme, type IHarnessLoginTheme } from "./theme";

const SIGN_IN_ERROR_KEYS: Readonly<Record<string, string>> = {
  wrong: "login.error.wrong",
  limited: "login.error.limited",
  unreadable: "login.error.unreadable",
  failed: "login.error.failed",
  token: "login.error.token",
};

/**
 * @description Login screen of the application
 * @class DcfHarnessLoginPageComponent
 */
@Component({
  selector: "app-login-page",
  standalone: true,
  imports: [DcfButtonComponent, DcfDialogComponent, DcfRendererComponent, TranslatePipe],
  templateUrl: "./login.page.html",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DcfHarnessLoginPageComponent {
  /** Theme slots of the screen. */
  protected readonly theme: IHarnessLoginTheme = harnessLoginTheme;
  private readonly auth = inject(DcfHarnessAuthService);
  private readonly router = inject(Router);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  /** Sign-in state of the page. */
  protected readonly state = this.auth.state;

  /** Server answer while there is one. */
  protected readonly answer = computed(() => {
    const state = this.state();
    return state.kind === "answer" ? state.session : undefined;
  });

  /** Whether the account form is shown. */
  protected readonly passwordShown = computed(() => this.answer()?.account === true);

  /** Whether the server says no account exists. */
  protected readonly accountMissing = computed(() => this.answer()?.account === false);

  /** Whether the account cannot be read (`503`). */
  protected readonly unreadable = computed(() => this.state().kind === "unreadable");

  /** Whether the server already admits this caller: the screen is left at once. */
  protected readonly admitted = computed(() => this.answer()?.admitted === true);

  /** Translation key of the account sign-in error, when there is one. */
  protected readonly signInError = signal<string | null>(null);

  /** Translation key of the token sign-in error, when there is one. */
  protected readonly tokenError = signal<string | null>(null);

  /** Whether the token modal is open. */
  protected readonly tokenOpen = signal(false);

  /** The two forms served by the core plugin. */
  protected readonly signInModel = new AccountSignInForm();
  protected readonly tokenModel = signal(new AccountTokenForm());
  protected readonly handlers = { ...ACCOUNT_SIGN_IN_HANDLERS, token: (): void => this.openToken() };
  protected readonly tokenHandlers = ACCOUNT_TOKEN_HANDLERS;

  constructor() {
    void this.auth.ensure();
    effect(() => {
      const state = this.state();
      if (state.kind !== "answer" || state.session.admitted !== true) return;
      void this.router.navigateByUrl(signInDestination(this.router.url), { replaceUrl: true });
    });
    // The dialog focuses its autofocus mark when it opens, before the renderer has drawn the
    // token field; move the focus to the field once it is on the page.
    effect((onCleanup) => {
      if (!this.tokenOpen()) return;
      const focusField = (): boolean => {
        const field = this.host.nativeElement.querySelector<HTMLElement>(
          '[data-testid="login-token-form"] input:not([disabled])'
        );
        if (!field) return false;
        field.focus();
        return document.activeElement === field;
      };
      if (focusField()) return;
      const observer = new MutationObserver(() => {
        if (!this.tokenOpen()) {
          observer.disconnect();
          return;
        }
        if (focusField()) observer.disconnect();
      });
      observer.observe(this.host.nativeElement, { childList: true, subtree: true });
      onCleanup(() => observer.disconnect());
    });
  }

  /**
   * @description Opens the token modal with a fresh form and no old error
   * @return {void}
   */
  protected openToken(): void {
    this.tokenError.set(null);
    this.tokenModel.set(new AccountTokenForm());
    this.tokenOpen.set(true);
  }

  /**
   * @description Clears the token error when the modal closes
   * @return {void}
   */
  protected onTokenClosed(): void {
    this.tokenError.set(null);
  }

  /**
   * @description Shows the account sign-in error sent by the core handler
   * @param {unknown} event - renderer event.
   * @return {void}
   */
  protected onSignInEvent(event: unknown): void {
    const payload = event as { name?: unknown; data?: { kind?: unknown } } | undefined;
    if (payload?.name !== ACCOUNT_SIGN_IN_ERROR_EVENT) return;
    const kind = typeof payload.data?.kind === "string" ? payload.data.kind : "failed";
    this.signInError.set(SIGN_IN_ERROR_KEYS[kind] ?? SIGN_IN_ERROR_KEYS["failed"]);
  }

  /**
   * @description Shows the token error sent by the core handler inside the modal
   * @param {unknown} event - renderer event.
   * @return {void}
   */
  protected onTokenEvent(event: unknown): void {
    const payload = event as { name?: unknown; data?: { kind?: unknown } } | undefined;
    if (payload?.name !== ACCOUNT_TOKEN_ERROR_EVENT) return;
    const kind = typeof payload.data?.kind === "string" ? (payload.data.kind as SignInErrorKind) : "token";
    this.tokenError.set(SIGN_IN_ERROR_KEYS[kind] ?? SIGN_IN_ERROR_KEYS["token"]);
  }
}
