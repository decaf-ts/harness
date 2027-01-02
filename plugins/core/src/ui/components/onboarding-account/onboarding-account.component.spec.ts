/**
 * @module harness-core/ui/components/onboarding-account/onboarding-account.component.spec
 * @summary C31: the account onboarding step creates the account and leaves the browser signed in
 * (no login screen follows), creates nothing when an account already exists, marks a mismatch and
 * a short password without a request, and finishes without creating when nothing was typed.
 */
import "@angular/compiler";
import { EnvironmentInjector } from "@angular/core";
import { TestBed, type ComponentFixture } from "@angular/core/testing";
import { provideRouter } from "@angular/router";
import { I18nParser, NgxRenderingEngine } from "@decaf-ts/for-angular";
import { HarnessPreferencesService, HarnessUiApi } from "@decaf-ts/harness-core/ui/common";
import {
  DcfHarnessOnboardingService,
  HARNESS_AUTH_APP,
  OnboardingStepScope,
  type HarnessAuthApp,
  type HarnessAuthSessionView,
} from "@decaf-ts/harness-core/ui/shell";
import { provideTranslateParser, provideTranslateService, TranslateService } from "@ngx-translate/core";
import { of } from "rxjs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import en from "../../i18n/en.json";
import pt from "../../i18n/pt.json";
import { DcfHarnessOnboardingAccountService } from "../../onboarding/onboarding-account.service";
import { DcfHarnessOnboardingAccountComponent } from "./onboarding-account.component";

const translations = (catalogue: typeof en) => ({
  onboarding: catalogue.onboarding,
  common: { show_password: "Show password", hide_password: "Hide password" },
});

let fixture: ComponentFixture<DcfHarnessOnboardingAccountComponent> | undefined;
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
  TestBed.resetTestingModule();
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
  service: DcfHarnessOnboardingAccountService;
  api: Record<string, ReturnType<typeof vi.fn>>;
  app: HarnessAuthApp;
}> {
  let answer = session();
  const api: Record<string, ReturnType<typeof vi.fn>> = {
    authSession: vi.fn(() => of(answer)),
    createAccount: vi.fn(() => {
      answer = {
        admitted: true,
        account: true,
        session: true,
        token: false,
        limited: false,
        username: "owner",
      };
      return of({ username: "owner", token: "onboarding-token-9" });
    }),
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
    imports: [DcfHarnessOnboardingAccountComponent],
    providers: [
      OnboardingStepScope,
      provideRouter([]),
      provideTranslateService({ parser: provideTranslateParser(I18nParser) }),
      { provide: HarnessUiApi, useValue: api },
      { provide: HARNESS_AUTH_APP, useValue: app },
      {
        provide: HarnessPreferencesService,
        useValue: { general: () => ({}), workspace: () => ({}), loaded: Promise.resolve() },
      },
      {
        provide: DcfHarnessOnboardingService,
        useValue: { opening: () => 1, requestFocus: vi.fn() },
      },
    ],
  });
  const translate = TestBed.inject(TranslateService);
  translate.setTranslation("en", translations(en));
  translate.setTranslation("pt", translations(pt));
  translate.use("en");
  NgxRenderingEngine.environment = TestBed.inject(EnvironmentInjector);
  fixture = TestBed.createComponent(DcfHarnessOnboardingAccountComponent);
  document.body.appendChild(fixture.nativeElement);
  fixture.detectChanges();
  const service = TestBed.inject(OnboardingStepScope).get(DcfHarnessOnboardingAccountService);
  service.open();
  fixture.detectChanges();
  return { root: fixture.nativeElement as HTMLElement, service, api, app };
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

describe("account onboarding step [C31]", () => {
  it("[C31] creating the account signs the browser in and leaves no login screen", async () => {
    const { root, service, api, app } = await open(() => ({
      admitted: true,
      account: false,
      session: false,
      token: false,
      limited: false,
    }));
    await until(() => expect(find(root, '[data-testid="onboarding-account-intro"]')).not.toBeNull());
    expect(find(root, '[data-testid="onboarding-account-intro"]')?.textContent).toContain(
      "Without an account, other computers only get in with a token"
    );

    type(root, "onboarding-account-username", "owner");
    type(root, "onboarding-account-password", "correct-horse-9");
    type(root, "onboarding-account-confirm", "other-password");
    expect(await service.complete()).toBe(false);
    await until(() =>
      expect(find(root, '[data-testid="onboarding-account-confirm-error"]')?.textContent).toContain(
        "The passwords do not match."
      )
    );
    expect(api["createAccount"]).not.toHaveBeenCalled();

    type(root, "onboarding-account-password", "short");
    type(root, "onboarding-account-confirm", "short");
    expect(await service.complete()).toBe(false);
    await until(() =>
      expect(find(root, '[data-testid="onboarding-account-password-error"]')?.textContent).toContain(
        "Use 8 to 200 characters."
      )
    );
    expect(api["createAccount"]).not.toHaveBeenCalled();

    type(root, "onboarding-account-password", "correct-horse-9");
    type(root, "onboarding-account-confirm", "correct-horse-9");
    expect(await service.complete()).toBe(false);
    expect(api["createAccount"]).toHaveBeenCalledWith("owner", "correct-horse-9");
    expect(app.token.clear).toHaveBeenCalled();
    expect(app.assign).not.toHaveBeenCalledWith("/login");
    await until(() =>
      expect(find(root, '[data-testid="onboarding-account-token-panel"]')).not.toBeNull()
    );
    expect(find(root, '[data-testid="onboarding-account-token-value"]')?.textContent?.trim()).toBe(
      "onboarding-token-9"
    );
    expect(find(root, '[data-testid="onboarding-account-token-copy"]')).not.toBeNull();
    await until(() => expect(find(root, '[data-testid="onboarding-account-exists"]')).not.toBeNull());
    expect(find(root, '[data-testid="onboarding-account-exists"]')?.textContent).toContain("owner");

    const copy = find<HTMLButtonElement>(
      root,
      '[data-testid="onboarding-account-token-copy"] button'
    ) ?? find<HTMLElement>(root, '[data-testid="onboarding-account-token-copy"]');
    copy!.click();
    fixture!.detectChanges();
    await until(() => expect(clipboardWrite).toHaveBeenCalledWith("onboarding-token-9"));
    await until(() =>
      expect(find(root, '[data-testid="onboarding-account-token-copied"]')?.textContent?.trim()).toBe(
        "Copied"
      )
    );

    expect(await service.complete()).toBe(true);
    expect(api["createAccount"]).toHaveBeenCalledTimes(1);
  });

  it("[C31] an existing account is told, creates nothing and lets the person finish", async () => {
    const { root, service, api } = await open(() => ({
      admitted: true,
      account: true,
      session: true,
      token: false,
      limited: false,
      username: "owner",
    }));
    await until(() => expect(find(root, '[data-testid="onboarding-account-exists"]')).not.toBeNull());
    expect(find(root, '[data-testid="onboarding-account-exists"]')?.textContent).toContain("owner");
    expect(find(root, '[data-testid="onboarding-account-username"]')).toBeNull();
    expect(find(root, '[data-testid="onboarding-account-intro"]')).toBeNull();
    expect(await service.complete()).toBe(true);
    expect(api["createAccount"]).not.toHaveBeenCalled();
  });

  it("[C31] finishing with empty fields creates nothing", async () => {
    const { service, api } = await open(() => ({
      admitted: true,
      account: false,
      session: false,
      token: false,
      limited: false,
    }));
    expect(await service.complete()).toBe(true);
    expect(api["createAccount"]).not.toHaveBeenCalled();
  });
});
