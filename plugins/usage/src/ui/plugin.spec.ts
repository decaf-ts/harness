/**
 * @module harness-usage/ui/plugin.spec
 * @summary A budget alert shows a toast while the usage plugin is on, and none while it is off.
 */
import { EnvironmentInjector, createEnvironmentInjector, runInInjectionContext } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { provideRouter } from "@angular/router";
import { I18nParser, getNgxToast } from "@decaf-ts/for-angular";
import { NOTICE_UPDATES, type HarnessNotice } from "@decaf-ts/harness/shared";
import { HARNESS_UI_API_BASE } from "@decaf-ts/harness-core/ui/common";
import {
  DcfHarnessNoticesService,
  HARNESS_UPDATES,
  NOTICE_DEBOUNCE_MS,
} from "@decaf-ts/harness-core/ui/shell";
import { TranslateParser, TranslateService, provideTranslateService } from "@ngx-translate/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import en from "./i18n/en.json";
import { UsagePlugin } from "./plugin";

interface EntryCall {
  readonly name: string;
  readonly id: string;
  readonly changed: (data?: unknown) => void;
}

function fakeEntry() {
  const calls: EntryCall[] = [];
  const updates = {
    observe: vi.fn((name: string, id: string, changed: (data?: unknown) => void): (() => void) => {
      calls.push({ name, id, changed });
      return () => undefined;
    }),
  };
  return { calls, updates };
}

describe("UsagePlugin budget alerts", () => {
  let entry: ReturnType<typeof fakeEntry>;
  let warn: ReturnType<typeof vi.spyOn>;
  let error: ReturnType<typeof vi.spyOn>;

  beforeEach(async () => {
    vi.useFakeTimers();
    entry = fakeEntry();
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: unknown) => {
        const url = String(input);
        if (url.endsWith("/plugins")) return new Response(JSON.stringify([]), { status: 200 });
        if (url.endsWith("/plugins/ui-contributions")) {
          return new Response(JSON.stringify({ settings: [] }), { status: 200 });
        }
        return new Response(JSON.stringify({}), { status: 404 });
      })
    );
    TestBed.configureTestingModule({
      providers: [
        DcfHarnessNoticesService,
        provideRouter([]),
        provideTranslateService({ parser: { provide: TranslateParser, useClass: I18nParser } }),
        { provide: HARNESS_UI_API_BASE, useValue: "http://api" },
        { provide: HARNESS_UPDATES, useValue: entry.updates },
      ],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation("en", { harness: { ai: { usage: en.harness.ai.usage } } });
    translate.use("en");
    await vi.advanceTimersByTimeAsync(0);
    warn = vi.spyOn(getNgxToast(), "warn").mockResolvedValue("timeout" as never);
    error = vi.spyOn(getNgxToast(), "error").mockResolvedValue("timeout" as never);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    TestBed.resetTestingModule();
  });

  const notice = (extra: Partial<Extract<HarnessNotice, { type: "budget" }>> = {}): HarnessNotice => ({
    type: "budget",
    scope: "company",
    name: "",
    limit: "limit",
    state: "warning",
    ask: false,
    ...extra,
  });

  it("an alert is a toast, and none while the plugin is off", async () => {
    const notices = TestBed.inject(DcfHarnessNoticesService);
    notices.start();
    expect(entry.updates.observe).toHaveBeenCalledWith(NOTICE_UPDATES, "all", expect.any(Function));
    const changed = entry.calls[0].changed;
    const injector = createEnvironmentInjector([], TestBed.inject(EnvironmentInjector));
    runInInjectionContext(injector, () => new UsagePlugin().start());

    changed(notice());
    await vi.advanceTimersByTimeAsync(NOTICE_DEBOUNCE_MS);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenLastCalledWith("All projects: the budget is near its limit.");
    expect(error).not.toHaveBeenCalled();

    changed(notice({ scope: "project", name: "Alpha", state: "hard-stop" }));
    await vi.advanceTimersByTimeAsync(NOTICE_DEBOUNCE_MS);
    expect(error).toHaveBeenCalledTimes(1);
    expect(error).toHaveBeenLastCalledWith("Alpha: the budget was reached. New calls stop.");

    changed(notice({ scope: "project", name: "Alpha", state: "hard-stop", ask: true }));
    await vi.advanceTimersByTimeAsync(NOTICE_DEBOUNCE_MS);
    expect(error).toHaveBeenCalledTimes(2);
    expect(error).toHaveBeenLastCalledWith("Alpha: the budget was reached. You are asked before each turn.");

    injector.destroy();
    changed(notice({ scope: "project", name: "Beta" }));
    await vi.advanceTimersByTimeAsync(NOTICE_DEBOUNCE_MS);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(error).toHaveBeenCalledTimes(2);
  });
});
