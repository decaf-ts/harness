/**
 * @module app/guards/sign-in.guard.spec
 * @description C22 and C23: where the guard leads, what a `401` does, and the 5 s and `503` rules.
 */
import "@angular/compiler";
import { Component, EnvironmentInjector } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { HttpClient, HttpErrorResponse, provideHttpClient, withInterceptors } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";
import {
  provideRouter,
  Router,
  type Routes,
  type UrlTree,
} from "@angular/router";
import { I18nParser, NgxRenderingEngine, toAngularRoutes } from "@decaf-ts/for-angular";
import { HarnessUiApi } from "@decaf-ts/harness-core/ui/common";
import {
  AUTH_SESSION_TIMEOUT_MS,
  DcfHarnessAuthService,
  HARNESS_AUTH_APP,
  SignInHandler,
  type HarnessAuthApp,
  type HarnessAuthSessionView,
} from "@decaf-ts/harness-core/ui/shell";
import { provideTranslateParser, provideTranslateService, TranslateService } from "@ngx-translate/core";
import { NEVER, of, throwError, type Observable } from "rxjs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AppRoutes } from "../AppRoutes";
import { DcfHarnessLoginPageComponent } from "../pages/login/login.page";
import { harnessAuthInterceptor } from "../services/harness-auth.interceptor";
import { safeReturnTo, signInDestination } from "../services/sign-in-destination";
import { signInGuard, signInGuardedRoutes } from "./sign-in.guard";

@Component({ standalone: true, selector: "test-sign-in-blank", template: "" })
class BlankComponent {}

function afterEachCleanup(): void {
  document.body.replaceChildren();
  vi.restoreAllMocks();
  vi.useRealTimers();
}

const ADMITTED_TRUE: HarnessAuthSessionView = {
  admitted: true,
  account: true,
  session: true,
  token: false,
  username: "owner",
};
const ADMITTED_FALSE: HarnessAuthSessionView = {
  admitted: false,
  account: true,
  session: false,
  token: false,
};

function stubRoutes(routes: Routes): Routes {
  return routes.map((route) => ({
    ...route,
    ...(route.loadComponent ? { loadComponent: () => Promise.resolve(BlankComponent) } : {}),
    ...(route.resolve ? { resolve: {} } : {}),
    ...(route.children ? { children: stubRoutes(route.children) } : {}),
  }));
}

interface AuthSetup {
  session?: HarnessAuthSessionView | (() => Observable<HarnessAuthSessionView>);
  sequential?: Observable<HarnessAuthSessionView>[];
  login?: () => Observable<unknown>;
  routes?: Routes;
  translate?: boolean;
}

function configure(setup: AuthSetup = {}) {
  const api = {
    authSession: vi.fn(() => {
      if (setup.sequential?.length) return setup.sequential.shift()!;
      if (typeof setup.session === "function") return setup.session();
      return of(setup.session ?? ADMITTED_TRUE);
    }),
    login: vi.fn(setup.login ?? (() => of({ username: "owner" }))),
    logout: vi.fn(() => of({ signedOut: true })),
    createAccount: vi.fn(() => of({ username: "owner" })),
    changePassword: vi.fn(() => of({ username: "owner" })),
  };
  const app: HarnessAuthApp = {
    destination: vi.fn(() => "/home"),
    token: { read: vi.fn(() => undefined), save: vi.fn(), clear: vi.fn() },
    assign: vi.fn(),
  };
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: [
      provideRouter(setup.routes ?? []),
      provideHttpClient(withInterceptors([harnessAuthInterceptor])),
      provideHttpClientTesting(),
      ...(setup.translate
        ? [provideTranslateService({ parser: provideTranslateParser(I18nParser) })]
        : []),
      { provide: HarnessUiApi, useValue: api },
      { provide: HARNESS_AUTH_APP, useValue: app },
    ],
  });
  if (setup.translate) {
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation("en", {
      login: {
        title: "Sign in",
        subtitle: "Use the account of this computer or an access token.",
        unreadable: "The account cannot be read on this computer. Try again after fixing the account record.",
      },
      common: { show_password: "Show password", hide_password: "Hide password" },
      component: { dialog: { close: "Close", expand: "Expand", collapse: "Collapse", resize: "Resize" } },
    });
    translate.use("en");
    NgxRenderingEngine.environment = TestBed.inject(EnvironmentInjector);
  }
  return { api, app };
}

function flatten(routes: Routes): Array<{ path?: string; canActivate?: unknown[]; loadComponent?: unknown; redirectTo?: unknown }> {
  return routes.flatMap((route) => [
    route as { path?: string; canActivate?: unknown[]; loadComponent?: unknown; redirectTo?: unknown },
    ...(route.children ? flatten(route.children) : []),
  ]);
}

afterEach(afterEachCleanup);

describe("sign-in guard [C22]", () => {
  it("[C22] every route of AppRoutes but login has the guard, even after provideDecafRoutes expands them again", () => {
    const guarded = toAngularRoutes(
      signInGuardedRoutes(toAngularRoutes(AppRoutes)) as never
    ) as Routes;
    const all = flatten(guarded);
    const login = all.find((route) => route.path === "login");
    expect(login).toBeTruthy();
    expect(login!.canActivate ?? []).not.toContain(signInGuard);
    expect(typeof login!.loadComponent).toBe("function");
    const others = all.filter((route) => route !== login && route.redirectTo === undefined);
    expect(others.length).toBeGreaterThan(1);
    for (const route of others) {
      expect(route.canActivate ?? [], `path ${route.path}`).toContain(signInGuard);
    }
  });

  it("[C22] a guarded route with admitted:false shows /login?returnTo=... and after login loads that address", async () => {
    const routes = stubRoutes(signInGuardedRoutes(toAngularRoutes(AppRoutes)) as Routes);
    const { app } = configure({ sequential: [of(ADMITTED_FALSE), of(ADMITTED_TRUE)], routes });
    const router = TestBed.inject(Router);
    const env = TestBed.inject(EnvironmentInjector);
    const auth = TestBed.inject(DcfHarnessAuthService);
    app.destination = vi.fn(() => signInDestination(router.url));
    // A full page load asks the server again: the new session cookie admits the page.
    app.assign = vi.fn((url: string) => {
      void auth.refresh().then(() => router.navigateByUrl(url));
    });

    await router.navigateByUrl("/projects");
    const tree = router.parseUrl(router.url);
    expect(tree.root.children["primary"]?.segments.map((segment) => segment.path)).toEqual([
      "login",
    ]);
    expect(tree.queryParams["returnTo"]).toBe("/projects");

    await new SignInHandler().handle(
      {},
      { username: "owner", password: "secret" },
      { injector: env }
    );
    expect(app.assign).toHaveBeenCalledWith("/projects");
    await vi.waitFor(() => expect(router.url).toBe("/projects"));
  });

  it.each(["//x", "https://x", "\\\\x"])("[C22] %s loads Home", (value) => {
    expect(safeReturnTo(value)).toBe("/home");
    expect(signInDestination(`/login?returnTo=${encodeURIComponent(value)}`)).toBe("/home");
  });

  it("[C22] a safe returnTo path is kept", () => {
    expect(signInDestination("/login?returnTo=%2Fprojects%2Fabc%3Ftab%3D1")).toBe(
      "/projects/abc?tab=1"
    );
  });

  it("[C22] returnTo with an ASCII control character before a second slash falls back to Home", () => {
    for (const value of ["/\t/host", "/\n/host", "/\r/host", "/\u0000/host", "/\u007f/host"]) {
      expect(safeReturnTo(value), JSON.stringify(value)).toBe("/home");
      expect(
        signInDestination(`http://harness.local/login?returnTo=${encodeURIComponent(value)}`),
        JSON.stringify(value)
      ).toBe("/home");
    }
    const dest = signInDestination(
      `http://harness.local/login?returnTo=${encodeURIComponent("/\t/host")}`
    );
    expect(new URL(dest, "http://127.0.0.1:3080/login").origin).toBe("http://127.0.0.1:3080");
  });
});

describe("sign-in guard [C23]", () => {
  it("[C23] no answer within 5 s lets the page through", async () => {
    vi.useFakeTimers();
    configure({ session: () => NEVER });
    const pending = TestBed.runInInjectionContext(() =>
      signInGuard({} as never, { url: "/projects" } as never)
    );
    await vi.advanceTimersByTimeAsync(AUTH_SESSION_TIMEOUT_MS);
    await expect(pending).resolves.toBe(true);
  });

  it("[C23] 503 sends to login with reason unreadable and the login screen says the account cannot be read", async () => {
    configure({
      session: () => throwError(() => new HttpErrorResponse({ status: 503 })),
      translate: true,
    });
    const router = TestBed.inject(Router);
    const result = await TestBed.runInInjectionContext(() =>
      signInGuard({} as never, { url: "/projects" } as never)
    );
    expect(result).not.toBe(true);
    const tree = router.serializeUrl(result as UrlTree);
    expect(tree).toContain("/login");
    expect(router.parseUrl(tree).queryParams["reason"]).toBe("unreadable");

    const fixture = TestBed.createComponent(DcfHarnessLoginPageComponent);
    document.body.appendChild(fixture.nativeElement);
    fixture.detectChanges();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(
        fixture.nativeElement.querySelector('[data-testid="login-unreadable"]')?.textContent
      ).toContain("The account cannot be read on this computer.");
    });
    fixture.destroy();
  });

  it("[C23] a 401 followed by admitted:false goes to the login screen with returnTo", async () => {
    const { api } = configure({
      sequential: [of(ADMITTED_TRUE), of(ADMITTED_FALSE)],
      routes: [
        { path: "projects", component: BlankComponent },
        { path: "login", component: BlankComponent },
      ],
    });
    const router = TestBed.inject(Router);
    await router.navigateByUrl("/projects");
    await TestBed.inject(DcfHarnessAuthService).ensure();
    const http = TestBed.inject(HttpTestingController);
    TestBed.inject(HttpClient).get("/sessions").subscribe({ error: () => undefined });
    http.expectOne("/sessions").flush("refused", { status: 401, statusText: "Unauthorized" });
    await vi.waitFor(() => {
      const tree = router.parseUrl(router.url);
      expect(tree.root.children["primary"]?.segments.map((segment) => segment.path)).toEqual([
        "login",
      ]);
      expect(tree.queryParams["returnTo"]).toBe("/projects");
    });
    expect(api.authSession).toHaveBeenCalledTimes(2);
  });

  it("[C23] a 401 followed by admitted:true stays where it is", async () => {
    const { api } = configure({
      sequential: [of(ADMITTED_TRUE), of(ADMITTED_TRUE)],
      routes: [
        { path: "projects", component: BlankComponent },
        { path: "login", component: BlankComponent },
      ],
    });
    const router = TestBed.inject(Router);
    await router.navigateByUrl("/projects");
    await TestBed.inject(DcfHarnessAuthService).ensure();
    const http = TestBed.inject(HttpTestingController);
    TestBed.inject(HttpClient).get("/sessions").subscribe({ error: () => undefined });
    http.expectOne("/sessions").flush("refused", { status: 401, statusText: "Unauthorized" });
    await vi.waitFor(() => expect(api.authSession).toHaveBeenCalledTimes(2));
    expect(router.url).toBe("/projects");
  });

  it("[C23] opening /login directly while the server admits with no account leaves for Home", async () => {
    const noAccount: HarnessAuthSessionView = {
      admitted: true,
      account: false,
      session: false,
      token: false,
    };
    configure({
      session: noAccount,
      translate: true,
      routes: signInGuardedRoutes([
        { path: "home", component: BlankComponent },
        { path: "login", component: BlankComponent },
      ]) as Routes,
    });
    const router = TestBed.inject(Router);
    await router.navigateByUrl("/login");
    const fixture = TestBed.createComponent(DcfHarnessLoginPageComponent);
    document.body.appendChild(fixture.nativeElement);
    fixture.detectChanges();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(router.url).toBe("/home");
    });
    expect(
      (fixture.nativeElement as HTMLElement).querySelector('[data-testid="login-account-missing"]')
    ).toBeNull();
    fixture.destroy();
  });

  it("[C23] with no account and admitted:true the login screen is never shown and the answer is asked once", async () => {
    const noAccount: HarnessAuthSessionView = {
      admitted: true,
      account: false,
      session: false,
      token: false,
    };
    const { api } = configure({
      session: noAccount,
      routes: signInGuardedRoutes([
        { path: "home", component: BlankComponent },
        { path: "projects", component: BlankComponent },
        { path: "login", component: BlankComponent },
      ]),
    });
    const router = TestBed.inject(Router);
    await router.navigateByUrl("/home");
    expect(router.url).toBe("/home");
    await router.navigateByUrl("/projects");
    expect(router.url).toBe("/projects");
    expect(api.authSession).toHaveBeenCalledTimes(1);
  });
});
