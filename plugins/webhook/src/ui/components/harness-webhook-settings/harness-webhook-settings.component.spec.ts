import { afterEach, describe, expect, it, vi } from "vitest";
import type { ComponentFixture } from "@angular/core/testing";
import { TestBed } from "@angular/core/testing";
import { provideRouter } from "@angular/router";
import {
  provideTranslateParser,
  provideTranslateService,
  TranslateService,
} from "@ngx-translate/core";
import { I18nParser } from "@decaf-ts/for-angular";
import EN from "../../../../../../src/frontend/src/assets/i18n/en.json";
import type {
  WebhookSettings,
} from "../../../shared/contracts";
import {
  DEFAULT_WEBHOOK_SETTINGS,
  normalizeWebhookSettings,
} from "../../../shared/settings";
import { WEBHOOK_SETTINGS_TRANSPORT } from "../../transport/webhook-settings.transport";
import { DcfHarnessWebhookSettingsComponent } from "./harness-webhook-settings.component";

interface FakeTransport {
  settings: ReturnType<typeof vi.fn>;
  saveConfig: ReturnType<typeof vi.fn>;
  enablePlugin: ReturnType<typeof vi.fn>;
  pluginStatus: ReturnType<typeof vi.fn>;
}

const activeFixtures: ComponentFixture<DcfHarnessWebhookSettingsComponent>[] =
  [];

function makeTransport(): FakeTransport {
  return {
    settings: vi.fn().mockResolvedValue({
      settings: DEFAULT_WEBHOOK_SETTINGS,
      rules: ["rule-one"],
    }),
    saveConfig: vi
      .fn()
      .mockResolvedValue({ enabled: true, config: DEFAULT_WEBHOOK_SETTINGS }),
    enablePlugin: vi.fn().mockResolvedValue({ enabled: true }),
    pluginStatus: vi.fn().mockResolvedValue({
      name: "@decaf-ts/harness-webhook",
      id: "webhook",
      enabled: true,
      config: DEFAULT_WEBHOOK_SETTINGS,
    }),
  };
}

function mount(transport: FakeTransport): {
  fixture: ComponentFixture<DcfHarnessWebhookSettingsComponent>;
  el: HTMLElement;
} {
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: [
      provideTranslateService({ parser: provideTranslateParser(I18nParser) }),
      provideRouter([]),
      { provide: WEBHOOK_SETTINGS_TRANSPORT, useValue: transport },
    ],
  });
  const translate = TestBed.inject(TranslateService);
  translate.setTranslation("en", EN);
  translate.use("en");
  const fixture = TestBed.createComponent(DcfHarnessWebhookSettingsComponent);
  activeFixtures.push(fixture);
  fixture.detectChanges();
  return { fixture, el: fixture.nativeElement as HTMLElement };
}

async function settle(
  fixture: ComponentFixture<unknown>,
  rounds = 6
): Promise<void> {
  for (let i = 0; i < rounds; i += 1) {
    await Promise.resolve();
    fixture.detectChanges();
  }
}

function button(el: HTMLElement, testId: string): HTMLButtonElement {
  const host = el.querySelector(`[data-testid="${testId}"]`);
  const target = host?.querySelector("button") ?? host;
  if (!target) throw new Error(`missing button ${testId}`);
  return target as HTMLButtonElement;
}

function input(el: HTMLElement, testId: string): HTMLInputElement {
  const host = el.querySelector(`[data-testid="${testId}"]`);
  const target = host?.querySelector("input, textarea") ?? host;
  if (!target) throw new Error(`missing input ${testId}`);
  return target as HTMLInputElement;
}

function setInputValue(
  fixture: ComponentFixture<unknown>,
  el: HTMLElement,
  testId: string,
  value: string
): void {
  const target = input(el, testId);
  target.value = value;
  target.dispatchEvent(new Event("input", { bubbles: true }));
  fixture.detectChanges();
}

describe("DcfHarnessWebhookSettingsComponent", () => {
  afterEach(() => {
    for (const fixture of activeFixtures.splice(0)) {
      try {
        fixture.destroy();
      } catch {
        // already destroyed by the test
      }
    }
    TestBed.resetTestingModule();
    vi.restoreAllMocks();
  });

  it("C35 webhook settings render and validate", async () => {
    const transport = makeTransport();
    const secretSentinel = "SENTINEL_SECRET_VALUE_9f2c";
    transport.pluginStatus.mockResolvedValue({
      name: "@decaf-ts/harness-webhook",
      id: "webhook",
      enabled: true,
      config: { ...DEFAULT_WEBHOOK_SETTINGS, secretValue: secretSentinel },
    });
    const { fixture, el } = mount(transport);
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(el.querySelector('[data-testid="webhook-form"]')).not.toBeNull();
    });
    expect(el.textContent).toContain("Webhooks");
    expect(el.textContent).toContain("Enable GitHub webhook");
    expect(el.textContent).toContain("Source id");
    expect(el.textContent).toContain("Path");
    expect(el.textContent).toContain("Secret environment variable");
    expect(el.textContent).toContain("Max body (bytes)");
    expect(el.textContent).toContain("Registered rules");
    expect(el.textContent).toContain("rule-one");
    expect(el.textContent).not.toContain(secretSentinel);
    expect(el.textContent).not.toContain("secretValue");
    expect(
      el.querySelector<HTMLInputElement>('[data-testid="webhook-enabled"] input')
        ?.checked
    ).toBe(false);
    expect(input(el, "webhook-source").value).toBe("primary");
    expect(input(el, "webhook-path").value).toBe("/webhooks/github/primary");
    expect(input(el, "webhook-secret-env").value).toBe(
      "HARNESS_GITHUB_WEBHOOK_SECRET"
    );
    expect(input(el, "webhook-max-body").value).toBe("1048576");
    expect(button(el, "webhook-save").disabled).toBe(false);
    expect(transport.settings).toHaveBeenCalledTimes(1);

    setInputValue(
      fixture,
      el,
      "webhook-path",
      "/webhooks/github/a/b"
    );
    fixture.detectChanges();
    expect(button(el, "webhook-save").disabled).toBe(true);
    expect(
      el.querySelector('[data-testid="webhook-path-error"]')
    ).not.toBeNull();

    setInputValue(fixture, el, "webhook-path", "/webhooks/github/deploy");
    fixture.detectChanges();
    expect(button(el, "webhook-save").disabled).toBe(false);

    setInputValue(fixture, el, "webhook-max-body", "1023");
    fixture.detectChanges();
    expect(button(el, "webhook-save").disabled).toBe(true);
    expect(
      el.querySelector('[data-testid="webhook-max-body-error"]')
    ).not.toBeNull();

    setInputValue(fixture, el, "webhook-max-body", "1024");
    fixture.detectChanges();
    expect(button(el, "webhook-save").disabled).toBe(false);

    const saved: WebhookSettings = normalizeWebhookSettings(
      DEFAULT_WEBHOOK_SETTINGS
    );
    transport.saveConfig.mockImplementation(async (config: WebhookSettings) => {
      Object.assign(saved, config);
      return { enabled: true, config: saved };
    });
    transport.settings.mockImplementation(async () => ({
      settings: { ...saved },
      rules: ["rule-one"],
    }));
    button(el, "webhook-save").click();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(transport.saveConfig).toHaveBeenCalledTimes(1);
    });
    expect(transport.saveConfig.mock.calls[0][0]).toMatchObject({
      source: "primary",
      path: "/webhooks/github/deploy",
      secretEnv: "HARNESS_GITHUB_WEBHOOK_SECRET",
      maxBodyBytes: 1024,
    });
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(
        el.querySelector('[data-testid="webhook-save-success"]')
      ).not.toBeNull();
    });
  });

  it("renders the saved configuration with the plugin off and enables the plugin on save", async () => {
    const transport = makeTransport();
    const savedConfig: WebhookSettings = {
      enabled: true,
      source: "deploy",
      path: "/webhooks/github/deploy",
      secretEnv: "DEPLOY_HOOK_SECRET",
      maxBodyBytes: 2048,
    };
    transport.pluginStatus
      .mockResolvedValueOnce({
        name: "@decaf-ts/harness-webhook",
        id: "webhook",
        enabled: false,
        config: savedConfig,
      })
      .mockResolvedValue({
        name: "@decaf-ts/harness-webhook",
        id: "webhook",
        enabled: true,
        config: savedConfig,
      });
    transport.saveConfig.mockResolvedValue({
      enabled: false,
      config: savedConfig,
    });
    transport.settings.mockResolvedValue({
      settings: savedConfig,
      rules: [],
    });
    const { fixture, el } = mount(transport);
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(el.querySelector('[data-testid="webhook-off-hint"]')).not.toBeNull();
    });
    expect(transport.settings).not.toHaveBeenCalled();
    expect(el.querySelector('[data-testid="webhook-loading"]')).toBeNull();
    expect(input(el, "webhook-source").value).toBe("deploy");
    expect(input(el, "webhook-path").value).toBe("/webhooks/github/deploy");
    expect(input(el, "webhook-secret-env").value).toBe("DEPLOY_HOOK_SECRET");
    expect(input(el, "webhook-max-body").value).toBe("2048");
    expect(transport.saveConfig).not.toHaveBeenCalled();
    button(el, "webhook-save").click();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(transport.enablePlugin).toHaveBeenCalledTimes(1);
    });
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(transport.settings).toHaveBeenCalledTimes(1);
      expect(el.querySelector('[data-testid="webhook-rules-empty"]')).not.toBeNull();
    });
  });

  it("never shows or saves a redacted configuration value while the plugin is off", async () => {
    const transport = makeTransport();
    const redactedConfig = {
      enabled: true,
      source: "deploy",
      path: "/webhooks/github/deploy",
      secretEnv: "***redacted***",
      maxBodyBytes: 2048,
    };
    transport.pluginStatus
      .mockResolvedValueOnce({
        name: "@decaf-ts/harness-webhook",
        id: "webhook",
        enabled: false,
        config: redactedConfig,
      })
      .mockResolvedValue({
        name: "@decaf-ts/harness-webhook",
        id: "webhook",
        enabled: true,
        config: redactedConfig,
      });
    transport.saveConfig.mockResolvedValue({
      enabled: true,
      config: redactedConfig,
    });
    transport.settings.mockResolvedValue({
      settings: { ...DEFAULT_WEBHOOK_SETTINGS, ...redactedConfig, secretEnv: DEFAULT_WEBHOOK_SETTINGS.secretEnv },
      rules: [],
    });
    const { fixture, el } = mount(transport);
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(el.querySelector('[data-testid="webhook-form"]')).not.toBeNull();
    });
    expect(el.textContent).not.toContain("***redacted***");
    expect(input(el, "webhook-secret-env").value).toBe(
      DEFAULT_WEBHOOK_SETTINGS.secretEnv
    );
    expect(button(el, "webhook-save").disabled).toBe(false);
    button(el, "webhook-save").click();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(transport.saveConfig).toHaveBeenCalledTimes(1);
    });
    expect(transport.saveConfig.mock.calls[0][0].secretEnv).toBe(
      DEFAULT_WEBHOOK_SETTINGS.secretEnv
    );
    expect(JSON.stringify(transport.saveConfig.mock.calls)).not.toContain(
      "***redacted***"
    );
  });

  it("shows loading, error and retry states", async () => {
    let rejectLoad!: (error: unknown) => void;
    const pending = new Promise<any>((_resolve, reject) => {
      rejectLoad = reject;
    });
    const transport = makeTransport();
    transport.pluginStatus.mockReturnValueOnce(pending);
    const { fixture, el } = mount(transport);
    expect(
      el.querySelector('[data-testid="webhook-loading"]')?.textContent?.trim()
    ).toContain("Loading webhooks settings...");
    rejectLoad(new Error("load failed"));
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(el.querySelector('[data-testid="webhook-load-error"]')).not.toBeNull();
    });
    expect(el.querySelector('[data-testid="webhook-load-error"]')?.textContent).toContain(
      "load failed"
    );
    transport.pluginStatus.mockResolvedValue({
      name: "@decaf-ts/harness-webhook",
      id: "webhook",
      enabled: true,
      config: DEFAULT_WEBHOOK_SETTINGS,
    });
    button(el, "webhook-retry").click();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(el.querySelector('[data-testid="webhook-form"]')).not.toBeNull();
    });
    await settle(fixture);
  });
});
