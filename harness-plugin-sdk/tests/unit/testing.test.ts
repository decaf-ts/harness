/**
 * @module harness-plugin-sdk/tests/unit/testing.test
 * @summary Unit coverage for the in-memory testing utilities: catalog
 * assertions, the recording registry, the event bus (including listener
 * cleanup), the mock context lifecycle, and the plugin/bundle runners.
 */

import { describe, expect, vi } from "vitest";
import {
  defineBundle,
  definePlugin,
  page,
  panel,
  PluginError,
  type PluginContribution,
} from "../../src/index";
import {
  catalogFromContributions,
  type ContributionCatalog,
} from "../../src/shared/catalog";
import {
  assertContribution,
  assertContributionOrder,
  assertNoContribution,
  assertCatalogContains,
  requireContribution,
} from "../../src/testing/assertions";
import {
  createMockPluginContext,
  InMemoryEventBus,
  RecordingContributionRegistry,
  runBundle,
  runPlugin,
} from "../../src/testing/mock-context";

const panelA: PluginContribution = {
  kind: "panel",
  id: "a",
  slot: "sidebar",
  order: 1,
};
const panelB: PluginContribution = {
  kind: "panel",
  id: "b",
  slot: "sidebar",
  order: 2,
};
const pageHome: PluginContribution = {
  kind: "page",
  id: "home",
  path: "home",
};

function catalog(): ContributionCatalog {
  return catalogFromContributions([panelB, panelA, pageHome], 3);
}

describe("catalog assertions", () => {
  it("assertContribution accepts a present contribution", () => {
    expect(() =>
      assertContribution(catalog(), { kind: "panel", id: "a" })
    ).not.toThrow();
  });

  it("assertContribution throws PluginError listing the ids when absent", () => {
    try {
      assertContribution(catalog(), { kind: "panel", id: "missing" });
      throw new Error("expected assertContribution to throw");
    } catch (error) {
      expect(error).toBeInstanceOf(PluginError);
      expect((error as Error).message).toContain("panel:missing");
      expect((error as Error).message).toContain("[a, b]");
      expect((error as Error).message).toContain("revision 3");
    }
  });

  it("assertNoContribution accepts an absent contribution", () => {
    expect(() =>
      assertNoContribution(catalog(), { kind: "page", id: "missing" })
    ).not.toThrow();
  });

  it("assertNoContribution throws when the contribution is present", () => {
    expect(() =>
      assertNoContribution(catalog(), { kind: "page", id: "home" })
    ).toThrow(PluginError);
  });

  it("assertCatalogContains requires every expected contribution", () => {
    expect(() =>
      assertCatalogContains(catalog(), [
        { kind: "panel", id: "a" },
        { kind: "page", id: "home" },
      ])
    ).not.toThrow();
    expect(() =>
      assertCatalogContains(catalog(), [{ kind: "panel", id: "missing" }])
    ).toThrow(PluginError);
  });

  it("assertContributionOrder matches the exact ordered ids", () => {
    expect(() =>
      assertContributionOrder(catalog(), "panel", ["a", "b"])
    ).not.toThrow();
    expect(() =>
      assertContributionOrder(catalog(), "panel", ["b", "a"])
    ).toThrow(/Expected panel order \[b, a\]; found \[a, b\]/);
    expect(() =>
      assertContributionOrder(catalog(), "panel", ["a"])
    ).toThrow(PluginError);
  });

  it("requireContribution returns the contribution or throws", () => {
    expect(requireContribution(catalog(), "panel", "b")).toBe(panelB);
    expect(() => requireContribution(catalog(), "panel", "missing")).toThrow(
      PluginError
    );
  });
});

describe("RecordingContributionRegistry", () => {
  it("records registrations and removes them through the returned disposer", () => {
    const registry = new RecordingContributionRegistry();
    const dispose = registry.register(panelA);

    expect(registry.contributions).toEqual([panelA]);
    dispose();
    expect(registry.contributions).toEqual([]);
  });

  it("replaces an entry with the same kind:id", () => {
    const registry = new RecordingContributionRegistry();
    const replacement: PluginContribution = { ...panelA, order: 99 };

    const disposeFirst = registry.register(panelA);
    registry.register(replacement);

    expect(registry.contributions).toHaveLength(1);
    expect(registry.contributions[0]).toBe(replacement);

    disposeFirst();
    expect(registry.contributions).toEqual([replacement]);
  });

  it("supports the typed registration helpers", () => {
    const registry = new RecordingContributionRegistry();

    registry.registerPanel(panelA as never);
    registry.registerPage(pageHome as never);
    registry.registerFlowStep({
      kind: "flow",
      id: "boot-after:Warmup",
      phase: "boot-after",
    });
    registry.registerTheme({
      kind: "theme",
      id: "dark",
      name: "dark",
      stylesheets: ["./dark.css"],
    });
    registry.registerLocaleNamespace({
      kind: "locale",
      id: "notes",
      namespace: "notes",
      files: ["./en.json"],
    });

    expect(registry.contributions.map((entry) => entry.kind)).toEqual([
      "panel",
      "page",
      "flow",
      "theme",
      "locale",
    ]);
  });

  it("builds a catalog and clears every registration", () => {
    const registry = new RecordingContributionRegistry();
    registry.register(panelB);
    registry.register(panelA);
    registry.register(pageHome);

    const built = registry.catalog(5);
    expect(built.catalogRevision).toBe(5);
    expect(built.panels.map((entry) => entry.id)).toEqual(["a", "b"]);
    expect(built.pages).toHaveLength(1);

    registry.clear();
    expect(registry.contributions).toEqual([]);
  });
});

describe("InMemoryEventBus", () => {
  it("delivers payloads to channel subscribers", () => {
    const bus = new InMemoryEventBus();
    const received: number[] = [];
    bus.on<number>("count", (payload) => received.push(payload));

    bus.emit("count", 1);
    bus.emit("count", 2);
    bus.emit("other", 3);

    expect(received).toEqual([1, 2]);
    expect(bus.listenerCount("count")).toBe(1);
    expect(bus.listenerCount("other")).toBe(0);
    expect(bus.totalListeners()).toBe(1);
  });

  it("cleans up listeners via the returned disposer", () => {
    const bus = new InMemoryEventBus();
    const handler = vi.fn();
    const dispose = bus.on("count", handler);

    bus.emit("count", 1);
    dispose();
    bus.emit("count", 2);

    expect(handler).toHaveBeenCalledTimes(1);
    expect(bus.listenerCount("count")).toBe(0);
    expect(bus.totalListeners()).toBe(0);
  });

  it("removes listeners with off and is idempotent", () => {
    const bus = new InMemoryEventBus();
    const handler = vi.fn();
    bus.on("count", handler);

    bus.off("count", handler);
    bus.off("count", handler);
    bus.emit("count", 1);

    expect(handler).not.toHaveBeenCalled();
    expect(bus.listenerCount("count")).toBe(0);
  });

  it("snapshots subscribers so disposal during emit is safe", () => {
    const bus = new InMemoryEventBus();
    const seen: string[] = [];
    const disposeSecond = bus.on("tick", () => {
      seen.push("first");
      disposeSecond();
    });
    bus.on("tick", () => seen.push("second"));

    bus.emit("tick", undefined);

    expect(seen).toEqual(["first", "second"]);
    expect(bus.totalListeners()).toBe(1);
  });
});

describe("createMockPluginContext", () => {
  it("creates isolated contexts with default identity", () => {
    const first = createMockPluginContext();
    const second = createMockPluginContext();

    expect(first).not.toBe(second);
    expect(first.registry).not.toBe(second.registry);
    expect(first.bus).not.toBe(second.bus);
    expect(first.pluginId).toBe("test-plugin");
    expect(first.apiVersion).toBe(2);
    expect(first.disposed).toBe(false);
  });

  it("honors identity overrides", () => {
    const context = createMockPluginContext({
      pluginId: "notes",
      apiVersion: 2,
    });
    expect(context.pluginId).toBe("notes");
    expect(context.apiVersion).toBe(2);
  });

  it("runs effects in reverse order and is idempotent", () => {
    const context = createMockPluginContext();
    const order: string[] = [];
    context.effect(() => order.push("first"));
    context.effect(() => order.push("second"));

    context.disposeAll();

    expect(order).toEqual(["second", "first"]);
    expect(context.disposed).toBe(true);

    context.disposeAll();
    expect(order).toEqual(["second", "first"]);
  });

  it("tears down registered services and contributions", () => {
    const context = createMockPluginContext();
    const service = { value: 1 };
    const disposeService = context.registerService("service", service);
    context.effect(disposeService);
    context.effect(context.registry.register(panelA));

    expect(context.services.get("service")).toBe(service);
    expect(context.registry.contributions).toHaveLength(1);

    context.disposeAll();

    expect(context.services.has("service")).toBe(false);
    expect(context.registry.contributions).toHaveLength(0);
  });
});

describe("runPlugin / runBundle", () => {
  @panel({ id: "runner.panel", slot: "sidebar" })
  class RunnerPanel {}

  @page({ path: "runner-page" })
  class RunnerPage {}

  it("runs a plugin against a context whose id matches the plugin", async () => {
    const plugin = definePlugin({
      id: "runner",
      contributions: [RunnerPanel],
    });

    const { context, catalog } = await runPlugin(plugin);

    expect(context.pluginId).toBe("runner");
    expect(catalog.panels.map((entry) => entry.id)).toEqual(["runner.panel"]);
    expect(catalog.panels[0].pluginId).toBe("runner");

    context.disposeAll();
    expect(context.registry.contributions).toHaveLength(0);
  });

  it("runs a bundle and returns a disposable result", async () => {
    const bundle = defineBundle({
      name: "runner-bundle",
      contributions: [RunnerPanel, RunnerPage],
    });

    const result = await runBundle(bundle);

    expect(result.catalog.panels).toHaveLength(1);
    expect(result.catalog.pages).toHaveLength(1);

    result.dispose();
    expect(result.context.registry.contributions).toHaveLength(0);
  });
});
