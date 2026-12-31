/**
 * @module app/start/start.service.spec
 * @summary The start owner: the splash leaves after the first route and the foreground warm reads,
 * at the time limit, or after a failure; a background read does not hold it; a plugin that is off
 * warms nothing; the desktop page sends `page_ready`.
 */
import { DOCUMENT } from "@angular/common";
import { TestBed } from "@angular/core/testing";
import { NavigationEnd, Router } from "@angular/router";
import { provideTranslateService } from "@ngx-translate/core";
import { Subject } from "rxjs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setActivePlugins } from "@decaf-ts/harness-core/ui/common";
import { HarnessPlugin, provideHarnessPlugins, type WarmRead } from "@decaf-ts/harness-core/ui/shell";
import { DcfHarnessStartService, SPLASH_ELEMENT_ID, START_WARM_LIMIT_MS } from "./start.service";

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

class WarmPlugin extends HarnessPlugin {
  readonly id = "warm";
  reads: readonly WarmRead[] = [];
  override warm(): readonly WarmRead[] {
    return this.reads;
  }
}

const flush = async (): Promise<void> => {
  await Promise.resolve();
  await Promise.resolve();
};

describe("start", () => {
  let events: Subject<unknown>;
  let plugin: WarmPlugin;

  function setup(active: string[] | null = ["warm"]): DcfHarnessStartService {
    events = new Subject<unknown>();
    plugin = new WarmPlugin();
    document.body.innerHTML = `<div id="${SPLASH_ELEMENT_ID}" role="status"></div>`;
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService(),
        { provide: DOCUMENT, useValue: document },
        { provide: Router, useValue: { events } },
        provideHarnessPlugins([plugin], true),
      ],
    });
    setActivePlugins(active);
    TestBed.tick();
    return TestBed.inject(DcfHarnessStartService);
  }

  const statusesAnswer = (enabled: boolean): Response =>
    ({
      ok: true,
      status: 200,
      text: async () =>
        JSON.stringify([
          {
            name: "@decaf-ts/harness-warm",
            id: "warm",
            enabled,
            version: "1.0.0",
            directory: "/plugins/warm",
            bundles: [],
          },
        ]),
    }) as unknown as Response;

  const splash = (): HTMLElement | null => document.getElementById(SPLASH_ELEMENT_ID);
  const routeEnded = (): void => events.next(new NavigationEnd(1, "/home", "/home"));

  beforeEach(() => {
    setActivePlugins(null);
    vi.useRealTimers();
  });

  afterEach(() => {
    setActivePlugins(null);
    vi.unstubAllGlobals();
    document.body.innerHTML = "";
    TestBed.resetTestingModule();
  });

  it("leaves after the first route and the warm reads", async () => {
    const service = setup();
    const gate = deferred<unknown>();
    const load = vi.fn(() => gate.promise);
    plugin.reads = [{ load }];
    service.start();
    expect(splash()).not.toBeNull();
    routeEnded();
    await flush();
    expect(load).toHaveBeenCalledTimes(1);
    expect(splash()).not.toBeNull();
    gate.resolve("ok");
    await vi.waitFor(() => expect(splash()).toBeNull());
  });

  it("leaves at the time limit", async () => {
    vi.useFakeTimers();
    const service = setup();
    plugin.reads = [{ load: () => new Promise<never>(() => undefined) }];
    service.start();
    routeEnded();
    await vi.advanceTimersByTimeAsync(START_WARM_LIMIT_MS - 1);
    expect(splash()).not.toBeNull();
    await vi.advanceTimersByTimeAsync(1);
    expect(splash()).toBeNull();
  });

  it("leaves after a failure", async () => {
    const service = setup();
    plugin.reads = [{ load: async () => Promise.reject(new Error("down")) }];
    service.start();
    routeEnded();
    await vi.waitFor(() => expect(splash()).toBeNull());
  });

  it("a background read does not hold it", async () => {
    const service = setup();
    const background = deferred<unknown>();
    const load = vi.fn(() => background.promise);
    plugin.reads = [{ load, background: true }];
    service.start();
    routeEnded();
    await flush();
    expect(load).toHaveBeenCalledTimes(1);
    expect(splash()).toBeNull();
  });

  it("a plugin that is off warms nothing", async () => {
    const service = setup([]);
    const load = vi.fn(async () => undefined);
    plugin.reads = [{ load }];
    service.start();
    routeEnded();
    await flush();
    expect(load).not.toHaveBeenCalled();
    expect(splash()).toBeNull();
  });

  it("a plugin the server reports as off warms nothing when the first route ends before the statuses", async () => {
    const statuses = deferred<Response>();
    const fetchMock = vi.fn(() => statuses.promise);
    vi.stubGlobal("fetch", fetchMock);
    const service = setup(null);
    const load = vi.fn(async () => "ok");
    plugin.reads = [{ load }];
    service.start();
    routeEnded();
    await flush();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(load).not.toHaveBeenCalled();
    expect(splash()).not.toBeNull();
    statuses.resolve(statusesAnswer(false));
    await vi.waitFor(() => expect(splash()).toBeNull());
    expect(load).not.toHaveBeenCalled();
  });

  it("warms a plugin the statuses report as on after the first route", async () => {
    const statuses = deferred<Response>();
    vi.stubGlobal("fetch", vi.fn(() => statuses.promise));
    const service = setup(null);
    const load = vi.fn(async () => "ok");
    plugin.reads = [{ load }];
    service.start();
    routeEnded();
    await flush();
    expect(load).not.toHaveBeenCalled();
    statuses.resolve(statusesAnswer(true));
    await vi.waitFor(() => expect(load).toHaveBeenCalledTimes(1));
    await vi.waitFor(() => expect(splash()).toBeNull());
  });

  it("leaves at the time limit when the statuses never answer", async () => {
    vi.useFakeTimers();
    vi.stubGlobal("fetch", vi.fn(() => new Promise<Response>(() => undefined)));
    const service = setup(null);
    const load = vi.fn(async () => "ok");
    plugin.reads = [{ load }];
    service.start();
    routeEnded();
    await flush();
    await vi.advanceTimersByTimeAsync(START_WARM_LIMIT_MS - 1);
    expect(splash()).not.toBeNull();
    await vi.advanceTimersByTimeAsync(1);
    expect(splash()).toBeNull();
    expect(load).not.toHaveBeenCalled();
  });

  it("tells the desktop shell that the page is ready", async () => {
    const invoke = vi.fn(async () => undefined);
    vi.stubGlobal("HARNESS_DESKTOP", true);
    vi.stubGlobal("__TAURI__", { core: { invoke } });
    const service = setup();
    service.start();
    routeEnded();
    await flush();
    expect(invoke).toHaveBeenCalledWith("page_ready");
    expect(splash()).toBeNull();
  });
});
