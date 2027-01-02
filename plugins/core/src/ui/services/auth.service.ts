/**
 * @module harness-core/ui/services/auth
 * @description The one holder of the sign-in answer of `GET /auth/session`.
 * @summary It asks once, keeps the answer, and asks again on a `401` or a dropped connection. It
 * wraps no other call: signing in, signing out, creating the account and changing the password
 * are methods of {@link HarnessUiApi}, called by the handlers of the core plugin.
 */
import { HttpErrorResponse } from "@angular/common/http";
import { Injectable, InjectionToken, Injector, computed, inject, signal } from "@angular/core";
import { Router } from "@angular/router";
import { firstValueFrom } from "rxjs";
import { HarnessUiApi, type HarnessAuthSessionView } from "../api/harness-api.service";

/** Time the page waits for `GET /auth/session` before letting the route through. */
export const AUTH_SESSION_TIMEOUT_MS = 5_000;

/** How the application keeps the bearer token a person typed at the login screen. */
export interface HarnessAuthTokenStore {
  /** The saved token, when there is one. */
  read(): string | undefined;
  /** Saves a token that was checked with the server. */
  save(token: string): void;
  /** Deletes the saved token. */
  clear(): void;
}

/** What the application gives the core plugin about the sign-in: the rest is the plugin's. */
export interface HarnessAuthApp {
  /** Address to open after signing in: the address the person asked for, else Home. */
  destination(): string;
  /** How the application keeps the bearer token of the login screen, if it keeps one. */
  readonly token: HarnessAuthTokenStore;
  /** Full page load to an address of the application, so every store and read starts again. */
  assign(url: string): void;
}

/** What the application gives the core plugin for the sign-in. */
export const HARNESS_AUTH_APP = new InjectionToken<HarnessAuthApp>("HARNESS_AUTH_APP");

/** What the page knows of the sign-in state. */
export type HarnessAuthState =
  | { readonly kind: "unknown" }
  | { readonly kind: "unreadable" }
  | { readonly kind: "answer"; readonly session: HarnessAuthSessionView };

/**
 * @description Root service that holds the answer of `GET /auth/session`
 * @summary One ask per page load until a `401` or a dropped connection asks again. No answer in
 * {@link AUTH_SESSION_TIMEOUT_MS} or a network failure stays `unknown` and never sends the person
 * to the login screen; `503` is `unreadable` and does, with that text. The saved token presence is
 * part of the same state for the menu footer.
 * @class DcfHarnessAuthService
 */
@Injectable({ providedIn: "root" })
export class DcfHarnessAuthService {
  private readonly api = inject(HarnessUiApi);
  private readonly injector = inject(Injector);
  private readonly app = inject(HARNESS_AUTH_APP, { optional: true });
  private readonly stateSignal = signal<HarnessAuthState>({ kind: "unknown" });
  private readonly tokenVersion = signal(0);
  private cached?: Promise<HarnessAuthState>;
  private pending?: Promise<HarnessAuthState>;

  /** The latest answer, or `unknown`/`unreadable`. */
  readonly state = this.stateSignal.asReadonly();

  /** The server answer while there is one. */
  readonly session = computed(() => {
    const state = this.stateSignal();
    return state.kind === "answer" ? state.session : undefined;
  });

  /** Whether the application holds a saved bearer token. */
  readonly tokenPresent = computed(() => {
    this.tokenVersion();
    return Boolean(this.app?.token.read());
  });

  /** Whether the menu footer draws the sign-out button: a session cookie or a saved token. */
  readonly signedIn = computed(() => this.tokenPresent() || this.session()?.session === true);

  /**
   * @description The answer of the page, asked once and kept
   * @return {Promise<HarnessAuthState>} the state.
   * @method
   */
  ensure(): Promise<HarnessAuthState> {
    return this.cached ?? this.refresh();
  }

  /**
   * @description Asks `GET /auth/session` again and keeps the answer
   * @return {Promise<HarnessAuthState>} the new state; a call in flight is shared.
   * @method
   */
  refresh(): Promise<HarnessAuthState> {
    if (this.pending) return this.pending;
    this.pending = this.ask()
      .then((state) => {
        this.stateSignal.set(state);
        return state;
      })
      .finally(() => {
        this.pending = undefined;
      });
    this.cached = this.pending;
    return this.pending;
  }

  /**
   * @description Asks again after a `401` or a dropped connection and leaves the page when the server refuses
   * @summary An answer that is not admitted, or an unreadable account, goes to the login screen; an
   * admitted page (a `401` for a PIN or an approval) stays where it is, and so does an answer
   * that never came. While the first navigation is still being guarded, that guard owns the
   * redirect and keeps the address asked for as `returnTo`.
   * @return {Promise<HarnessAuthState>} the new state.
   * @method
   */
  recheck(): Promise<HarnessAuthState> {
    return this.refresh().then((state) => {
      this.redirectIfRefused(state);
      return state;
    });
  }

  /** Tells the service that the application token store changed. */
  notifyTokenChanged(): void {
    this.tokenVersion.update((version) => version + 1);
  }

  private async ask(): Promise<HarnessAuthState> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const answer = firstValueFrom(this.api.authSession()).then(
      (session): HarnessAuthState => ({ kind: "answer", session }),
      (error: unknown): HarnessAuthState =>
        error instanceof HttpErrorResponse && error.status === 503
          ? { kind: "unreadable" }
          : { kind: "unknown" }
    );
    const timeout = new Promise<HarnessAuthState>((resolve) => {
      timer = setTimeout(() => resolve({ kind: "unknown" }), AUTH_SESSION_TIMEOUT_MS);
    });
    try {
      return await Promise.race([answer, timeout]);
    } finally {
      if (timer !== undefined) clearTimeout(timer);
    }
  }

  private redirectIfRefused(state: HarnessAuthState): void {
    // Resolved on demand: an injector that never routes (a test or a page
    // without the router) must be able to build the service.
    const router = this.injector.get(Router, null, { optional: true });
    if (!router) return;
    // During the first navigation the guard is still resolving the address asked
    // for; redirecting from `router.url` ("/") would replace it and lose `returnTo`.
    if (!router.navigated) return;
    const url = router.url || "/";
    if (url.startsWith("/login")) return;
    if (state.kind === "unreadable") {
      void router.navigateByUrl(router.createUrlTree(["/login"], { queryParams: { reason: "unreadable" } }), {
        replaceUrl: true,
      });
      return;
    }
    if (state.kind === "answer" && !state.session.admitted) {
      void router.navigateByUrl(router.createUrlTree(["/login"], { queryParams: { returnTo: url } }), {
        replaceUrl: true,
      });
    }
  }
}

/**
 * @description Asks the session again, for the updates connection, without instantiating the service before a drop
 * @return {function(): void} callback that runs {@link DcfHarnessAuthService.recheck}.
 * @const HARNESS_AUTH_RECHECK
 */
export const HARNESS_AUTH_RECHECK = new InjectionToken<() => void>("HARNESS_AUTH_RECHECK", {
  providedIn: "root",
  factory: () => {
    const injector = inject(Injector);
    return () => {
      void injector.get(DcfHarnessAuthService).recheck();
    };
  },
});
