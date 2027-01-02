/**
 * @module harness-core/ui/handlers/account.handler
 * @description Handlers of the account forms and the sign-out and account-creation actions.
 * @summary The two forms own their calls to {@link HarnessUiApi}: signing in with the account,
 * signing in with a server token (checked before it is kept), creating the account and signing
 * out. Each clears the saved bearer token where the sign-in of the account replaces it.
 */
import { HttpErrorResponse } from "@angular/common/http";
import type { Injector } from "@angular/core";
import { NgxEventHandler } from "@decaf-ts/for-angular";
import { ComponentEventNames } from "@decaf-ts/ui-decorators";
import { firstValueFrom } from "rxjs";
import { HarnessUiApi } from "../api/harness-api.service";
import { DcfHarnessAuthService, HARNESS_AUTH_APP, type HarnessAuthApp } from "../services/auth.service";

/** Event a failed account sign-in sends to the screen. */
export const ACCOUNT_SIGN_IN_ERROR_EVENT = "account.signInError";
/** Event a failed token sign-in sends to the modal. */
export const ACCOUNT_TOKEN_ERROR_EVENT = "account.tokenError";

/** Why a sign-in failed, as the login screen tells it. */
export type SignInErrorKind = "wrong" | "limited" | "unreadable" | "token" | "failed";

interface HandlerHost {
  readonly injector?: Injector;
  readonly listenEvent?: { emit(event: unknown): void };
}

function hostOf(handler: unknown, instance: unknown): HandlerHost | undefined {
  for (const candidate of [instance, handler]) {
    if (candidate && typeof candidate === "object" && "injector" in candidate) {
      const host = candidate as HandlerHost;
      if (host.injector) return host;
    }
  }
  return undefined;
}

function appOf(injector: Injector | undefined): HarnessAuthApp | undefined {
  if (!injector) return undefined;
  return injector.get(HARNESS_AUTH_APP, null as unknown as HarnessAuthApp) ?? undefined;
}

function notifyTokenChanged(injector: Injector): void {
  injector.get(DcfHarnessAuthService, null as unknown as DcfHarnessAuthService)?.notifyTokenChanged();
}

function emit(handler: unknown, instance: unknown, name: string, data: unknown): void {
  for (const candidate of [instance, handler]) {
    const host = candidate as HandlerHost | undefined;
    if (host?.listenEvent && typeof host.listenEvent.emit === "function") {
      host.listenEvent.emit({ name, data });
      return;
    }
  }
}

function errorStatus(error: unknown): number | undefined {
  if (error instanceof HttpErrorResponse) return error.status;
  const status = (error as { status?: unknown } | null)?.status;
  return typeof status === "number" ? status : undefined;
}

function signInErrorKind(error: unknown): SignInErrorKind {
  const status = errorStatus(error);
  if (status === 401) return "wrong";
  if (status === 429) return "limited";
  if (status === 503) return "unreadable";
  return "failed";
}

/**
 * @description Submit handler of {@link AccountSignInForm}
 * @summary Signs in with the user name and password, deletes a saved bearer token, then loads the
 * destination with the full page. A wrong user name or password, a lockout or an unreadable account
 * is told on the screen through {@link ACCOUNT_SIGN_IN_ERROR_EVENT}.
 * @class SignInHandler
 * @extends NgxEventHandler
 */
export class SignInHandler extends NgxEventHandler {
  override async handle(_event: unknown, data?: unknown, instance?: unknown): Promise<void> {
    const values = (data ?? {}) as { username?: unknown; password?: unknown };
    const username = typeof values.username === "string" ? values.username.trim() : "";
    const password = typeof values.password === "string" ? values.password : "";
    const host = hostOf(this, instance);
    const api = host?.injector?.get(HarnessUiApi);
    if (!host?.injector || !api) return;
    const app = appOf(host.injector);
    try {
      await firstValueFrom(api.login(username, password));
      app?.token.clear();
      notifyTokenChanged(host.injector);
      if (app) app.assign(app.destination());
    } catch (error: unknown) {
      emit(this, instance, ACCOUNT_SIGN_IN_ERROR_EVENT, { kind: signInErrorKind(error) });
    }
  }
}

/**
 * @description Submit handler of {@link AccountTokenForm}
 * @summary Checks the token with `POST /auth/token-login`: an account token opens a session
 * (the cookie signs the browser in) and a server token is kept in the store and loads the
 * destination; a wrong one is told in the modal and is not kept.
 * @class SignInTokenHandler
 * @extends NgxEventHandler
 */
export class SignInTokenHandler extends NgxEventHandler {
  override async handle(_event: unknown, data?: unknown, instance?: unknown): Promise<void> {
    const values = (data ?? {}) as { token?: unknown };
    const token = typeof values.token === "string" ? values.token.trim() : "";
    const host = hostOf(this, instance);
    const api = host?.injector?.get(HarnessUiApi);
    if (!host?.injector || !api) return;
    const app = appOf(host.injector);
    if (!token) {
      emit(this, instance, ACCOUNT_TOKEN_ERROR_EVENT, { kind: "token" });
      return;
    }
    try {
      const result = await firstValueFrom(api.tokenLogin(token));
      if (result?.kind === "server") {
        app?.token.save(token);
      } else if (result?.kind === "account") {
        app?.token.clear();
      } else {
        emit(this, instance, ACCOUNT_TOKEN_ERROR_EVENT, { kind: "token" });
        return;
      }
      notifyTokenChanged(host.injector);
      if (app) app.assign(app.destination());
    } catch (error: unknown) {
      const status = errorStatus(error);
      emit(this, instance, ACCOUNT_TOKEN_ERROR_EVENT, {
        kind: status === 503 ? "unreadable" : status === 429 ? "limited" : "token",
      });
    }
  }
}

/** Handlers of the user name and password form, as the renderer takes them. */
export const ACCOUNT_SIGN_IN_HANDLERS = {
  [ComponentEventNames.Submit]: (event: unknown, data?: unknown, instance?: unknown): Promise<void> =>
    new SignInHandler().handle(event, data, instance),
};
/** Handlers of the token form, as the renderer takes them. */
export const ACCOUNT_TOKEN_HANDLERS = {
  [ComponentEventNames.Submit]: (event: unknown, data?: unknown, instance?: unknown): Promise<void> =>
    new SignInTokenHandler().handle(event, data, instance),
};

/**
 * @description Signs out: ends the session, deletes the saved token and loads the login screen
 * @param {Injector} injector - injector holding the API and what the application gave the plugin.
 * @return {Promise<void>} resolves after the page load was asked for.
 * @function signOutAccount
 */
export async function signOutAccount(injector: Injector): Promise<void> {
  const api = injector.get(HarnessUiApi);
  const app = appOf(injector);
  try {
    await firstValueFrom(api.logout());
  } catch {
    // The local sign-out still clears the token and shows the login screen.
  }
  app?.token.clear();
  notifyTokenChanged(injector);
  app?.assign("/login");
}

/**
 * @description Creates the account once and deletes the saved bearer token of a previous token sign-in
 * @param {Injector} injector - injector holding the API and what the application gave the plugin.
 * @param {string} username - user name of the new account.
 * @param {string} password - password of the new account.
 * @return {Promise<string | undefined>} the one-time account token answered by the server.
 * @function createAccount
 */
export async function createAccount(
  injector: Injector,
  username: string,
  password: string
): Promise<string | undefined> {
  const api = injector.get(HarnessUiApi);
  const app = appOf(injector);
  const created = await firstValueFrom(api.createAccount(username, password));
  app?.token.clear();
  notifyTokenChanged(injector);
  return created?.token;
}

/**
 * @description Generates a new account token; the previous one is refused
 * @param {Injector} injector - injector holding the API.
 * @return {Promise<string>} the new account token, shown once.
 * @function generateAccountToken
 */
export async function generateAccountToken(injector: Injector): Promise<string> {
  const api = injector.get(HarnessUiApi);
  const generated = await firstValueFrom(api.generateAccountToken());
  return generated.token;
}

/**
 * @description Changes the password of the signed-in account
 * @param {Injector} injector - injector holding the API and what the application gave the plugin.
 * @param {string} current - current password of the account.
 * @param {string} password - new password.
 * @return {Promise<void>} resolves after the password changed and its new cookie arrived.
 * @function changeAccountPassword
 */
export async function changeAccountPassword(
  injector: Injector,
  current: string,
  password: string
): Promise<void> {
  const api = injector.get(HarnessUiApi);
  await firstValueFrom(api.changePassword(current, password));
  injector.get(DcfHarnessAuthService, null as unknown as DcfHarnessAuthService)?.notifyTokenChanged();
}
