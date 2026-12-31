/**
 * @module harness-core/ui/services/notices.spec
 * @summary The tab's shared plugin status and its notices through the updates entry: shared reads,
 * joined pieces, a present-state signal that resyncs, the slow turn-off guard, the toggle, and the
 * real API client, notices and entry in one injector.
 */
import { DOCUMENT } from "@angular/common";
import { provideHttpClient } from "@angular/common/http";
import { provideHttpClientTesting } from "@angular/common/http/testing";
import { TestBed } from "@angular/core/testing";
import { TranslateService } from "@ngx-translate/core";
import { getNgxToast } from "@decaf-ts/for-angular";
import { of } from "rxjs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { isPluginActive, setActivePlugins } from "../plugin/plugin-activity";
import { HARNESS_UI_API_BASE, HARNESS_UI_API_TOKEN } from "../api/harness-api.service";
import { HarnessError, NOTICE_UPDATES, READ_ITEM, type HarnessNotice } from "@decaf-ts/harness/shared";
import {
  DcfHarnessConnectionService,
  HARNESS_READS,
  HARNESS_UPDATES,
  type HarnessUpdates,
} from "../connection/connection.service";
import { HarnessApiClient } from "../../../../../src/frontend/src/app/services/harness-api.client";
import { HARNESS_PREFERENCES_API } from "../preferences/harness-preferences-api";
import { HARNESS_PROVIDERS_API } from "../preferences/harness-providers-api";
import {
  DcfHarnessNoticesService,
  NOTICE_DEBOUNCE_MS,
  NOTICE_DEBOUNCE_MAX_MS,
  applyPluginStatuses,
  type HarnessPluginStatusView,
} from "./notices.service";

function status(id: string, enabled: boolean): HarnessPluginStatusView {
  return {
    id,
    name: `@decaf-ts/harness-${id}`,
    version: "0.1.0",
    directory: `/plugins/${id}`,
    bundles: [],
    enabled,
  };
}

interface EntryCall {
  readonly name: string;
  readonly id: string;
  readonly changed: (data?: unknown) => void;
  stopped: boolean;
}

function fakeEntry() {
  const calls: EntryCall[] = [];
  const updates = {
    observe: vi.fn((name: string, id: string, changed: (data?: unknown) => void): (() => void) => {
      const call: EntryCall = { name, id, changed, stopped: false };
      calls.push(call);
      return () => void (call.stopped = true);
    }),
  };
  return { calls, updates };
}

interface FetchHarness {
  readonly fetch: ReturnType<typeof vi.fn>;
  readonly requests: Array<{ url: string; method: string }>;
}

function createFetchHarness(handlers: {
  statuses: () => HarnessPluginStatusView[];
  sections?: () => unknown;
  onToggle?: (url: string, enabled: boolean) => HarnessPluginStatusView | undefined;
}): FetchHarness {
  const requests: Array<{ url: string; method: string }> = [];
  const fetchMock = vi.fn(async (input: unknown, init?: RequestInit): Promise<Response> => {
    const url = String(input);
    const method = (init?.method ?? "GET").toUpperCase();
    requests.push({ url, method });
    if (/\/plugins\/[^/]+\/(enable|disable)$/.test(url) && method === "POST") {
      const enabled = url.endsWith("/enable");
      const status = handlers.onToggle?.(url, enabled);
      return new Response(JSON.stringify(status ?? {}), {
        status: 201,
        headers: { "content-type": "application/json" },
      });
    }
    if (url.endsWith("/plugins/ui-contributions")) {
      return new Response(JSON.stringify(handlers.sections?.() ?? { settings: [] }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    }
    if (url.endsWith("/plugins")) {
      return new Response(JSON.stringify(handlers.statuses()), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    }
    return new Response(JSON.stringify({ message: "not found" }), { status: 404 });
  });
  vi.stubGlobal("fetch", fetchMock);
  return { fetch: fetchMock, requests };
}

function configure(entry: ReturnType<typeof fakeEntry>, extra: unknown[] = []) {
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: [
      DcfHarnessNoticesService,
      { provide: HARNESS_UI_API_BASE, useValue: "http://api" },
      { provide: HARNESS_UPDATES, useValue: entry.updates },
      ...(extra as never[]),
    ],
  });
  return TestBed.inject(DcfHarnessNoticesService);
}

const countOf = (harness: FetchHarness, part: string) =>
  harness.requests.filter((entry) => entry.url.endsWith(part)).length;

describe("DcfHarnessNoticesService", () => {
  let harness: FetchHarness;
  let statuses: HarnessPluginStatusView[];
  let sections: unknown[];
  let entry: ReturnType<typeof fakeEntry>;

  beforeEach(() => {
    vi.useFakeTimers();
    statuses = [status("git", true), status("browser", false)];
    sections = [];
    applyPluginStatuses([]);
    setActivePlugins(null);
    harness = createFetchHarness({
      statuses: () => statuses.map((row) => ({ ...row })),
      sections: () => ({ settings: sections }),
      onToggle: (url, enabled) => {
        const id = decodeURIComponent(/\/plugins\/([^/]+)\//.exec(url)?.[1] ?? "");
        const current = statuses.find((row) => row.name === id || row.id === id);
        return current ? { ...current, enabled } : undefined;
      },
    });
    entry = fakeEntry();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    TestBed.resetTestingModule();
    setActivePlugins(null);
  });

  it("reads the statuses at start and publishes the enabled plugins", async () => {
    const service = configure(entry);
    await vi.advanceTimersByTimeAsync(0);
    await service.ready;
    expect(isPluginActive("git")).toBe(true);
    expect(isPluginActive("@decaf-ts/harness-git")).toBe(true);
    expect(isPluginActive("browser")).toBe(false);
    expect(isPluginActive(undefined)).toBe(true);
  });

  it("shares one read between concurrent callers", async () => {
    const service = configure(entry);
    await vi.advanceTimersByTimeAsync(0);
    TestBed.inject(HARNESS_READS).drop(READ_ITEM.Plugins);
    const before = countOf(harness, "/plugins");
    const reads = await Promise.all([
      service.pluginStatuses(),
      service.pluginStatuses(),
      service.pluginStatuses(),
    ]);
    expect(reads).toHaveLength(3);
    expect(countOf(harness, "/plugins")).toBe(before + 1);
  });

  it("answers a held status read with no request until it is dropped", async () => {
    const service = configure(entry);
    await vi.advanceTimersByTimeAsync(0);
    const before = countOf(harness, "/plugins");
    await service.pluginStatuses();
    await service.pluginStatuses();
    expect(countOf(harness, "/plugins")).toBe(before);
    TestBed.inject(HARNESS_READS).drop(READ_ITEM.Plugins);
    await service.pluginStatuses();
    expect(countOf(harness, "/plugins")).toBe(before + 1);
  });

  it("shares one settings sections read, keeps the last on failure and rejects the failed read", async () => {
    harness = createFetchHarness({
      statuses: () => statuses,
      sections: () => ({ settings: [{ pluginId: "git", id: "git.settings", title: "Git", enabled: true }] }),
    });
    const service = configure(entry);
    await vi.advanceTimersByTimeAsync(0);
    await Promise.all([service.readSettingsSections(), service.readSettingsSections()]);
    expect(countOf(harness, "/plugins/ui-contributions")).toBe(1);
    expect(service.settingsSections()).toHaveLength(1);

    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("down", { status: 500 }))
    );
    await expect(service.readSettingsSections()).rejects.toThrow();
    expect(service.settingsSections()).toHaveLength(1);
  });

  it("observes the notices item once, joins pieces and reads once after them", async () => {
    const service = configure(entry);
    service.start();
    service.start();
    expect(entry.updates.observe).toHaveBeenCalledTimes(1);
    expect(entry.updates.observe).toHaveBeenCalledWith(NOTICE_UPDATES, "all", expect.any(Function));
    const changed = entry.calls[0].changed;
    const statusReads = countOf(harness, "/plugins");
    const sectionReads = countOf(harness, "/plugins/ui-contributions");

    const seen: string[] = [];
    service.onNotice((notice) => seen.push(notice.type));
    changed({ type: "plugins" });
    changed({ type: "plugins" });
    changed({ type: "session-title", sessionId: "s1" });
    await vi.advanceTimersByTimeAsync(NOTICE_DEBOUNCE_MS - 1);
    expect(seen).toEqual([]);
    await vi.advanceTimersByTimeAsync(1);
    expect(seen).toEqual(["plugins", "session-title"]);
    expect(countOf(harness, "/plugins")).toBe(statusReads + 1);
    expect(countOf(harness, "/plugins/ui-contributions")).toBe(sectionReads + 1);
  });

  it("tells the listeners once of the many plugins notices that turning one plugin on sends", async () => {
    const service = configure(entry);
    service.start();
    const changed = entry.calls[0].changed;
    const seen: HarnessNotice["type"][] = [];
    service.onNotice((notice) => seen.push(notice.type));
    for (let tool = 0; tool < 26; tool += 1) changed({ type: "plugins" });
    changed({ type: "session-removed", sessionId: "s1" });
    changed({ type: "session-removed", sessionId: "s2" });
    await vi.advanceTimersByTimeAsync(NOTICE_DEBOUNCE_MS);
    expect(seen).toEqual(["plugins", "session-removed", "session-removed"]);
  });

  it("does not lose a notice that arrives while a burst is being told", async () => {
    const service = configure(entry);
    service.start();
    const changed = entry.calls[0].changed;
    const seen: string[] = [];
    let pushed = false;
    service.onNotice((notice) => {
      seen.push(notice.type);
      if (!pushed) {
        pushed = true;
        changed({ type: "session-removed", sessionId: "during" });
      }
    });
    changed({ type: "plugins" });
    await vi.advanceTimersByTimeAsync(NOTICE_DEBOUNCE_MS);
    expect(seen).toEqual(["plugins"]);
    await vi.advanceTimersByTimeAsync(NOTICE_DEBOUNCE_MS);
    expect(seen).toEqual(["plugins", "session-removed"]);
  });

  it("reads once and tells the connected listeners when the entry says the present state is to be read; several close together make one read", async () => {
    const service = configure(entry);
    await vi.advanceTimersByTimeAsync(0);
    const connected = vi.fn();
    service.onConnected(connected);
    service.start();
    const changed = entry.calls[0].changed;
    const statusReads = countOf(harness, "/plugins");
    const sectionReads = countOf(harness, "/plugins/ui-contributions");
    changed();
    changed(undefined);
    changed(undefined);
    expect(connected).toHaveBeenCalledTimes(3);
    await vi.advanceTimersByTimeAsync(0);
    expect(countOf(harness, "/plugins")).toBe(statusReads + 1);
    expect(countOf(harness, "/plugins/ui-contributions")).toBe(sectionReads + 1);
  });

  it("does not tell a listener that subscribes later of what already happened, and lets it ask", async () => {
    const service = configure(entry);
    service.start();
    const changed = entry.calls[0].changed;
    changed(undefined);
    const late = vi.fn();
    service.onConnected(late);
    expect(late).not.toHaveBeenCalled();
    changed(undefined);
    expect(late).toHaveBeenCalledTimes(1);
  });

  it("delivers notices within the maximum wait even when more keep arriving", async () => {
    const service = configure(entry);
    service.start();
    const changed = entry.calls[0].changed;
    const seen: string[] = [];
    service.onNotice((notice) => seen.push(notice.type));
    for (let index = 0; index < 6; index += 1) {
      changed({ type: "session-title", sessionId: `s${index}` });
      await vi.advanceTimersByTimeAsync(200);
    }
    expect(seen.length).toBeGreaterThan(0);
    expect(seen.length).toBeLessThanOrEqual(6);
    await vi.advanceTimersByTimeAsync(NOTICE_DEBOUNCE_MAX_MS);
    expect(seen).toHaveLength(6);
  });

  it("does not let a status read that started before a toggle undo it", async () => {
    const service = configure(entry);
    await vi.advanceTimersByTimeAsync(0);
    await service.ready;
    let releaseRead: ((response: Response) => void) | undefined;
    const baseFetch = harness.fetch.getMockImplementation()!;
    harness.fetch.mockImplementation((input: unknown, init?: RequestInit) => {
      const url = String(input);
      if (url.endsWith("/plugins") && (init?.method ?? "GET") === "GET" && releaseRead === undefined) {
        return new Promise<Response>((resolve) => {
          releaseRead = resolve;
        });
      }
      return (baseFetch as (input: unknown, init?: RequestInit) => Promise<Response>)(input, init);
    });
    const staleRead = service.pluginStatuses();
    await vi.advanceTimersByTimeAsync(0);
    statuses = [status("git", false), status("browser", false)];
    await service.setPluginEnabled("@decaf-ts/harness-git", false);
    expect(service.statuses().find((row) => row.id === "git")?.enabled).toBe(false);
    releaseRead?.(
      new Response(JSON.stringify([status("git", true), status("browser", false)]), {
        status: 200,
        headers: { "content-type": "application/json" },
      })
    );
    await staleRead;
    expect(service.statuses().find((row) => row.id === "git")?.enabled).toBe(false);
    expect(isPluginActive("git")).toBe(false);
  });

  it("reads once more when a plugins notice answers the same statuses during a slow turn-off", async () => {
    const service = configure(entry);
    service.start();
    const changed = entry.calls[0].changed;
    await vi.advanceTimersByTimeAsync(0);
    const before = countOf(harness, "/plugins");
    changed({ type: "plugins" });
    await vi.advanceTimersByTimeAsync(NOTICE_DEBOUNCE_MS);
    expect(countOf(harness, "/plugins")).toBe(before + 1);
    // Still on in the server answer, as during unwinding; the reread sees the committed off state.
    statuses = [status("git", false), status("browser", false)];
    await vi.advanceTimersByTimeAsync(NOTICE_DEBOUNCE_MS);
    expect(countOf(harness, "/plugins")).toBe(before + 2);
    expect(service.statuses().find((row) => row.id === "git")?.enabled).toBe(false);
    expect(isPluginActive("git")).toBe(false);
  });

  it("surfaces the server reason of a refused toggle", async () => {
    const baseFetch = harness.fetch.getMockImplementation()!;
    harness.fetch.mockImplementation(async (input: unknown, init?: RequestInit) => {
      if (String(input).includes("/plugins/") && (init?.method ?? "GET") === "POST") {
        return new Response(JSON.stringify({ message: "Plugin git cannot be turned off here" }), {
          status: 409,
          headers: { "content-type": "application/json" },
        });
      }
      return (baseFetch as (input: unknown, init?: RequestInit) => Promise<Response>)(input, init);
    });
    const service = configure(entry);
    await vi.advanceTimersByTimeAsync(0);
    const error = await service.setPluginEnabled("git", false).catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(HarnessError);
    expect((error as HarnessError).message).toContain("Plugin git cannot be turned off here");
    expect((error as HarnessError).code).toBe(409);
  });

  it("does not turn an empty answer into the position asked for", async () => {
    const service = configure(entry);
    await vi.advanceTimersByTimeAsync(0);
    const before = service.statuses();
    const error = await service.setPluginEnabled("unknown", true).catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(HarnessError);
    expect(service.statuses()).toEqual(before);
    expect(isPluginActive("unknown")).toBe(false);
  });

  it("updates the statuses at once after a toggle without another read", async () => {
    const service = configure(entry);
    await vi.advanceTimersByTimeAsync(0);
    const before = countOf(harness, "/plugins");
    const updated = await service.setPluginEnabled("@decaf-ts/harness-browser", true);
    expect(updated.enabled).toBe(true);
    expect(isPluginActive("browser")).toBe(true);
    expect(service.statuses().find((row) => row.id === "browser")?.enabled).toBe(true);
    expect(countOf(harness, "/plugins")).toBe(before);
    expect(
      harness.requests.some(
        (entry) =>
          entry.method === "POST" &&
          entry.url.includes("/plugins/") &&
          entry.url.endsWith("/enable")
      )
    ).toBe(true);
  });

  it("updates plugins turned off by the agent without changing page", async () => {
    const service = configure(entry);
    service.start();
    const changed = entry.calls[0].changed;
    await vi.advanceTimersByTimeAsync(0);
    expect(isPluginActive("git")).toBe(true);
    // The agent toggled git off in the chat: the server sends a plugins notice and the next read says so.
    statuses = [status("git", false), status("browser", true)];
    changed({ type: "plugins" });
    await vi.advanceTimersByTimeAsync(NOTICE_DEBOUNCE_MS);
    await vi.advanceTimersByTimeAsync(0);
    expect(isPluginActive("git")).toBe(false);
    expect(isPluginActive("browser")).toBe(true);
    expect(service.statuses().find((row) => row.id === "git")?.enabled).toBe(false);
  });

  it("is one service instance with one observation for every consumer of the tab", async () => {
    configure(entry);
    const first = TestBed.inject(DcfHarnessNoticesService);
    const second = TestBed.inject(DcfHarnessNoticesService);
    expect(second).toBe(first);
    first.start();
    second.start();
    expect(entry.updates.observe).toHaveBeenCalledTimes(1);
    expect(entry.updates.observe).toHaveBeenCalledWith(NOTICE_UPDATES, "all", expect.any(Function));
    await second.pageEntered();
  });

  it("C24 the real HarnessApiClient, the notices and the entry in one injector make no circle, and start() observes Notice once", async () => {
    TestBed.resetTestingModule();
    const tab = Object.assign(new EventTarget(), { visibilityState: "visible", hidden: false });
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: unknown) => {
        const url = String(input);
        if (url.endsWith("/plugins/ui-contributions")) {
          return new Response(JSON.stringify({ settings: [] }), {
            status: 200,
            headers: { "content-type": "application/json" },
          });
        }
        const body = url.endsWith("/plugins") ? [] : {};
        return new Response(JSON.stringify(body), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      })
    );
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: DOCUMENT, useValue: tab },
        { provide: HARNESS_UI_API_BASE, useValue: "http://api" },
        { provide: HARNESS_UI_API_TOKEN, useValue: () => undefined },
        { provide: HARNESS_PREFERENCES_API, useExisting: HarnessApiClient },
        { provide: HARNESS_PROVIDERS_API, useValue: { providerDefault: async () => null } },
        HarnessApiClient,
        DcfHarnessNoticesService,
      ],
    });
    const notices = TestBed.inject(DcfHarnessNoticesService);
    const updates = TestBed.inject<HarnessUpdates>(HARNESS_UPDATES);
    const observe = vi.spyOn(updates, "observe");
    notices.start();
    expect(observe).toHaveBeenCalledTimes(1);
    expect(observe).toHaveBeenCalledWith(NOTICE_UPDATES, "all", expect.any(Function));
    expect(TestBed.inject(DcfHarnessConnectionService)).toBeInstanceOf(DcfHarnessConnectionService);
  });
  it("asks the isolation check only in the desktop page", async () => {
    const calls: string[] = [];
    const desktopFetch = vi.fn(async (input: unknown) => {
      const url = String(input);
      calls.push(url);
      if (url.endsWith("/desktop/isolation")) return new Response(JSON.stringify({ isolated: false }));
      if (url.endsWith("/plugins")) return new Response(JSON.stringify([]));
      return new Response(JSON.stringify({ settings: [] }));
    });
    vi.stubGlobal("fetch", desktopFetch);
    const warn = vi.spyOn(getNgxToast(), "warn").mockResolvedValue("timeout" as never);
    const service = configure(entry);
    service.start();
    await vi.advanceTimersByTimeAsync(0);
    await Promise.resolve();
    expect(calls.some((url) => url.endsWith("/desktop/isolation"))).toBe(false);
    expect(warn).not.toHaveBeenCalled();
  });

  it("shows the isolation notice in the desktop page when commands cannot be isolated", async () => {
    vi.stubGlobal("HARNESS_DESKTOP", true);
    const calls: string[] = [];
    const desktopFetch = vi.fn(async (input: unknown) => {
      const url = String(input);
      calls.push(url);
      if (url.endsWith("/desktop/isolation")) return new Response(JSON.stringify({ isolated: false }));
      if (url.endsWith("/plugins")) return new Response(JSON.stringify([]));
      return new Response(JSON.stringify({ settings: [] }));
    });
    vi.stubGlobal("fetch", desktopFetch);
    const translate = {
      get: vi.fn((key: string) => of(`translated:${key}`)),
    };
    const warn = vi.spyOn(getNgxToast(), "warn").mockResolvedValue("timeout" as never);
    const service = configure(entry, [{ provide: TranslateService, useValue: translate }]);
    service.start();
    await vi.advanceTimersByTimeAsync(0);
    await Promise.resolve();
    await Promise.resolve();
    expect(calls.filter((url) => url.endsWith("/desktop/isolation"))).toHaveLength(1);
    expect(translate.get).toHaveBeenCalledWith("desktop.isolation.refused");
    expect(warn).toHaveBeenCalledWith("translated:desktop.isolation.refused");
  });

  it("shows no notice when the server answers that commands are isolated", async () => {
    vi.stubGlobal("HARNESS_DESKTOP", true);
    const desktopFetch = vi.fn(async (input: unknown) => {
      const url = String(input);
      if (url.endsWith("/desktop/isolation")) return new Response(JSON.stringify({ isolated: true }));
      if (url.endsWith("/plugins")) return new Response(JSON.stringify([]));
      return new Response(JSON.stringify({ settings: [] }));
    });
    vi.stubGlobal("fetch", desktopFetch);
    const warn = vi.spyOn(getNgxToast(), "warn").mockResolvedValue("timeout" as never);
    const service = configure(entry);
    service.start();
    await vi.advanceTimersByTimeAsync(0);
    await Promise.resolve();
    expect(desktopFetch).toHaveBeenCalledWith(
      expect.stringContaining("/desktop/isolation"),
      expect.anything()
    );
    expect(warn).not.toHaveBeenCalled();
  });
});
