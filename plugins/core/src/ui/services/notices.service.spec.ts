/**
 * @module harness-core/ui/services/notices.spec
 * @summary The tab's shared plugin status and its single notice stream: shared reads, the one
 * connection while visible, reconnect with backoff, debounced notices, and the toggle.
 */
import { DOCUMENT } from "@angular/common";
import { TestBed } from "@angular/core/testing";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { isPluginActive, setActivePlugins } from "@harness/ui";
import { HARNESS_UI_API_BASE } from "@harness/ui";
import { HarnessError, type HarnessNotice } from "@decaf-ts/harness/shared";
import {
  DcfHarnessNoticesService,
  NOTICE_DEBOUNCE_MS,
  NOTICE_DEBOUNCE_MAX_MS,
  NOTICE_HIDE_DELAY_MS,
  NOTICE_RECONNECT_MIN_MS,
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

function fakeDocument(initial: "visible" | "hidden" = "visible") {
  let state = initial;
  const listeners = new Set<() => void>();
  const doc = {
    get visibilityState() {
      return state;
    },
    addEventListener: (type: string, listener: () => void) => {
      if (type === "visibilitychange") listeners.add(listener);
    },
    removeEventListener: (type: string, listener: () => void) => {
      if (type === "visibilitychange") listeners.delete(listener);
    },
  };
  return {
    doc,
    set(next: "visible" | "hidden") {
      state = next;
      for (const listener of [...listeners]) listener();
    },
  };
}

interface FetchHarness {
  readonly fetch: ReturnType<typeof vi.fn>;
  readonly requests: Array<{ url: string; method: string }>;
  readonly signals: AbortSignal[];
  readonly controllers: ReadableStreamDefaultController<Uint8Array>[];
  push(notice: unknown): void;
  closeLast(): void;
}

const ENCODER = new TextEncoder();

function createFetchHarness(handlers: {
  statuses: () => HarnessPluginStatusView[];
  sections?: () => unknown;
  onToggle?: (url: string, enabled: boolean) => HarnessPluginStatusView | undefined;
}): FetchHarness {
  const requests: Array<{ url: string; method: string }> = [];
  const signals: AbortSignal[] = [];
  const controllers: ReadableStreamDefaultController<Uint8Array>[] = [];
  const fetchMock = vi.fn(async (input: unknown, init?: RequestInit): Promise<Response> => {
    const url = String(input);
    const method = (init?.method ?? "GET").toUpperCase();
    requests.push({ url, method });
    if (url.includes("/notices/stream")) {
      const signal = init?.signal as AbortSignal | undefined;
      if (signal) signals.push(signal);
      const stream = new ReadableStream<Uint8Array>({
        start(controller) {
          controllers.push(controller);
          signal?.addEventListener("abort", () => {
            try {
              controller.error(new DOMException("aborted", "AbortError"));
            } catch {
              // already closed
            }
          });
        },
      });
      return new Response(stream, {
        status: 200,
        headers: { "content-type": "text/event-stream" },
      });
    }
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
  return {
    fetch: fetchMock,
    requests,
    signals,
    controllers,
    push(notice: unknown) {
      const controller = controllers.at(-1);
      if (!controller) throw new Error("notice stream is not open");
      controller.enqueue(
        ENCODER.encode(`event: notice\ndata: ${JSON.stringify(notice)}\n\n`)
      );
    },
    closeLast() {
      try {
        controllers.at(-1)?.close();
      } catch {
        // already closed
      }
    },
  };
}

function configure(document: unknown) {
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: [
      DcfHarnessNoticesService,
      { provide: DOCUMENT, useValue: document },
      { provide: HARNESS_UI_API_BASE, useValue: "http://api" },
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
  let visibility: ReturnType<typeof fakeDocument>;

  beforeEach(() => {
    vi.useFakeTimers();
    statuses = [status("git", true), status("browser", false)];
    sections = [];
    visibility = fakeDocument();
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
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    TestBed.resetTestingModule();
    setActivePlugins(null);
  });

  it("reads the statuses at start and publishes the enabled plugins", async () => {
    const service = configure(visibility.doc);
    await vi.advanceTimersByTimeAsync(0);
    await service.ready;
    expect(isPluginActive("git")).toBe(true);
    expect(isPluginActive("@decaf-ts/harness-git")).toBe(true);
    expect(isPluginActive("browser")).toBe(false);
    expect(isPluginActive(undefined)).toBe(true);
  });

  it("shares one read between concurrent callers", async () => {
    const service = configure(visibility.doc);
    await vi.advanceTimersByTimeAsync(0);
    const before = countOf(harness, "/plugins");
    const reads = await Promise.all([
      service.pluginStatuses(),
      service.pluginStatuses(),
      service.pluginStatuses(),
    ]);
    expect(reads).toHaveLength(3);
    expect(countOf(harness, "/plugins")).toBe(before + 1);
  });

  it("shares one settings sections read, keeps the last on failure and rejects the failed read", async () => {
    harness = createFetchHarness({
      statuses: () => statuses,
      sections: () => ({ settings: [{ pluginId: "git", id: "git.settings", title: "Git", enabled: true }] }),
    });
    const service = configure(visibility.doc);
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

  it("opens one stream for the whole tab, joins notices and reads once after them", async () => {
    const service = configure(visibility.doc);
    service.start();
    service.start();
    await vi.advanceTimersByTimeAsync(0);
    expect(harness.signals).toHaveLength(1);
    const statusReads = countOf(harness, "/plugins");
    const sectionReads = countOf(harness, "/plugins/ui-contributions");

    const seen: string[] = [];
    service.onNotice((notice) => seen.push(notice.type));
    harness.push({ type: "plugins" });
    harness.push({ type: "plugins" });
    harness.push({ type: "session-title", sessionId: "s1" });
    await vi.advanceTimersByTimeAsync(NOTICE_DEBOUNCE_MS - 1);
    expect(seen).toEqual([]);
    await vi.advanceTimersByTimeAsync(1);
    expect(seen).toEqual(["plugins", "session-title"]);
    expect(countOf(harness, "/plugins")).toBe(statusReads + 1);
    expect(countOf(harness, "/plugins/ui-contributions")).toBe(sectionReads + 1);
  });

  it("tells the listeners once of the many plugins notices that turning one plugin on sends", async () => {
    const service = configure(visibility.doc);
    const seen: HarnessNotice["type"][] = [];
    service.onNotice((notice) => seen.push(notice.type));
    service.start();
    await vi.advanceTimersByTimeAsync(0);
    for (let tool = 0; tool < 26; tool += 1) harness.push({ type: "plugins" });
    harness.push({ type: "session-removed", sessionId: "s1" });
    harness.push({ type: "session-removed", sessionId: "s2" });
    await vi.advanceTimersByTimeAsync(NOTICE_DEBOUNCE_MS);
    expect(seen).toEqual(["plugins", "session-removed", "session-removed"]);
  });

  it("closes the stream after hiding and reopens it reading once when visible again", async () => {
    const service = configure(visibility.doc);
    const connected = vi.fn();
    service.onConnected(connected);
    service.start();
    await vi.advanceTimersByTimeAsync(0);
    expect(harness.signals).toHaveLength(1);
    expect(harness.signals[0]?.aborted).toBe(false);

    visibility.set("hidden");
    await vi.advanceTimersByTimeAsync(NOTICE_HIDE_DELAY_MS - 1);
    expect(harness.signals[0]?.aborted).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(harness.signals[0]?.aborted).toBe(true);

    const statusReads = countOf(harness, "/plugins");
    const sectionReads = countOf(harness, "/plugins/ui-contributions");
    visibility.set("visible");
    await vi.advanceTimersByTimeAsync(0);
    expect(harness.signals).toHaveLength(2);
    // once on the first connection and once when the stream opened again
    expect(connected).toHaveBeenCalledTimes(2);
    expect(countOf(harness, "/plugins")).toBe(statusReads + 1);
    expect(countOf(harness, "/plugins/ui-contributions")).toBe(sectionReads + 1);
  });

  it("does not tell a listener that subscribes while the stream is open, and lets it ask", async () => {
    const service = configure(visibility.doc);
    service.start();
    await vi.advanceTimersByTimeAsync(0);
    expect(service.isStreamOpen()).toBe(true);
    const late = vi.fn();
    service.onConnected(late);
    expect(late).not.toHaveBeenCalled();
    visibility.set("hidden");
    await vi.advanceTimersByTimeAsync(NOTICE_HIDE_DELAY_MS);
    expect(service.isStreamOpen()).toBe(false);
  });

  it("resyncs only once the stream is really open, including the first connection", async () => {
    let release: (() => void) | undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const baseFetch = harness.fetch.getMockImplementation()!;
    harness.fetch.mockImplementation(async (input: unknown, init?: RequestInit) => {
      if (String(input).includes("/notices/stream")) {
        await gate;
      }
      return (baseFetch as (input: unknown, init?: RequestInit) => Promise<Response>)(input, init);
    });
    const service = configure(visibility.doc);
    const connected = vi.fn();
    service.onConnected(connected);
    service.start();
    await vi.advanceTimersByTimeAsync(0);
    expect(connected).not.toHaveBeenCalled();
    release?.();
    await vi.advanceTimersByTimeAsync(0);
    expect(connected).toHaveBeenCalledTimes(1);
  });

  it("delivers notices within the maximum wait even when more keep arriving", async () => {
    const service = configure(visibility.doc);
    service.start();
    await vi.advanceTimersByTimeAsync(0);
    const seen: string[] = [];
    service.onNotice((notice) => seen.push(notice.type));
    for (let index = 0; index < 6; index += 1) {
      harness.push({ type: "session-title", sessionId: `s${index}` });
      await vi.advanceTimersByTimeAsync(200);
    }
    expect(seen.length).toBeGreaterThan(0);
    expect(seen.length).toBeLessThanOrEqual(6);
    await vi.advanceTimersByTimeAsync(NOTICE_DEBOUNCE_MAX_MS);
    expect(seen).toHaveLength(6);
  });

  it("does not let a status read that started before a toggle undo it", async () => {
    const service = configure(visibility.doc);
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
    const service = configure(visibility.doc);
    service.start();
    await vi.advanceTimersByTimeAsync(0);
    const before = countOf(harness, "/plugins");
    harness.push({ type: "plugins" });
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
    const service = configure(visibility.doc);
    await vi.advanceTimersByTimeAsync(0);
    const error = await service.setPluginEnabled("git", false).catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(HarnessError);
    expect((error as HarnessError).message).toContain("Plugin git cannot be turned off here");
    expect((error as HarnessError).code).toBe(409);
  });

  it("reconnects a dropped stream with backoff and reads once", async () => {
    const service = configure(visibility.doc);
    const connected = vi.fn();
    service.onConnected(connected);
    service.start();
    await vi.advanceTimersByTimeAsync(0);
    expect(harness.signals).toHaveLength(1);

    harness.closeLast();
    await vi.advanceTimersByTimeAsync(NOTICE_RECONNECT_MIN_MS - 1);
    expect(harness.signals).toHaveLength(1);
    const statusReads = countOf(harness, "/plugins");
    await vi.advanceTimersByTimeAsync(1);
    expect(harness.signals).toHaveLength(2);
    // once on the first connection and once when the stream came back
    expect(connected).toHaveBeenCalledTimes(2);
    expect(countOf(harness, "/plugins")).toBe(statusReads + 1);

    // A stream that opened resets its backoff: the next drop waits the minimum again.
    harness.closeLast();
    await vi.advanceTimersByTimeAsync(NOTICE_RECONNECT_MIN_MS);
    expect(harness.signals).toHaveLength(3);
  });

  it("doubles the wait while the stream cannot be opened", async () => {
    harness = createFetchHarness({
      statuses: () => statuses,
      sections: () => ({ settings: [] }),
    });
    const baseFetch = harness.fetch.getMockImplementation()!;
    let streamAttempts = 0;
    harness.fetch.mockImplementation(async (input: unknown, init?: RequestInit) => {
      if (String(input).includes("/notices/stream")) {
        streamAttempts += 1;
        return new Response("down", { status: 500 });
      }
      return (baseFetch as (input: unknown, init?: RequestInit) => Promise<Response>)(input, init);
    });
    const service = configure(visibility.doc);
    service.start();
    await vi.advanceTimersByTimeAsync(0);
    expect(streamAttempts).toBe(1);
    await vi.advanceTimersByTimeAsync(NOTICE_RECONNECT_MIN_MS - 1);
    expect(streamAttempts).toBe(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(streamAttempts).toBe(2);
    // The second failure waits twice as long.
    await vi.advanceTimersByTimeAsync(NOTICE_RECONNECT_MIN_MS * 2 - 1);
    expect(streamAttempts).toBe(2);
    await vi.advanceTimersByTimeAsync(1);
    expect(streamAttempts).toBe(3);
  });

  it("updates the statuses at once after a toggle without another read", async () => {
    const service = configure(visibility.doc);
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
    const service = configure(visibility.doc);
    service.start();
    await vi.advanceTimersByTimeAsync(0);
    expect(isPluginActive("git")).toBe(true);
    // The agent toggled git off in the chat: the server sends a plugins notice and the next read says so.
    statuses = [status("git", false), status("browser", true)];
    harness.push({ type: "plugins" });
    await vi.advanceTimersByTimeAsync(NOTICE_DEBOUNCE_MS);
    await vi.advanceTimersByTimeAsync(0);
    expect(isPluginActive("git")).toBe(false);
    expect(isPluginActive("browser")).toBe(true);
    expect(service.statuses().find((row) => row.id === "git")?.enabled).toBe(false);
  });

  it("is one service instance with one stream for every consumer of the tab", async () => {
    configure(visibility.doc);
    const first = TestBed.inject(DcfHarnessNoticesService);
    const second = TestBed.inject(DcfHarnessNoticesService);
    expect(second).toBe(first);
    first.start();
    second.start();
    await vi.advanceTimersByTimeAsync(0);
    await second.pageEntered();
    expect(harness.signals).toHaveLength(1);
  });
});
