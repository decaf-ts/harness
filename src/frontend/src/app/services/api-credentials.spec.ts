/**
 * @module app/services/api-credentials.spec
 * @description C25: API base on the page loopback name, credentials on cross-origin requests, the
 * saved token being deleted after account sign-in, creation and sign-out, and the footer button.
 */
import "@angular/compiler";
import { HttpRequest, HttpResponse } from "@angular/common/http";
import { EnvironmentInjector } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { provideRouter } from "@angular/router";
import { NgxMenuService } from "@decaf-ts/for-angular";
import { HarnessUiApi } from "@decaf-ts/harness-core/ui/common";
import {
  DcfHarnessAuthService,
  HARNESS_AUTH_APP,
  SignInHandler,
  createAccount,
  signOutAccount,
  type HarnessAuthApp,
  type HarnessAuthSessionView,
} from "@decaf-ts/harness-core/ui/shell";
import { provideTranslateService } from "@ngx-translate/core";
import { of } from "rxjs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ShellMenuFooterComponent } from "../components/menu-footer/shell-menu-footer.component";
import { installHarnessFetchCredentials } from "./api-credentials";
import { harnessApiBaseInterceptor } from "./harness-api-base.interceptor";
import { resolveHarnessApiBase, resolveHarnessApiToken, setHarnessApiToken } from "./harness-api.client";

const scope = globalThis as unknown as Record<string, unknown>;
const originalBase = scope["HARNESS_API_BASE_URL"];

afterEach(() => {
  setHarnessApiToken(undefined);
  if (originalBase === undefined) delete scope["HARNESS_API_BASE_URL"];
  else scope["HARNESS_API_BASE_URL"] = originalBase;
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

function forwarded(url: string): HttpRequest<unknown> {
  const request = new HttpRequest<unknown>("GET", url);
  let seen: HttpRequest<unknown> | undefined;
  const next = (value: HttpRequest<unknown>) => {
    seen = value;
    return of(new HttpResponse({ status: 200 }));
  };
  harnessApiBaseInterceptor(request, next);
  return seen!;
}

describe("API credentials [C25]", () => {
  it("[C25] with page localhost and API 127.0.0.1 the API base takes localhost", () => {
    expect(
      resolveHarnessApiBase(
        { HARNESS_API_BASE_URL: "http://127.0.0.1:3080", location: { hostname: "localhost" } },
        undefined
      )
    ).toBe("http://localhost:3080");
    expect(
      resolveHarnessApiBase(
        { HARNESS_API_BASE_URL: "http://localhost:3080", location: { hostname: "127.0.0.1" } },
        undefined
      )
    ).toBe("http://127.0.0.1:3080");
  });

  it("[C25] with another origin HttpClient sends credentials and with the same origin nothing is added", () => {
    const location = (globalThis as unknown as { location: { origin: string; hostname: string } }).location;
    scope["HARNESS_API_BASE_URL"] = "http://127.0.0.1:3080";
    const crossBase = resolveHarnessApiBase();
    const cross = forwarded(`${crossBase}/sessions`);
    expect(new URL(cross.url).origin).not.toBe(location.origin);
    expect(cross.withCredentials).toBe(true);

    scope["HARNESS_API_BASE_URL"] = location.origin;
    const same = forwarded(`${location.origin}/sessions`);
    expect(same.url).toBe(`${location.origin}/sessions`);
    expect(same.withCredentials).toBe(false);
  });

  it("[C25] with another origin fetch sends credentials and with the same origin nothing is added", async () => {
    const calls: Array<{ input: unknown; init?: RequestInit }> = [];
    const original = ((input: unknown, init?: RequestInit) => {
      calls.push({ input, init });
      return Promise.resolve({} as Response);
    }) as unknown as typeof fetch;
    const page = { origin: "http://localhost:4200", href: "http://localhost:4200/login" };
    const other = {
      fetch: original,
      location: page,
      HARNESS_API_BASE_URL: "http://127.0.0.1:3080",
    };
    const remove = installHarnessFetchCredentials(other);
    expect(other.fetch).not.toBe(original);
    await other.fetch("http://127.0.0.1:3080/sessions", { method: "GET" });
    expect(calls.at(-1)?.init?.credentials).toBe("include");
    await other.fetch("http://localhost:4200/local", {});
    expect(calls.at(-1)?.init?.credentials).toBeUndefined();
    await other.fetch("http://127.0.0.1:3080/sessions", { credentials: "omit" });
    expect(calls.at(-1)?.init?.credentials).toBe("omit");
    remove();
    expect(other.fetch).toBe(original);

    const same = {
      fetch: original,
      location: page,
      HARNESS_API_BASE_URL: "http://localhost:4200",
    };
    installHarnessFetchCredentials(same);
    expect(same.fetch).toBe(original);
  });

  it("[C25] the saved token is deleted after login by password, account creation and sign-out", async () => {
    const api = {
      authSession: vi.fn(() => of({ admitted: true, account: true, session: true, token: false })),
      login: vi.fn(() => of({ username: "owner" })),
      logout: vi.fn(() => of({ signedOut: true })),
      createAccount: vi.fn(() => of({ username: "owner" })),
      changePassword: vi.fn(() => of({ username: "owner" })),
    };
    const app: HarnessAuthApp = {
      destination: vi.fn(() => "/home"),
      token: {
        read: () => resolveHarnessApiToken(),
        save: (token) => setHarnessApiToken(token),
        clear: () => setHarnessApiToken(undefined),
      },
      assign: vi.fn(),
    };
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: HarnessUiApi, useValue: api },
        { provide: HARNESS_AUTH_APP, useValue: app },
      ],
    });
    const injector = TestBed.inject(EnvironmentInjector);

    setHarnessApiToken("saved-token-login");
    expect(resolveHarnessApiToken()).toBe("saved-token-login");
    await new SignInHandler().handle(
      {},
      { username: "owner", password: "secret" },
      { injector }
    );
    expect(api.login).toHaveBeenCalledWith("owner", "secret");
    expect(resolveHarnessApiToken()).toBeUndefined();
    expect(app.assign).toHaveBeenCalledWith("/home");

    setHarnessApiToken("saved-token-create");
    expect(resolveHarnessApiToken()).toBe("saved-token-create");
    await createAccount(injector, "owner", "secret");
    expect(api.createAccount).toHaveBeenCalledWith("owner", "secret");
    expect(resolveHarnessApiToken()).toBeUndefined();

    setHarnessApiToken("saved-token-logout");
    expect(resolveHarnessApiToken()).toBe("saved-token-logout");
    await signOutAccount(injector);
    expect(api.logout).toHaveBeenCalledTimes(1);
    expect(resolveHarnessApiToken()).toBeUndefined();
    expect(app.assign).toHaveBeenCalledWith("/login");
  });

  it("[C25] the footer button is absent with neither session nor saved token", async () => {
    const session: HarnessAuthSessionView = {
      admitted: true,
      account: true,
      session: false,
      token: false,
    };
    const api = {
      authSession: vi.fn(() => of(session)),
      login: vi.fn(),
      logout: vi.fn(),
      createAccount: vi.fn(),
      changePassword: vi.fn(),
    };
    let token: string | undefined;
    const app: HarnessAuthApp = {
      destination: () => "/home",
      token: { read: () => token, save: vi.fn(), clear: vi.fn() },
      assign: vi.fn(),
    };
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [ShellMenuFooterComponent],
      providers: [
        provideRouter([]),
        provideTranslateService(),
        { provide: HarnessUiApi, useValue: api },
        { provide: HARNESS_AUTH_APP, useValue: app },
      ],
    });
    TestBed.inject(NgxMenuService).collapsed.set(false);
    const fixture = TestBed.createComponent(ShellMenuFooterComponent);
    document.body.appendChild(fixture.nativeElement);
    fixture.detectChanges();
    await TestBed.inject(DcfHarnessAuthService).ensure();
    fixture.detectChanges();
    expect(
      fixture.nativeElement.querySelector('[data-testid="shell-menu-footer-logout"]')
    ).toBeNull();

    token = "saved-token-footer";
    await TestBed.inject(DcfHarnessAuthService).ensure();
    TestBed.inject(DcfHarnessAuthService).notifyTokenChanged();
    fixture.detectChanges();
    expect(
      fixture.nativeElement.querySelector('[data-testid="shell-menu-footer-logout"]')
    ).not.toBeNull();
    fixture.destroy();
  });

  it("[C25] the footer button is drawn when there is a session", async () => {
    const session: HarnessAuthSessionView = {
      admitted: true,
      account: true,
      session: true,
      token: false,
    };
    const api = {
      authSession: vi.fn(() => of(session)),
      login: vi.fn(),
      logout: vi.fn(),
      createAccount: vi.fn(),
      changePassword: vi.fn(),
    };
    const app: HarnessAuthApp = {
      destination: () => "/home",
      token: { read: () => undefined, save: vi.fn(), clear: vi.fn() },
      assign: vi.fn(),
    };
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [ShellMenuFooterComponent],
      providers: [
        provideRouter([]),
        provideTranslateService(),
        { provide: HarnessUiApi, useValue: api },
        { provide: HARNESS_AUTH_APP, useValue: app },
      ],
    });
    TestBed.inject(NgxMenuService).collapsed.set(false);
    await TestBed.inject(DcfHarnessAuthService).ensure();
    const fixture = TestBed.createComponent(ShellMenuFooterComponent);
    document.body.appendChild(fixture.nativeElement);
    fixture.detectChanges();
    expect(
      fixture.nativeElement.querySelector('[data-testid="shell-menu-footer-logout"]')
    ).not.toBeNull();
    fixture.destroy();
  });
});
