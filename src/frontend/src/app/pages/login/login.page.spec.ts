/**
 * @module app/pages/login/login.page.spec
 * @description C24: what the login screen shows and what its two forms do.
 */
import "@angular/compiler";
import { HttpErrorResponse } from "@angular/common/http";
import { EnvironmentInjector } from "@angular/core";
import { TestBed, type ComponentFixture } from "@angular/core/testing";
import { provideRouter } from "@angular/router";
import { I18nParser, NgxRenderingEngine } from "@decaf-ts/for-angular";
import {
  AccountSignInForm,
  AccountTokenForm,
  HARNESS_AUTH_APP,
  type HarnessAuthApp,
  type HarnessAuthSessionView,
  type HarnessTokenLoginView,
} from "@decaf-ts/harness-core/ui/shell";
import { HarnessUiApi } from "@decaf-ts/harness-core/ui/common";
import { provideTranslateParser, provideTranslateService, TranslateService } from "@ngx-translate/core";
import { of, throwError } from "rxjs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DcfHarnessLoginPageComponent } from "./login.page";

const EN = {
  login: {
    title: "Sign in",
    subtitle: "Use the account of this computer or an access token.",
    username: "User name",
    password: "Password",
    token: "Access token",
    token_placeholder: "Paste your access token",
    submit: "Sign in",
    tokenButton: "Sign in with a token",
    tokenTitle: "Sign in with a token",
    accountMissing: {
      before: "Create the account on the computer that runs the harness with",
      after: ".",
    },
    unreadable: "The account cannot be read on this computer. Try again after fixing the account record.",
    error: {
      wrong: "The user name or password is wrong.",
      limited: "Too many attempts. Wait a few minutes and try again.",
      unreadable: "The account cannot be read on this computer.",
      failed: "The server did not answer. Try again.",
      token: "The token is not valid.",
    },
  },
  common: { show_password: "Show password", hide_password: "Hide password" },
  component: { dialog: { close: "Close", expand: "Expand", collapse: "Collapse", resize: "Resize" } },
};

interface Setup {
  session: HarnessAuthSessionView;
  tokenLogin?: (token: string) => HarnessTokenLoginView | Error;
  login?: () => unknown;
}

let fixture: ComponentFixture<DcfHarnessLoginPageComponent> | undefined;

afterEach(() => {
  fixture?.destroy();
  fixture = undefined;
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

function find<T extends Element = HTMLElement>(root: ParentNode, selector: string): T | null {
  return root.querySelector<T>(selector);
}

async function until(check: () => void): Promise<void> {
  await vi.waitFor(() => {
    fixture?.detectChanges();
    check();
  }, { timeout: 5000 });
}

async function open(setup: Setup) {
  const session: HarnessAuthSessionView = setup.session;
  const api = {
    authSession: vi.fn((_token?: string) => of(session)),
    tokenLogin: vi.fn((token: string) => {
      const answer = setup.tokenLogin?.(token) ?? { kind: "server" as const };
      return answer instanceof Error ? throwError(() => answer) : of(answer);
    }),
    login: vi.fn(setup.login ?? (() => of({ username: "owner" }))),
    logout: vi.fn(() => of({ signedOut: true })),
    createAccount: vi.fn(() => of({ username: "owner", token: "created-token-9" })),
    generateAccountToken: vi.fn(() => of({ token: "generated-token-9" })),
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
      provideRouter([]),
      provideTranslateService({ parser: provideTranslateParser(I18nParser) }),
      { provide: HarnessUiApi, useValue: api },
      { provide: HARNESS_AUTH_APP, useValue: app },
    ],
  });
  const translate = TestBed.inject(TranslateService);
  translate.setTranslation("en", EN);
  translate.use("en");
  NgxRenderingEngine.environment = TestBed.inject(EnvironmentInjector);
  fixture = TestBed.createComponent(DcfHarnessLoginPageComponent);
  document.body.appendChild(fixture.nativeElement);
  fixture.detectChanges();
  const root = fixture.nativeElement as HTMLElement;
  await until(() => expect(find(root, '[data-testid="login-title"]')).not.toBeNull());
  await until(() => expect((fixture!.componentInstance as unknown as { state: () => { kind: string } }).state().kind).not.toBe("unknown"));
  fixture!.detectChanges();
  return { root, api, app, fixture: fixture! };
}

function type(root: ParentNode, name: string, value: string): void {
  const input = find<HTMLInputElement>(root, `input[name="${name}"]`);
  expect(input, `input ${name}`).not.toBeNull();
  input!.value = value;
  input!.dispatchEvent(new Event("input", { bubbles: true }));
  input!.dispatchEvent(new Event("change", { bubbles: true }));
  fixture!.detectChanges();
}

function submit(root: ParentNode): void {
  const host = find(root, '[data-testid="submit-btn"]');
  expect(host, "submit button").not.toBeNull();
  const button = host!.querySelector<HTMLButtonElement>("button") ?? (host as unknown as HTMLButtonElement);
  button.click();
  fixture!.detectChanges();
}

describe("login screen [C24]", () => {
  it("[C24] tells a wrong user name or password on itself and keeps the user name", async () => {
    const { root, api } = await open({
      session: { admitted: false, account: true, session: false, token: false },
      login: () => throwError(() => new HttpErrorResponse({ status: 401 })),
    });
    const form = () => find(root, '[data-testid="login-sign-in-form"]')!;
    await until(() => expect(find(form(), 'input[name="username"]')).not.toBeNull());
    type(form(), "username", "owner");
    type(form(), "password", "wrong-password");
    submit(form());
    await until(() => expect(api.login).toHaveBeenCalledWith("owner", "wrong-password"));
    await until(() =>
      expect(find(root, '[data-testid="login-error"]')?.textContent?.trim()).toBe(
        "The user name or password is wrong."
      )
    );
    expect(api.login).toHaveBeenCalledWith("owner", "wrong-password");
    expect(find<HTMLInputElement>(form(), 'input[name="username"]')!.value).toBe("owner");
  });

  it("[C24] tells a lockout (429) on itself and keeps the user name", async () => {
    const { root, api } = await open({
      session: { admitted: false, account: true, session: false, token: false },
      login: () => throwError(() => new HttpErrorResponse({ status: 429 })),
    });
    const form = () => find(root, '[data-testid="login-sign-in-form"]')!;
    await until(() => expect(find(form(), 'input[name="username"]')).not.toBeNull());
    type(form(), "username", "owner");
    type(form(), "password", "wrong-password");
    submit(form());

    await until(() => expect(api.login).toHaveBeenCalledWith("owner", "wrong-password"));
    await until(() =>
      expect(find(root, '[data-testid="login-error"]')?.textContent?.trim()).toBe(
        "Too many attempts. Wait a few minutes and try again."
      )
    );
    expect(api.login).toHaveBeenCalledWith("owner", "wrong-password");
    expect(find<HTMLInputElement>(form(), 'input[name="username"]')!.value).toBe("owner");
  });

  it("[C24] draws both forms from the core plugin models and the password form with its submit", async () => {
    const { root, fixture } = await open({
      session: { admitted: false, account: true, session: false, token: true },
    });
    const component = fixture.componentInstance as unknown as {
      signInModel: unknown;
      tokenModel: () => unknown;
    };
    expect(component.signInModel).toBeInstanceOf(AccountSignInForm);
    expect(component.tokenModel()).toBeInstanceOf(AccountTokenForm);
    await until(() => expect(find(root, '[data-testid="login-sign-in-form"]')).not.toBeNull());
    const form = find(root, '[data-testid="login-sign-in-form"]')!;
    await until(() => expect(find(form, "form")).not.toBeNull());
    expect(find(form, 'input[name="username"]')).not.toBeNull();
    expect(find(form, 'input[name="password"]')).not.toBeNull();
    expect(find(form, '[data-testid="submit-btn"]')).not.toBeNull();
  });

  it("[C24] shows the brand and the token button with or without a configured token", async () => {
    const { root } = await open({
      session: { admitted: false, account: true, session: false, token: false },
    });
    await until(() => expect(find(root, '[data-testid="secondary-btn"]')).not.toBeNull());
    expect(find(root, '[data-testid="secondary-btn"]')?.textContent).toContain("Sign in with a token");
    expect(find(root, '[data-testid="login-brand"] img')).not.toBeNull();
    expect(find(root, '[data-testid="login-subtitle"]')?.textContent?.trim()).toBe(
      "Use the account of this computer or an access token."
    );
  });

  it("[C24] opens the shared token modal with the form, tells a wrong token without keeping it, and closes on Escape back to the button", async () => {
    const T = "right-token-9";
    const { root, api, app } = await open({
      session: { admitted: false, account: true, session: false, token: true },
      tokenLogin: (token) =>
        token === T
          ? { kind: "server" }
          : new HttpErrorResponse({ status: 401 }),
    });
    await until(() =>
      expect(find(root, '[data-testid="secondary-btn"]')).not.toBeNull()
    );
    const opener = (
      find(root, '[data-testid="secondary-btn"] button') ??
      find(root, '[data-testid="secondary-btn"]')
    ) as HTMLElement;
    opener.focus();
    opener.click();
    fixture!.detectChanges();
    await until(() =>
      expect(find(root, '[data-testid="login-token-modal"]')).not.toBeNull()
    );
    const dialog = find(root, '[role="dialog"]')!;
    expect(dialog).not.toBeNull();
    await until(() => expect(dialog.contains(document.activeElement)).toBe(true));

    const modal = () => find(root, '[data-testid="login-token-modal"]')!;
    await until(() => expect(find(modal(), 'input[name="token"]')).not.toBeNull());
    type(modal(), "token", "wrong-token");
    submit(modal());

    await until(() =>
      expect(find(root, '[data-testid="login-token-error"]')?.textContent?.trim()).toBe(
        "The token is not valid."
      )
    );
    expect(api.tokenLogin).toHaveBeenCalledWith("wrong-token");
    expect(app.token.save).not.toHaveBeenCalled();
    expect(app.assign).not.toHaveBeenCalled();
    expect(find(modal(), "input[name=\"token\"]")).not.toBeNull();

    type(modal(), "token", T);
    submit(modal());
    await until(() => expect(app.token.save).toHaveBeenCalledWith(T));
    expect(app.token.clear).not.toHaveBeenCalled();
    expect(app.assign).toHaveBeenCalledWith("/home");

    fixture!.detectChanges();
    if (find(root, '[data-testid="login-token-modal"]')) {
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
      fixture!.detectChanges();
      await until(() =>
        expect(find(root, '[data-testid="login-token-modal"]')).toBeNull()
      );
      await until(() => expect(document.activeElement).toBe(opener));
    }
  });

  it("[C8] opens a session with an account token and keeps a server token as today", async () => {
    const { root, api, app } = await open({
      session: { admitted: false, account: true, session: false, token: true },
      tokenLogin: (token) =>
        token === "account-token-9"
          ? { kind: "account", username: "owner" }
          : token === "server-token-9"
            ? { kind: "server" }
            : new HttpErrorResponse({ status: 401 }),
    });
    await until(() => expect(find(root, '[data-testid="secondary-btn"]')).not.toBeNull());
    const opener = (
      find(root, '[data-testid="secondary-btn"] button') ??
      find(root, '[data-testid="secondary-btn"]')
    ) as HTMLElement;
    opener.click();
    fixture!.detectChanges();
    await until(() => expect(find(root, '[data-testid="login-token-modal"]')).not.toBeNull());
    const modal = () => find(root, '[data-testid="login-token-modal"]')!;
    await until(() => expect(find(modal(), 'input[name="token"]')).not.toBeNull());

    type(modal(), "token", "account-token-9");
    submit(modal());
    await until(() => expect(api.tokenLogin).toHaveBeenCalledWith("account-token-9"));
    await until(() => expect(app.assign).toHaveBeenCalledWith("/home"));
    expect(app.token.clear).toHaveBeenCalled();
    expect(app.token.save).not.toHaveBeenCalled();

    type(modal(), "token", "server-token-9");
    submit(modal());
    await until(() => expect(app.token.save).toHaveBeenCalledWith("server-token-9"));
    expect(app.assign).toHaveBeenCalledTimes(2);
  });

  it("opens the token window with the focus on the first field of the token form", async () => {
    const { root } = await open({
      session: { admitted: false, account: true, session: false, token: true },
    });
    await until(() =>
      expect(find(root, '[data-testid="secondary-btn"]')).not.toBeNull()
    );
    const opener = (
      find(root, '[data-testid="secondary-btn"] button') ??
      find(root, '[data-testid="secondary-btn"]')
    ) as HTMLElement;
    opener.focus();
    opener.click();
    fixture!.detectChanges();
    await until(() => expect(find(root, '[data-testid="login-token-modal"]')).not.toBeNull());
    await until(() => expect(find(root, '[data-testid="login-token-form"] input')).not.toBeNull());
    await until(() =>
      expect(document.activeElement).toBe(find(root, '[data-testid="login-token-form"] input'))
    );

    // A click on the dialog background focuses the dialog section: it stays there.
    const dialog = find(root, '[role="dialog"]')!;
    dialog.focus();
    fixture!.detectChanges();
    expect(document.activeElement).toBe(dialog);
  });

  it("does not move the focus to the token field when the user moved it before the field was drawn", async () => {
    const { root } = await open({
      session: { admitted: false, account: true, session: false, token: true },
    });
    await until(() =>
      expect(find(root, '[data-testid="secondary-btn"]')).not.toBeNull()
    );
    const opener = (
      find(root, '[data-testid="secondary-btn"] button') ??
      find(root, '[data-testid="secondary-btn"]')
    ) as HTMLElement;
    opener.focus();
    opener.click();
    fixture!.detectChanges();
    await until(() => expect(find(root, '[role="dialog"]')).not.toBeNull());
    const dialog = find(root, '[role="dialog"]')!;
    await until(() => expect(document.activeElement).toBe(dialog));
    expect(find(root, '[data-testid="login-token-form"] input')).toBeNull();
    const close = find(root, '[data-testid="dialog-close"] button') as HTMLElement;
    expect(close).not.toBeNull();
    close.focus();
    expect(document.activeElement).toBe(close);
    await until(() => expect(find(root, '[data-testid="login-token-form"] input')).not.toBeNull());
    fixture!.detectChanges();
    expect(document.activeElement).toBe(close);
  });

  it("[C24] closes the token modal on Escape and returns focus to the button", async () => {
    const { root } = await open({
      session: { admitted: false, account: true, session: false, token: true },
    });
    await until(() =>
      expect(find(root, '[data-testid="secondary-btn"]')).not.toBeNull()
    );
    const opener = (
      find(root, '[data-testid="secondary-btn"] button') ??
      find(root, '[data-testid="secondary-btn"]')
    ) as HTMLElement;
    opener.focus();
    opener.click();
    fixture!.detectChanges();
    await until(() => expect(find(root, '[data-testid="login-token-modal"]')).not.toBeNull());
    const dialog = find(root, '[role="dialog"]')!;
    await until(() => expect(dialog.contains(document.activeElement)).toBe(true));

    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    fixture!.detectChanges();
    await until(() => expect(find(root, '[data-testid="login-token-modal"]')).toBeNull());
    await until(() => expect(document.activeElement).toBe(opener));
  });

  it("[C24] with no account shows the harness account set line instead of the password form and offers the token", async () => {
    const { root } = await open({
      session: { admitted: false, account: false, session: false, token: true },
    });
    await until(() => expect(find(root, '[data-testid="login-account-missing"]')).not.toBeNull());
    const text = find(root, '[data-testid="login-account-missing"]')!.textContent ?? "";
    expect(text).toContain("harness account set");
    expect(find(root, '[data-testid="login-sign-in-form"]')).toBeNull();
    expect(find(root, "form")).toBeNull();
    expect(find(root, '[data-testid="login-token-button"]')).not.toBeNull();
  });
});
