import "@angular/compiler";
import "reflect-metadata";
import type { PluginUiModuleLoader } from "../../../../src/client/app/plugins/plugin-module-loader";
import type { PanelContribution } from "@decaf-ts/ui-decorators/plugin";
import {
  STATIC_MODULE,
  StaticWidget,
  createApi,
  createFakeDocument,
  createLoader,
  createRegistry,
  createSseFetch,
} from "./support";

const scope = globalThis as unknown as Record<string, unknown>;

function panel(
  id: string,
  slot: string,
  extra: Partial<PanelContribution> = {},
): PanelContribution {
  return { kind: "panel", id, slot, pluginId: "p1", ...extra };
}

function catalog(revision: number, panels: PanelContribution[] = []) {
  return {
    catalogRevision: revision,
    panels,
    pages: [],
    flow: [],
    theme: [],
    locales: [],
  };
}

async function flush(turns = 6): Promise<void> {
  for (let index = 0; index < turns; index += 1) {
    await Promise.resolve();
  }
}

async function tick(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 0));
}

function fakeLoader() {
  const loader = {
    load: jest.fn(async () => undefined),
    unload: jest.fn(),
    resolve: jest.fn(() => undefined),
    isLoading: jest.fn(() => false),
    failure: jest.fn(() => undefined),
    dispose: jest.fn(),
  };
  return loader as unknown as PluginUiModuleLoader & typeof loader;
}

describe("ContributionRegistry", () => {
  let restoreFetch: () => void;
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    scope["HARNESS_API_BASE_URL"] = "http://harness.test";
    restoreFetch = () => {
      (globalThis as unknown as { fetch: typeof fetch }).fetch = originalFetch;
    };
  });

  afterEach(() => {
    restoreFetch();
    delete scope["HARNESS_API_BASE_URL"];
    delete scope["HARNESS_PLUGIN_UI_DYNAMIC"];
    delete scope["HARNESS_PLUGIN_UI_BASE"];
    delete scope["document"];
  });

  it("applies the initial catalog and matches dotted slot descendants", async () => {
    const harness = createSseFetch({
      catalogs: [
        catalog(1, [
          panel("plain", "sidebar"),
          panel("nested", "sidebar.right.pane"),
          panel("overlay", "desktop.overlay", { pluginId: "p2" }),
        ]),
      ],
    });
    (globalThis as unknown as { fetch: typeof fetch }).fetch = harness.fetch;

    const registry = createRegistry(createApi(), createLoader());
    await registry.start();

    expect(registry.catalogRevision()).toBe(1);
    expect(registry.catalog().panels).toHaveLength(3);
    expect(registry.panelsForSlot("sidebar").map((item) => item.contribution.id)).toEqual([
      "nested",
      "plain",
    ]);
    expect(
      registry.panelsForSlot("desktop.overlay").map((item) => item.contribution.id),
    ).toEqual(["overlay"]);
    // No unknown-root outlet can mount any of these contributions.
    expect(registry.panelsForSlot("dock")).toEqual([]);

    registry.dispose();
    harness.closeSse();
  });

  it("leaves the catalog unchanged on a 304 revalidation", async () => {
    const harness = createSseFetch({
      catalogs: [catalog(2, [panel("kept", "dock")]), null],
    });
    (globalThis as unknown as { fetch: typeof fetch }).fetch = harness.fetch;

    const registry = createRegistry(createApi(), createLoader());
    await registry.start();
    const applied = registry.catalog();
    expect(registry.catalogRevision()).toBe(2);

    await registry.refresh("revalidate");

    expect(registry.catalog()).toBe(applied);
    expect(registry.catalogRevision()).toBe(2);
    expect(registry.catalog().panels).toHaveLength(1);
    expect(harness.requests.some((url) => url.includes("?rev=2"))).toBe(true);

    registry.dispose();
    harness.closeSse();
  });

  it("revalidates on a higher catalog revision frame but ignores equal/lower", async () => {
    const harness = createSseFetch({
      catalogs: [
        catalog(1, [panel("old", "sidebar")]),
        catalog(2, [panel("new", "sidebar")]),
      ],
    });
    (globalThis as unknown as { fetch: typeof fetch }).fetch = harness.fetch;

    const registry = createRegistry(createApi(), createLoader());
    await registry.start();
    expect(registry.catalogRevision()).toBe(1);

    harness.pushSse('id: 7\nevent: plugin.catalog\ndata: {"rev":2}\n\n');
    await flush();
    await tick();

    expect(registry.catalogRevision()).toBe(2);
    expect(registry.catalog().panels.map((entry) => entry.id)).toEqual(["new"]);
    expect(harness.catalogRequestCount()).toBe(2);
    const catalogRequests = harness.requests.filter((url) =>
      url.includes("/plugins/ui-contributions"),
    );
    expect(catalogRequests[0]).not.toContain("?rev=");
    expect(catalogRequests[1]).toContain("?rev=1");

    const requestsAfterUpgrade = harness.catalogRequestCount();
    harness.pushSse('event: plugin.catalog\ndata: {"rev":2}\n\n');
    harness.pushSse('event: plugin.catalog\ndata: {"rev":1}\n\n');
    await flush();
    await tick();

    expect(harness.catalogRequestCount()).toBe(requestsAfterUpgrade);

    registry.dispose();
    harness.closeSse();
  });

  it("ignores frames on other channels", async () => {
    const harness = createSseFetch({
      catalogs: [catalog(1, [panel("one", "sidebar")])],
    });
    (globalThis as unknown as { fetch: typeof fetch }).fetch = harness.fetch;

    const registry = createRegistry(createApi(), createLoader());
    await registry.start();

    harness.pushSse('event: session/event\ndata: {"rev":9}\n\n');
    await flush();
    await tick();

    expect(harness.catalogRequestCount()).toBe(1);
    expect(registry.catalogRevision()).toBe(1);

    registry.dispose();
    harness.closeSse();
  });

  it("prunes removed plugin panels and unloads their modules", async () => {
    const harness = createSseFetch({
      catalogs: [
        catalog(1, [panel("persisted", "sidebar", { pluginId: "p1" })]),
        catalog(2, [panel("other", "dock", { pluginId: "p2" })]),
      ],
    });
    (globalThis as unknown as { fetch: typeof fetch }).fetch = harness.fetch;

    const loader = fakeLoader();
    const registry = createRegistry(createApi(), loader);
    await registry.start();
    expect(loader.load).toHaveBeenCalledWith("p1", 1);
    expect(registry.panelsForSlot("sidebar")).toHaveLength(1);

    await registry.refresh("catalog-frame");

    expect(loader.unload).toHaveBeenCalledWith("p1");
    expect(registry.catalogRevision()).toBe(2);
    expect(registry.panelsForSlot("sidebar")).toEqual([]);
    expect(registry.panelsForSlot("dock")).toHaveLength(1);

    registry.dispose();
    harness.closeSse();
  });

  it("resolves a contribution to a statically registered module component", async () => {
    const harness = createSseFetch({
      catalogs: [
        catalog(1, [panel("widget", "sidebar", { component: "StaticWidget" })]),
      ],
    });
    (globalThis as unknown as { fetch: typeof fetch }).fetch = harness.fetch;

    const loader = createLoader();
    loader.registerStatic("p1", STATIC_MODULE);
    const registry = createRegistry(createApi(), loader);
    await registry.start();

    const [resolved] = registry.panelsForSlot("sidebar");
    expect(resolved.state).toBe("ready");
    expect(resolved.component).toBe(StaticWidget);

    registry.dispose();
    harness.closeSse();
  });

  it("marks a contribution unavailable when its module failed to load", async () => {
    const harness = createSseFetch({
      catalogs: [
        catalog(1, [panel("widget", "sidebar", { component: "Widget" })]),
      ],
    });
    (globalThis as unknown as { fetch: typeof fetch }).fetch = harness.fetch;

    const loader = createLoader();
    const registry = createRegistry(createApi(), loader);
    await registry.start();

    const [resolved] = registry.panelsForSlot("sidebar");
    expect(resolved.state).toBe("unavailable");
    expect(resolved.component).toBeUndefined();
    expect(resolved.error).toBeDefined();

    registry.dispose();
    harness.closeSse();
  });

  it("reconnects on the 500ms → 2s → 5s → 30s backoff when the stream fails", async () => {
    jest.useFakeTimers();
    try {
      const harness = createSseFetch({
        catalogs: [catalog(1, [])],
        sseStatus: 503,
      });
      (globalThis as unknown as { fetch: typeof fetch }).fetch = harness.fetch;

      const registry = createRegistry(createApi(), createLoader());
      await registry.start();
      await jest.advanceTimersByTimeAsync(0);

      expect(harness.sseRequestCount()).toBe(1);
      expect(jest.getTimerCount()).toBe(1);
      expect(registry.streamState().attempts).toBe(1);

      const advances: Array<[number, number]> = [
        [500, 2],
        [2000, 3],
        [5000, 4],
        [30000, 5],
      ];
      for (const [delay, expectedAttempts] of advances) {
        await jest.advanceTimersByTimeAsync(delay - 1);
        expect(registry.streamState().attempts).toBe(expectedAttempts - 1);
        await jest.advanceTimersByTimeAsync(1);
        expect(registry.streamState().attempts).toBe(expectedAttempts);
      }
      expect(harness.sseRequestCount()).toBe(5);

      registry.dispose();
      expect(jest.getTimerCount()).toBe(0);
    } finally {
      jest.useRealTimers();
    }
  });

  it("dispose aborts the stream, removes the visibility listener, and disposes modules", async () => {
    const harness = createSseFetch({
      catalogs: [catalog(1, [panel("one", "sidebar")])],
    });
    (globalThis as unknown as { fetch: typeof fetch }).fetch = harness.fetch;
    const fakeDocument = createFakeDocument("visible");
    scope["document"] = fakeDocument.documentRef;

    try {
      const loader = fakeLoader();
      const registry = createRegistry(createApi(), loader);
      await registry.start();

      expect(fakeDocument.added).toContain("visibilitychange");

      registry.dispose();

      expect(harness.sseSignals.length).toBe(1);
      expect(harness.sseSignals[0].aborted).toBe(true);
      expect(fakeDocument.removed).toContain("visibilitychange");
      expect(fakeDocument.listeners.size).toBe(0);
      expect(loader.dispose).toHaveBeenCalledTimes(1);
      expect(registry.streamState().status).toBe("disposed");
    } finally {
      delete scope["document"];
      harness.closeSse();
    }
  });

  it("dispose clears a pending reconnect timer without leaving a timer behind", async () => {
    jest.useFakeTimers();
    try {
      const harness = createSseFetch({
        catalogs: [catalog(1, [])],
        sseStatus: 503,
      });
      (globalThis as unknown as { fetch: typeof fetch }).fetch = harness.fetch;

      const registry = createRegistry(createApi(), createLoader());
      await registry.start();
      await jest.advanceTimersByTimeAsync(0);

      expect(jest.getTimerCount()).toBe(1);

      registry.dispose();

      expect(jest.getTimerCount()).toBe(0);
      const requestsAfterDispose = harness.sseRequestCount();
      await jest.advanceTimersByTimeAsync(60000);
      expect(harness.sseRequestCount()).toBe(requestsAfterDispose);
    } finally {
      jest.useRealTimers();
    }
  });

  it("stops reconnecting after dispose even when the stream aborts", async () => {
    const harness = createSseFetch({
      catalogs: [catalog(1, [])],
    });
    (globalThis as unknown as { fetch: typeof fetch }).fetch = harness.fetch;

    const registry = createRegistry(createApi(), createLoader());
    await registry.start();
    const before = harness.sseRequestCount();

    registry.dispose();
    harness.closeSse();
    await flush();
    await tick();

    expect(registry.streamState().status).toBe("disposed");
    expect(harness.sseRequestCount()).toBe(before);
  });

  it("notifies onChange subscribers until they unsubscribe or the registry disposes", () => {
    const registry = createRegistry(createApi(), fakeLoader());
    const listener = jest.fn();
    const unsubscribe = registry.onChange(listener);

    const disposeOne = registry.registerLocal(panel("first", "sidebar"));
    expect(listener).toHaveBeenCalledTimes(1);

    disposeOne();
    expect(listener).toHaveBeenCalledTimes(2);

    const disposeTwo = registry.registerLocal(panel("second", "dock"));
    expect(listener).toHaveBeenCalledTimes(3);

    unsubscribe();
    unsubscribe();
    disposeTwo();
    expect(listener).toHaveBeenCalledTimes(3);

    const onDispose = jest.fn();
    registry.onChange(onDispose);
    registry.dispose();
    expect(onDispose).toHaveBeenCalledTimes(1);

    // A subscription taken after dispose is inert and safe to call.
    const inert = registry.onChange(onDispose);
    expect(typeof inert).toBe("function");
    inert();
    expect(onDispose).toHaveBeenCalledTimes(1);
  });
});
