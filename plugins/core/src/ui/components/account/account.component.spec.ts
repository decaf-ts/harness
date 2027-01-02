/**
 * @module harness-core/ui/components/account/account.component.spec
 * @summary C28: the Account block of Settings > General creates the account when there is none,
 * changes the password and signs out when one exists, marks a mismatch and a short password without
 * a request, and tells a limited device the account is managed on the computer.
 */
import "@angular/compiler";
import { HttpErrorResponse } from "@angular/common/http";
import { TestBed, type ComponentFixture } from "@angular/core/testing";
import { provideRouter } from "@angular/router";
import { EnvironmentInjector } from "@angular/core";
import { I18nParser, NgxRenderingEngine } from "@decaf-ts/for-angular";
import {
  HARNESS_AUTH_APP,
  type HarnessAuthApp,
  type HarnessAuthSessionView,
} from "@decaf-ts/harness-core/ui/shell";
import { HarnessUiApi } from "@decaf-ts/harness-core/ui/common";
import { provideTranslateParser, provideTranslateService, TranslateService } from "@ngx-translate/core";
import { of, throwError } from "rxjs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import en from "../../i18n/en.json";
import pt from "../../i18n/pt.json";
import { DcfHarnessAccountComponent } from "./account.component";

const translations = (catalogue: typeof en) => ({
  settings: catalogue.settings,
  common: { show_password: "Show password", hide_password: "Hide password" },
});

interface Api {
  authSession: ReturnType<typeof vi.fn>;
  createAccount: ReturnType<typeof vi.fn>;
  generateAccountToken: ReturnType<typeof vi.fn>;
  changePassword: ReturnType<typeof vi.fn>;
  logout: ReturnType<typeof vi.fn>;
}

let fixture: ComponentFixture<DcfHarnessAccountComponent> | undefined;
let clipboardWrite: ReturnType<typeof vi.fn>;

beforeEach(() => {
  clipboardWrite = vi.fn().mockResolvedValue(undefined);
  Object.defineProperty(navigator, "clipboard", {
    value: { writeText: clipboardWrite },
    configurable: true,
  });
});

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

async function open(session: () => HarnessAuthSessionView): Promise<{
  root: HTMLElement;
  api: Api;
  app: HarnessAuthApp;
}> {
  const api: Api = {
    authSession: vi.fn(() => of(session())),
    createAccount: vi.fn(() => of({ username: "owner", token: "created-token-9" })),
    generateAccountToken: vi.fn(() => of({ token: "generated-token-9" })),
    changePassword: vi.fn(() => of({ username: "owner" })),
    logout: vi.fn(() => of({ signedOut: true })),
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
  translate.setTranslation("en", translations(en));
  translate.setTranslation("pt", translations(pt));
  translate.use("en");
  NgxRenderingEngine.environment = TestBed.inject(EnvironmentInjector);
  fixture = TestBed.createComponent(DcfHarnessAccountComponent);
  document.body.appendChild(fixture.nativeElement);
  fixture.detectChanges();
  return { root: fixture.nativeElement as HTMLElement, api, app };
}

function type(root: ParentNode, testId: string, value: string): void {
  const input = find<HTMLInputElement>(
    root,
    `ngx-decaf-input[data-testid="${testId}"] input, ngx-decaf-password-field[data-testid="${testId}"] input`
  );
  expect(input, `input ${testId}`).not.toBeNull();
  input!.value = value;
  input!.dispatchEvent(new Event("input", { bubbles: true }));
  input!.dispatchEvent(new Event("change", { bubbles: true }));
  fixture!.detectChanges();
}

function click(root: ParentNode, testId: string): void {
  const button = find<HTMLButtonElement>(root, `[data-testid="${testId}"] button`);
  expect(button, `button ${testId}`).not.toBeNull();
  button!.click();
  fixture!.detectChanges();
}

describe("account block [C28]", () => {
  it("[C28] creates the account when there is none and avoids a request on a mismatch or a short password", async () => {
    let session: HarnessAuthSessionView = {
      admitted: true,
      account: false,
      session: false,
      token: false,
      limited: false,
    };
    const { root, api, app } = await open(() => session);
    await until(() => expect(find(root, '[data-testid="account-create-form"]')).not.toBeNull());
    expect(find(root, '[data-testid="account-block"]')?.className).toContain("px-6 py-4");
    expect(find(root, '[data-testid="account-create-form"] > div:last-child')?.className).toContain(
      "justify-end"
    );

    type(root, "account-username", "owner");
    type(root, "account-password", "correct-horse-9");
    type(root, "account-confirm", "different-pass");
    click(root, "account-create");
    await until(() =>
      expect(find(root, '[data-testid="account-confirm-error"]')?.textContent).toContain(
        "The passwords do not match."
      )
    );
    expect(api.createAccount).not.toHaveBeenCalled();

    type(root, "account-password", "short");
    type(root, "account-confirm", "short");
    click(root, "account-create");
    await until(() =>
      expect(find(root, '[data-testid="account-password-error"]')?.textContent).toContain(
        "Use 8 to 200 characters."
      )
    );
    expect(find(root, '[data-testid="account-confirm-error"]')).toBeNull();
    expect(api.createAccount).not.toHaveBeenCalled();

    session = {
      admitted: true,
      account: true,
      session: true,
      token: false,
      limited: false,
      username: "owner",
    };
    type(root, "account-password", "correct-horse-9");
    type(root, "account-confirm", "correct-horse-9");
    click(root, "account-create");
    await until(() => expect(api.createAccount).toHaveBeenCalledWith("owner", "correct-horse-9"));
    await until(() =>
      expect(find(root, '[data-testid="account-signed-in"]')?.textContent).toContain("owner")
    );
    expect(app.token.clear).toHaveBeenCalled();
    expect(find(root, '[data-testid="account-create-form"]')).toBeNull();
    expect(find(root, '[data-testid="account-password-form"]')).not.toBeNull();
    expect(find(root, '[data-testid="account-token-value"]')?.textContent?.trim()).toBe(
      "created-token-9"
    );
    click(root, "account-token-copy");
    await until(() => expect(clipboardWrite).toHaveBeenCalledWith("created-token-9"));
    await until(() =>
      expect(find(root, '[data-testid="account-token-copied"]')?.textContent?.trim()).toBe("Copied")
    );
  });

  it("[C7] offers the token button to a signed-in account and shows a new token once with a copy button", async () => {
    let session: HarnessAuthSessionView = {
      admitted: true,
      account: true,
      session: true,
      token: false,
      limited: false,
      username: "owner",
      accountToken: false,
    };
    const { root, api } = await open(() => session);
    await until(() =>
      expect(find(root, '[data-testid="account-generate-token"]')?.textContent?.trim()).toBe(
        "Generate token"
      )
    );
    expect(find(root, '[data-testid="account-token-panel"]')).toBeNull();

    api.generateAccountToken.mockReturnValueOnce(of({ token: "first-token-9" }));
    session = { ...session, accountToken: true };
    click(root, "account-generate-token");
    await until(() => expect(api.generateAccountToken).toHaveBeenCalledTimes(1));
    await until(() =>
      expect(find(root, '[data-testid="account-token-value"]')?.textContent?.trim()).toBe(
        "first-token-9"
      )
    );
    await until(() =>
      expect(find(root, '[data-testid="account-generate-token"]')?.textContent?.trim()).toBe(
        "Generate new token"
      )
    );

    api.generateAccountToken.mockReturnValueOnce(of({ token: "second-token-9" }));
    click(root, "account-generate-token");
    await until(() => expect(api.generateAccountToken).toHaveBeenCalledTimes(2));
    await until(() =>
      expect(find(root, '[data-testid="account-token-value"]')?.textContent?.trim()).toBe(
        "second-token-9"
      )
    );
    click(root, "account-token-copy");
    await until(() => expect(clipboardWrite).toHaveBeenCalledWith("second-token-9"));
  });

  it("[C28] changes the password and signs out when an account exists", async () => {
    const session: HarnessAuthSessionView = {
      admitted: true,
      account: true,
      session: true,
      token: false,
      limited: false,
      username: "owner",
    };
    const { root, api, app } = await open(() => session);
    await until(() => expect(find(root, '[data-testid="account-password-form"]')).not.toBeNull());
    expect(find(root, '[data-testid="account-signed-in"]')?.textContent).toContain("owner");
    expect(find(root, '[data-testid="account-block"]')?.className).toContain("px-6 py-4");
    const actions = find(root, '[data-testid="account-password-form"] > div:last-child');
    expect(actions?.className).toContain("justify-end");
    expect(actions?.lastElementChild?.getAttribute("data-testid")).toBe("account-change-password");

    type(root, "account-current", "old-password-1");
    type(root, "account-new-password", "new-password-1");
    type(root, "account-new-confirm", "other-password");
    click(root, "account-change-password");
    await until(() =>
      expect(find(root, '[data-testid="account-new-confirm-error"]')?.textContent).toContain(
        "The passwords do not match."
      )
    );
    expect(api.changePassword).not.toHaveBeenCalled();

    type(root, "account-new-password", "short");
    type(root, "account-new-confirm", "short");
    click(root, "account-change-password");
    await until(() =>
      expect(find(root, '[data-testid="account-new-password-error"]')?.textContent).toContain(
        "Use 8 to 200 characters."
      )
    );
    expect(api.changePassword).not.toHaveBeenCalled();

    api.changePassword.mockReturnValueOnce(
      throwError(() => new HttpErrorResponse({ status: 401 }))
    );
    type(root, "account-new-password", "new-password-1");
    type(root, "account-new-confirm", "new-password-1");
    click(root, "account-change-password");
    await until(() =>
      expect(find(root, '[data-testid="account-current-error"]')?.textContent).toContain(
        "The current password is wrong."
      )
    );

    api.changePassword.mockReturnValueOnce(of({ username: "owner" }));
    type(root, "account-current", "old-password-1");
    click(root, "account-change-password");
    await until(() =>
      expect(api.changePassword).toHaveBeenLastCalledWith("old-password-1", "new-password-1")
    );
    await until(() =>
      expect(
        find<HTMLInputElement>(root, 'ngx-decaf-password-field[data-testid="account-current"] input')
          ?.value
      ).toBe("")
    );

    click(root, "account-sign-out");
    await until(() => expect(api.logout).toHaveBeenCalledTimes(1));
    expect(app.token.clear).toHaveBeenCalled();
    expect(app.assign).toHaveBeenCalledWith("/login");
  });

  it("[C28] tells a limited device the account is managed on the computer and offers no form", async () => {
    const session: HarnessAuthSessionView = {
      admitted: true,
      account: true,
      session: true,
      token: false,
      limited: true,
      username: "owner",
    };
    const { root, api } = await open(() => session);
    await until(() => expect(find(root, '[data-testid="account-managed"]')).not.toBeNull());
    expect(find(root, '[data-testid="account-managed"]')?.textContent).toContain(
      "The account is managed on the computer that runs the harness."
    );
    expect(find(root, '[data-testid="account-create-form"]')).toBeNull();
    expect(find(root, '[data-testid="account-password-form"]')).toBeNull();
    expect(find(root, '[data-testid="account-generate-token"]')).toBeNull();
    expect(find(root, '[data-testid="account-token-panel"]')).toBeNull();
    expect(api.createAccount).not.toHaveBeenCalled();
    expect(api.changePassword).not.toHaveBeenCalled();
    expect(api.generateAccountToken).not.toHaveBeenCalled();
  });
});
