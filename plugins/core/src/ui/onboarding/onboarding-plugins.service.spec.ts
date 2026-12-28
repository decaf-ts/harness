import { signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { provideTranslateService } from "@ngx-translate/core";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { HarnessPreferencesService } from "../preferences/harness-preferences.service";
import { DcfHarnessNoticesService } from "../services/notices.service";
import type {
  HarnessPluginOnboardingView,
  HarnessPluginStatusView,
} from "../services/notices.service";
import { DcfHarnessOnboardingPluginsService } from "./onboarding-plugins.service";
import { OnboardingStepScope } from "./step-scope";

const text = (en: string, pt: string) => ({ en, pt });

const block = (
  over: Partial<HarnessPluginOnboardingView> = {}
): HarnessPluginOnboardingView => ({
  title: text("Name", "Nome"),
  ...over,
});

const status = (
  id: string,
  options: {
    enabled?: boolean;
    onboarding?: HarnessPluginOnboardingView;
  } = {}
): HarnessPluginStatusView => ({
  name: `@decaf-ts/harness-${id}`,
  id,
  version: "1.0.0",
  directory: `/tmp/${id}`,
  bundles: [],
  enabled: options.enabled === true,
  ...(options.onboarding ? { onboarding: options.onboarding } : {}),
});

describe("DcfHarnessOnboardingPluginsService", () => {
  let statuses: ReturnType<typeof signal<readonly HarnessPluginStatusView[]>>;
  let general: ReturnType<typeof signal<Record<string, unknown>>>;
  let setPluginEnabled: ReturnType<typeof vi.fn>;
  let service: DcfHarnessOnboardingPluginsService;

  const start = (
    list: readonly HarnessPluginStatusView[],
    progress = ""
  ): void => {
    statuses = signal(list);
    general = signal({ onboarding: progress, language: "en" });
    setPluginEnabled = vi.fn();
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService(),
        OnboardingStepScope,
        { provide: DcfHarnessNoticesService, useValue: { statuses, ready: Promise.resolve(), setPluginEnabled } },
        { provide: HarnessPreferencesService, useValue: { general, loaded: Promise.resolve() } },
      ],
    });
    service = TestBed.inject(OnboardingStepScope).get(DcfHarnessOnboardingPluginsService);
  };

  beforeEach(() => {
    TestBed.resetTestingModule();
  });

  it("C13 lists what the manifests declare", () => {
    start([
      status("beta", { enabled: true, onboarding: block({ order: 20, title: text("Beta", "Beta") }) }),
      status("off-info", { enabled: false, onboarding: block({ order: 15 }) }),
      status("no-block", { enabled: true }),
      status("opt-b", { onboarding: block({ order: 20, optional: true, title: text("Opt B", "Opt B") }) }),
      status("alpha", { enabled: true, onboarding: block({ order: 10, title: text("Alpha", "Alpha") }) }),
      status("opt-a", { onboarding: block({ order: 10, optional: true, title: text("Opt A", "Opt A") }) }),
    ]);
    expect(service.information().map((row) => row.id)).toEqual(["alpha", "beta"]);
    expect(service.optional().map((row) => row.id)).toEqual(["opt-a", "opt-b"]);
    const all = [...service.information(), ...service.optional()];
    expect(all.some((row) => row.id === "no-block" || row.id === "off-info")).toBe(false);
  });

  it("C16 what the switches start with", () => {
    const list = [
      status("off-selected", { enabled: false, onboarding: block({ order: 10, optional: true, selected: true }) }),
      status("off-plain", { enabled: false, onboarding: block({ order: 20, optional: true }) }),
      status("on", { enabled: true, onboarding: block({ order: 30, optional: true }) }),
      status("off-selected-done", { enabled: false, onboarding: block({ order: 40, optional: true, selected: true }) }),
    ];
    const chosen = () => Object.fromEntries(service.optional().map((row) => [row.id, row.selected]));
    start(list);
    expect(chosen()).toEqual({
      "off-selected": true,
      "off-plain": false,
      on: true,
      "off-selected-done": true,
    });
    TestBed.resetTestingModule();
    start(list, "done");
    expect(chosen()).toEqual({
      "off-selected": false,
      "off-plain": false,
      on: true,
      "off-selected-done": false,
    });
  });

  it("C18 turns on only what differs, one at a time", async () => {
    const list = [
      status("on-keep", { enabled: true, onboarding: block({ order: 10, optional: true, selected: true }) }),
      status("off-to-on", { enabled: false, onboarding: block({ order: 20, optional: true, selected: true }) }),
      status("off-keep", { enabled: false, onboarding: block({ order: 30, optional: true }) }),
      status("on-to-off", { enabled: true, onboarding: block({ order: 40, optional: true }) }),
      status("off-to-on-2", { enabled: false, onboarding: block({ order: 50, optional: true, selected: true }) }),
    ];
    start(list);
    service.toggle("@decaf-ts/harness-on-to-off", false);
    const calls: Array<[string, boolean]> = [];
    const gates: Record<string, (value: HarnessPluginStatusView) => void> = {};
    setPluginEnabled.mockImplementation(
      (name: string, enabled: boolean) =>
        new Promise<HarnessPluginStatusView>((resolve) => {
          calls.push([name, enabled]);
          gates[name] = resolve;
        })
    );
    const done = service.complete();
    expect(calls).toEqual([["@decaf-ts/harness-off-to-on", true]]);
    expect(service.workingPlugin()?.name).toBe("@decaf-ts/harness-off-to-on");
    gates["@decaf-ts/harness-off-to-on"](status("off-to-on", { enabled: true }));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(calls).toEqual([
      ["@decaf-ts/harness-off-to-on", true],
      ["@decaf-ts/harness-on-to-off", false],
    ]);
    gates["@decaf-ts/harness-on-to-off"](status("on-to-off", { enabled: false }));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(calls).toEqual([
      ["@decaf-ts/harness-off-to-on", true],
      ["@decaf-ts/harness-on-to-off", false],
      ["@decaf-ts/harness-off-to-on-2", true],
    ]);
    gates["@decaf-ts/harness-off-to-on-2"](status("off-to-on-2", { enabled: true }));
    await expect(done).resolves.toBe(true);
    expect(service.workingPlugin()).toBeNull();
    expect(setPluginEnabled).toHaveBeenCalledTimes(3);
  });
});
