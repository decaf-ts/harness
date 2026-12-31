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
import { of } from "rxjs";
import { HarnessUiApi } from "@decaf-ts/harness-core/ui/common";
import EN from "../../i18n/en.json";
import type {
  HookSourcesResponse,
  HooksSettings,
} from "../../../shared/contracts";
import {
  DEFAULT_HOOKS_SETTINGS,
  normalizeHooksSettings,
} from "../../../shared/settings";
import { HOOKS_SETTINGS_TRANSPORT } from "../../transport/hooks-settings.transport";
import { DcfHarnessHooksAdvancedComponent } from "./harness-hooks-advanced.component";

interface FakeTransport {
  sources: ReturnType<typeof vi.fn>;
  trust: ReturnType<typeof vi.fn>;
  untrust: ReturnType<typeof vi.fn>;
  saveConfig: ReturnType<typeof vi.fn>;
  enablePlugin: ReturnType<typeof vi.fn>;
  pluginStatus: ReturnType<typeof vi.fn>;
}

function deferred<T>(): {
  promise: Promise<T>;
  resolve(value: T): void;
  reject(error: unknown): void;
} {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((onResolve, onReject) => {
    resolve = onResolve;
    reject = onReject;
  });
  return { promise, resolve, reject };
}

const activeFixtures: ComponentFixture<DcfHarnessHooksAdvancedComponent>[] = [];

function sourcesResponse(
  settings: HooksSettings = DEFAULT_HOOKS_SETTINGS,
  sources: HookSourcesResponse["sources"] = []
): HookSourcesResponse {
  return {
    sources,
    settings,
    workspace: "/tmp/ws",
    commands: sources.flatMap((source) => source.commands ?? []),
  };
}

function makeTransport(): FakeTransport {
  return {
    sources: vi.fn().mockResolvedValue(sourcesResponse()),
    trust: vi.fn().mockResolvedValue({ trusted: true }),
    untrust: vi.fn().mockResolvedValue({ trusted: false }),
    saveConfig: vi
      .fn()
      .mockResolvedValue({ enabled: true, config: DEFAULT_HOOKS_SETTINGS }),
    enablePlugin: vi.fn().mockResolvedValue({ enabled: true }),
    pluginStatus: vi.fn().mockResolvedValue({
      name: "@decaf-ts/harness-hooks",
      id: "hooks",
      enabled: true,
      config: DEFAULT_HOOKS_SETTINGS,
    }),
  };
}

function mount(transport: FakeTransport): {
  fixture: ComponentFixture<DcfHarnessHooksAdvancedComponent>;
  el: HTMLElement;
} {
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: [
      provideTranslateService({ parser: provideTranslateParser(I18nParser) }),
      provideRouter([]),
      { provide: HOOKS_SETTINGS_TRANSPORT, useValue: transport },
      { provide: HarnessUiApi, useValue: { hostDirectoryPickAvailable: () => of({ available: false }) } },
    ],
  });
  const translate = TestBed.inject(TranslateService);
  translate.setTranslation("en", EN);
  translate.use("en");
  const fixture = TestBed.createComponent(DcfHarnessHooksAdvancedComponent);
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

describe("DcfHarnessHooksAdvancedComponent", () => {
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

  it("C16 hooks settings render fields with defaults", async () => {
    const transport = makeTransport();
    const { fixture, el } = mount(transport);
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(el.querySelector('[data-testid="hooks-form"]')).not.toBeNull();
    });
    expect(el.textContent).toContain("Enable hooks");
    expect(el.textContent).toContain("Default timeout (seconds)");
    expect(el.textContent).toContain("Stderr summary (characters)");
    expect(el.textContent).toContain("Max stop continuations");
    expect(el.textContent).toContain("Environment passthrough");
    expect(el.textContent).toContain("Project directory");
    expect(el.textContent).toContain("Plugin root");
    expect(
      el.querySelector<HTMLInputElement>('[data-testid="hooks-enabled"] input')
        ?.checked
    ).toBe(true);
    expect(input(el, "hooks-timeout").value).toBe("600");
    expect(input(el, "hooks-stderr").value).toBe("500");
    expect(input(el, "hooks-continuations").value).toBe("3");
    expect(input(el, "hooks-passthrough").value).toBe("");
    expect(input(el, "hooks-project-dir").value).toBe("");
    expect(input(el, "hooks-plugin-root").value).toBe("");
    expect(el.querySelector('[data-testid="hooks-save"]')).toBeNull();
  });

  it("C18 add save and remove a hook source", async () => {
    const transport = makeTransport();
    let saved: HooksSettings = normalizeHooksSettings(DEFAULT_HOOKS_SETTINGS);
    transport.saveConfig.mockImplementation(async (config: HooksSettings) => {
      saved = normalizeHooksSettings(config);
      return { enabled: true, config: saved };
    });
    transport.sources.mockImplementation(async () =>
      sourcesResponse(saved)
    );
    const { fixture, el } = mount(transport);
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(el.querySelector('[data-testid="hooks-add-source"]')).not.toBeNull();
    });

    button(el, "hooks-add-source").click();
    fixture.detectChanges();
    await settle(fixture);
    expect(el.querySelector('[data-testid="hooks-add-form"]')).not.toBeNull();
    setInputValue(fixture, el, "hooks-add-path", "/tmp/project-hooks.json");
    const sourcesBefore = transport.sources.mock.calls.length;
    button(el, "hooks-add-confirm").click();
    fixture.detectChanges();
    await settle(fixture);
    const initialRows = [
      ...el.querySelectorAll<HTMLElement>('li[data-testid^="hooks-source-"]'),
    ];
    expect(initialRows).toHaveLength(2);
    expect(el.textContent).toContain("/tmp/project-hooks.json");

    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(transport.saveConfig).toHaveBeenCalledTimes(1);
    });
    const posted = transport.saveConfig.mock.calls[0][0] as HooksSettings;
    expect(posted.sources).toHaveLength(2);
    expect(
      posted.sources.some((source) => source.path === "/tmp/project-hooks.json")
    ).toBe(true);
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(transport.sources.mock.calls.length).toBeGreaterThan(sourcesBefore);
      expect(el.querySelector('[data-testid="hooks-save-success"]')).not.toBeNull();
    });

    const row = [
      ...el.querySelectorAll<HTMLElement>('li[data-testid^="hooks-source-"]'),
    ].find((entry) => entry.textContent?.includes("/tmp/project-hooks.json"));
    expect(row).toBeDefined();
    const id = (row?.getAttribute("data-testid") ?? "").replace("hooks-source-", "");
    button(el, `hooks-remove-${id}`).click();
    fixture.detectChanges();
    expect(el.textContent).toContain("Remove this hook source?");
    button(el, `hooks-remove-confirm-button-${id}`).click();
    fixture.detectChanges();
    await settle(fixture);
    expect(el.textContent).not.toContain("/tmp/project-hooks.json");
    await vi.waitFor(() => expect(transport.saveConfig).toHaveBeenCalledTimes(2));
    expect((transport.saveConfig.mock.calls[1][0] as HooksSettings).sources).toHaveLength(1);
    expect(el.querySelectorAll('li[data-testid^="hooks-source-"]')).toHaveLength(1);
    expect(el.querySelector('[data-testid="hooks-add-source"]')).not.toBeNull();
  });

  it("saves a changed field by itself, keeps the form and never turns the plugin on for it", async () => {
    const transport = makeTransport();
    const { fixture, el } = mount(transport);
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(el.querySelector('[data-testid="hooks-form"]')).not.toBeNull();
    });
    const component = fixture.componentInstance;
    const field = input(el, "hooks-timeout");
    component.commit();
    expect(transport.saveConfig).not.toHaveBeenCalled();
    setInputValue(fixture, el, "hooks-timeout", "30");
    field.dispatchEvent(new Event("change", { bubbles: true }));
    // A second change while the first is being sent goes after it.
    component.formStderrCap.set("900");
    component.commit();
    await vi.waitFor(() => expect(transport.saveConfig).toHaveBeenCalledTimes(2));
    expect(transport.saveConfig.mock.calls[1][0]).toMatchObject({ defaultTimeoutSec: 30, stderrSummaryMaxChars: 900 });
    fixture.detectChanges();
    expect(input(el, "hooks-timeout")).toBe(field);
    expect(field.value).toBe("30");


    // An invalid field keeps its stored value and does not hold the switch.
    component.formTimeout.set("0");
    component.formEnabled.set(false);
    component.commit();
    await vi.waitFor(() => expect(transport.saveConfig).toHaveBeenCalledTimes(3));
    expect(transport.saveConfig.mock.calls[2][0]).toMatchObject({ enabled: false, defaultTimeoutSec: 30 });
  });

  it("turns the plugin on only when the user turns the hooks on, also when the stored settings say on", async () => {
    const transport = makeTransport();
    transport.pluginStatus.mockResolvedValue({ enabled: false, config: { ...DEFAULT_HOOKS_SETTINGS, enabled: true } });
    const { fixture, el } = mount(transport);
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(el.querySelector('[data-testid="hooks-form"]')).not.toBeNull();
    });
    setInputValue(fixture, el, "hooks-timeout", "40");
    input(el, "hooks-timeout").dispatchEvent(new Event("change", { bubbles: true }));
    await settle(fixture);
    expect(transport.enablePlugin).not.toHaveBeenCalled();
    expect(transport.saveConfig).not.toHaveBeenCalled();
    el.querySelector<HTMLInputElement>('[data-testid="hooks-enabled"] input')!.click();
    await vi.waitFor(() => expect(transport.saveConfig).toHaveBeenCalledTimes(1));
    expect(transport.enablePlugin).toHaveBeenCalledTimes(1);
    expect(transport.saveConfig.mock.calls[0][0]).toMatchObject({ enabled: true, defaultTimeoutSec: 40 });
  });

  it("C19 invalid hooks settings are not saved", async () => {
    const transport = makeTransport();
    const { fixture, el } = mount(transport);
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(el.querySelector('[data-testid="hooks-form"]')).not.toBeNull();
    });
    const component = fixture.componentInstance;
    const cases: Array<{
      setup(): void;
      errorTestId: string;
    }> = [
      {
        setup: () => component.formTimeout.set("0"),
        errorTestId: "hooks-timeout-error",
      },
      {
        setup: () => component.formTimeout.set("601"),
        errorTestId: "hooks-timeout-error",
      },
      {
        setup: () => component.formTimeout.set("1.5"),
        errorTestId: "hooks-timeout-error",
      },
      {
        setup: () => component.formStderrCap.set("99"),
        errorTestId: "hooks-stderr-error",
      },
      {
        setup: () => component.formStderrCap.set("10001"),
        errorTestId: "hooks-stderr-error",
      },
      {
        setup: () => component.formContinuations.set("11"),
        errorTestId: "hooks-continuations-error",
      },
      {
        setup: () => component.formPassthrough.set("lower"),
        errorTestId: "hooks-passthrough-error",
      },
      {
        setup: () => component.formPassthrough.set("OPENAI_API_KEY"),
        errorTestId: "hooks-passthrough-error",
      },
      {
        setup: () =>
          component.draftSources.set([
            {
              id: "relative-source",
              scope: "project",
              dialect: "claude-code",
              path: "relative/hooks.json",
            },
          ]),
        errorTestId: "hooks-source-path-error",
      },
    ];
    for (const invalid of cases) {
      component.formTimeout.set("600");
      component.formStderrCap.set("500");
      component.formContinuations.set("3");
      component.formPassthrough.set("");
      component.draftSources.set([]);
      fixture.detectChanges();
      expect(component.formValid()).toBe(true);

      invalid.setup();
      fixture.detectChanges();
      expect(component.formValid()).toBe(false);
      const error = el.querySelector(`[data-testid="${invalid.errorTestId}"]`);
      expect(error, invalid.errorTestId).not.toBeNull();
      expect((error?.textContent ?? "").trim().length).toBeGreaterThan(0);
    }
  });

  it("C20 untrusted source shows commands and trust button", async () => {
    const transport = makeTransport();
    const untrusted = {
      id: "project-hooks",
      scope: "project" as const,
      dialect: "claude-code" as const,
      path: "/tmp/ws/.claude/settings.json",
      status: "untrusted" as const,
      events: ["PreToolUse"],
      skipped: 0,
      sha256: "b".repeat(64),
      workspace: "/tmp/ws",
      commands: ["node /tmp/hook.js"],
    };
    const projectSettings: HooksSettings = {
      ...DEFAULT_HOOKS_SETTINGS,
      sources: [
        {
          id: "project-hooks",
          scope: "project",
          dialect: "claude-code",
          path: "/tmp/ws/.claude/settings.json",
        },
      ],
    };
    transport.sources.mockResolvedValueOnce(
      sourcesResponse(projectSettings, [untrusted])
    );
    transport.sources.mockResolvedValue(
      sourcesResponse(projectSettings, [
        { ...untrusted, status: "loaded" as const },
      ])
    );
    const { fixture, el } = mount(transport);
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(el.querySelector('[data-testid="hooks-source-commands"]')).not.toBeNull();
    });
    expect(el.textContent).toContain("node /tmp/hook.js");
    const trustButton = button(el, "hooks-trust-project-hooks");
    expect(trustButton.textContent).toContain("Trust this file");

    trustButton.click();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(transport.trust).toHaveBeenCalledWith({
        workspace: "/tmp/ws",
        sourceId: "project-hooks",
        sha256: "b".repeat(64),
      });
    });
    await vi.waitFor(() => {
      fixture.detectChanges();
      const status = el.querySelector('[data-testid="hooks-source-status"]');
      expect(status?.getAttribute("data-state")).toBe("loaded");
    });
  });

  it("C23 hooks settings empty loading and error states", async () => {
    const empty = makeTransport();
    const emptySettings: HooksSettings = { ...DEFAULT_HOOKS_SETTINGS, sources: [] };
    empty.sources.mockResolvedValue(sourcesResponse(emptySettings, []));
    const emptyMounted = mount(empty);
    await vi.waitFor(() => {
      emptyMounted.fixture.detectChanges();
      expect(emptyMounted.el.querySelector('[data-testid="hooks-empty"]')).not.toBeNull();
    });
    expect(
      emptyMounted.el.querySelector('[data-testid="hooks-empty"]')?.textContent?.trim()
    ).toContain("No hook sources. Add a Claude Code or Codex hooks file.");
    emptyMounted.fixture.destroy();

    const pendingStatus = deferred<any>();
    const loading = makeTransport();
    loading.pluginStatus.mockReturnValue(pendingStatus.promise);
    const loadingMounted = mount(loading);
    expect(
      loadingMounted.el.querySelector('[data-testid="hooks-loading"]')?.textContent?.trim()
    ).toContain("Loading hooks settings...");
    pendingStatus.resolve({
      name: "@decaf-ts/harness-hooks",
      id: "hooks",
      enabled: true,
      config: DEFAULT_HOOKS_SETTINGS,
    });
    await vi.waitFor(() => {
      loadingMounted.fixture.detectChanges();
      expect(loadingMounted.el.querySelector('[data-testid="hooks-loading"]')).toBeNull();
    });
    loadingMounted.fixture.destroy();

    const failing = makeTransport();
    failing.pluginStatus
      .mockRejectedValueOnce(new Error("network down"))
      .mockResolvedValue({
        name: "@decaf-ts/harness-hooks",
        id: "hooks",
        enabled: true,
        config: DEFAULT_HOOKS_SETTINGS,
      });
    const errorMounted = mount(failing);
    await vi.waitFor(() => {
      errorMounted.fixture.detectChanges();
      expect(
        errorMounted.el.querySelector('[data-testid="hooks-load-error"]')
      ).not.toBeNull();
    });
    const banner = errorMounted.el.querySelector(
      '[data-testid="hooks-load-error"]'
    );
    expect(banner?.getAttribute("role")).toBe("alert");
    expect(banner?.textContent).toContain("network down");
    button(errorMounted.el, "hooks-retry").click();
    await vi.waitFor(() => {
      errorMounted.fixture.detectChanges();
      expect(
        errorMounted.el.querySelector('[data-testid="hooks-load-error"]')
      ).toBeNull();
      expect(errorMounted.el.querySelector('[data-testid="hooks-form"]')).not.toBeNull();
    });
  });
});
