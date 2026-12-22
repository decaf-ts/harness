/**
 * @module harness/tests/unit/plugins/contribution-surfaces.test
 * @summary Unit coverage for the SAA-3620 auto-generated contribution
 * catalogue: surface registration/ownership in `ContributionRegistry` and the
 * per-plugin attribution `createPluginContext` stamps on every extension point
 * (tool, skill, prompt, service, controller, route, model, event handler and
 * LLM provider).
 */

import "reflect-metadata";
import { EventBus } from "../../../src/core/events/EventBus";
import { HarnessError } from "../../../src/shared/errors";
import { ContributionRegistry } from "../../../src/plugins/contributions/ContributionRegistry";
import { createPluginContext } from "../../../src/plugins/contributions/context";
import type { BundleContext } from "../../../src/plugins/types";

const flush = (): Promise<void> =>
  new Promise<void>((resolve) => setImmediate(resolve));

function capture(fn: () => unknown): unknown {
  try {
    fn();
  } catch (error) {
    return error;
  }
  throw new Error("Expected the call to throw");
}

interface ContextFixture {
  base: BundleContext;
  catalog: ContributionRegistry;
  effects: Array<() => void>;
}

function makeContextFixture(): ContextFixture {
  const bus = new EventBus();
  const catalog = new ContributionRegistry(bus);
  const effects: Array<() => void> = [];
  const disposer = () => () => undefined;
  const base = {
    context: {} as never,
    bus,
    registry: {} as never,
    sessions: {} as never,
    tools: { register: jest.fn(disposer) },
    prompts: {
      section: jest.fn(disposer),
      addContext: jest.fn(disposer),
      variable: jest.fn(disposer),
    },
    skills: { registerProvider: jest.fn(disposer) },
    agents: {} as never,
    llm: { registerProvider: jest.fn(disposer) },
    plugin: {} as never,
    effect(toDispose: () => void) {
      effects.push(toDispose);
    },
    registerModel: jest.fn(disposer),
    registerController: jest.fn(disposer),
    registerRoute: jest.fn(disposer),
  } as unknown as BundleContext;
  return { base, catalog, effects };
}

function disposeAll(effects: Array<() => void>): void {
  for (const dispose of effects.splice(0).reverse()) dispose();
}

describe("ContributionRegistry: surface registration (SAA-3620)", () => {
  it("stamps the registering plugin id on the surface entry", () => {
    const registry = new ContributionRegistry();
    registry.registerSurface(
      { surface: "tool", id: "echo", label: "Echo" },
      { pluginId: "plugin-a" }
    );

    const surfaces = registry.surfaces("plugin-a");
    expect(surfaces).toHaveLength(1);
    expect(surfaces[0]).toMatchObject({
      surface: "tool",
      id: "echo",
      label: "Echo",
      pluginId: "plugin-a",
    });
    expect(registry.surfaces("plugin-b")).toEqual([]);
  });

  it("rejects a surface that claims a foreign plugin id", () => {
    const registry = new ContributionRegistry();
    const error = capture(() =>
      registry.registerSurface(
        { surface: "tool", id: "echo", pluginId: "plugin-b" },
        { pluginId: "plugin-a" }
      )
    );

    expect(error).toBeInstanceOf(HarnessError);
    expect((error as HarnessError).code).toBe(403);
    expect((error as Error).message).toContain("ContributionOwnershipError");
    expect((error as Error).message).toContain("plugin-b");
    expect((error as Error).message).toContain("plugin-a");
    expect(registry.surfaces()).toEqual([]);
  });

  it("filters surfaces by plugin and sorts them by order, surface and id", () => {
    const registry = new ContributionRegistry();
    registry.registerSurface(
      { surface: "tool", id: "z-tool", order: 5 },
      { pluginId: "plugin-a" }
    );
    registry.registerSurface(
      { surface: "page", id: "a-page", order: 5 },
      { pluginId: "plugin-a" }
    );
    registry.registerSurface(
      { surface: "tool", id: "a-tool", order: 1 },
      { pluginId: "plugin-a" }
    );
    registry.registerSurface(
      { surface: "tool", id: "other-tool" },
      { pluginId: "plugin-b" }
    );

    expect(registry.surfaces().map((entry) => entry.id)).toEqual([
      "a-tool",
      "a-page",
      "z-tool",
      "other-tool",
    ]);
    expect(registry.surfaces("plugin-a").map((entry) => entry.id)).toEqual([
      "a-tool",
      "a-page",
      "z-tool",
    ]);
    expect(registry.surfaces("plugin-b").map((entry) => entry.id)).toEqual([
      "other-tool",
    ]);
  });

  it("removes only the disposed surface entry", () => {
    const registry = new ContributionRegistry();
    const disposeFirst = registry.registerSurface(
      { surface: "tool", id: "first" },
      { pluginId: "plugin-a" }
    );
    registry.registerSurface(
      { surface: "tool", id: "second" },
      { pluginId: "plugin-a" }
    );

    disposeFirst();
    disposeFirst();
    expect(registry.surfaces().map((entry) => entry.id)).toEqual(["second"]);
  });

  it("treats a re-register of an identical surface as a no-op", () => {
    const registry = new ContributionRegistry();
    const entry = {
      surface: "tool",
      id: "echo",
      label: "Echo",
      description: "Echoes input",
    };
    registry.registerSurface(entry, { pluginId: "plugin-a" });
    const revision = registry.catalogRevision;

    const disposeAgain = registry.registerSurface(entry, {
      pluginId: "plugin-a",
    });

    expect(registry.catalogRevision).toBe(revision);
    expect(registry.surfaces()).toHaveLength(1);
    disposeAgain();
    expect(registry.surfaces()).toHaveLength(1);
  });

  it("clear() empties surfaces alongside contributions and providers", () => {
    const registry = new ContributionRegistry();
    registry.registerSurface(
      { surface: "tool", id: "echo" },
      { pluginId: "plugin-a" }
    );
    registry.register(
      { kind: "panel", id: "panel-a", slot: "sidebar" } as never,
      { pluginId: "plugin-a" }
    );
    registry.registerLlmProvider(
      { kind: "llm-provider", id: "llm-a", models: ["m"] } as never,
      { pluginId: "plugin-a" }
    );

    registry.clear();

    expect(registry.surfaces()).toEqual([]);
    expect(registry.contributions()).toEqual([]);
    expect(registry.llmProviders()).toEqual([]);
    expect(registry.catalog().surfaces).toEqual([]);
  });

  it("requires a non-empty surface and id", () => {
    const registry = new ContributionRegistry();
    expect(
      (capture(() =>
        registry.registerSurface({ surface: "", id: "x" } as never)
      ) as HarnessError).code
    ).toBe(400);
    expect(
      (capture(() =>
        registry.registerSurface({ surface: "tool", id: " " } as never)
      ) as HarnessError).code
    ).toBe(400);
  });
});

describe("createPluginContext: attributed contribution surfaces (SAA-3620)", () => {
  it("records an owned surface for every extension point a plugin registers", async () => {
    const { base, catalog } = makeContextFixture();
    const context = createPluginContext(base, catalog, "plugin-a");

    context.tools.register({
      name: "echo",
      description: "Echoes the input",
    } as never);
    context.skills.registerProvider({
      name: "fixture-skills",
      description: "Bundled fixture skills",
      discover: async () => [
        { name: "skill-two", description: "Second skill", rank: 2 },
        { name: "skill-one", description: "First skill", rank: 1 },
      ],
      load: async () => ({}),
    } as never);
    context.prompts.section({
      name: "intro",
      order: 10,
      text: "hi",
      description: "Intro section",
    } as never);
    context.prompts.addContext({
      name: "contextual",
      order: 20,
      text: "hi",
      description: "Contextual hint",
    } as never);
    context.prompts.variable("user_name", (() => "x") as never);
    context.registerService("fixture-service", {});
    context.registerController({ name: "FixtureController" });
    context.registerRoute({
      method: "POST",
      path: "/fixture",
      description: "Fixture route",
      handler: () => undefined,
    });
    context.registerModel({ name: "FixtureModel" });
    context.bus.register("plugin:plugin-a/thing", "emit", () => undefined);

    await flush();

    const surfaces = catalog.surfaces("plugin-a");
    expect(surfaces.every((entry) => entry.pluginId === "plugin-a")).toBe(true);
    const byType = (type: string) =>
      surfaces.filter((entry) => entry.type === type).map((entry) => entry.id);

    expect(byType("tool")).toEqual(["echo"]);
    expect(byType("skill-provider")).toEqual(["fixture-skills"]);
    expect(byType("skill")).toEqual(["skill-one", "skill-two"]);
    expect(byType("prompt-section")).toEqual(["intro"]);
    expect(byType("prompt-context")).toEqual(["contextual"]);
    expect(byType("prompt-variable")).toEqual(["user_name"]);
    expect(byType("service")).toEqual(["fixture-service"]);
    expect(byType("controller")).toEqual(["FixtureController"]);
    expect(byType("route")).toEqual(["POST /fixture"]);
    expect(byType("model")).toEqual(["FixtureModel"]);
    expect(byType("event-handler")).toEqual(["plugin:plugin-a/thing:emit"]);

    // Descriptions are carried through from the registration payload.
    expect(
      surfaces.find((entry) => entry.type === "tool")?.description
    ).toBe("Echoes the input");
    expect(
      surfaces.find((entry) => entry.type === "skill-provider")?.description
    ).toBe("Bundled fixture skills");
  });

  it("derives catalogue descriptions for event handlers and routes without metadata", async () => {
    const { base, catalog, effects } = makeContextFixture();
    const context = createPluginContext(base, catalog, "plugin-a");

    context.bus.register("plugin:plugin-a/thing", "emit", () => undefined);
    context.registerRoute({ method: "POST", path: "/fixture" });
    await flush();

    const surfaces = catalog.surfaces("plugin-a");
    expect(
      surfaces.find((entry) => entry.type === "event-handler")?.description
    ).toBe("Handles the plugin:plugin-a/thing event in emit mode.");
    expect(surfaces.find((entry) => entry.type === "route")?.description).toBe(
      "Handles POST requests on /fixture."
    );

    disposeAll(effects);
  });

  it("does not leak one plugin's surfaces into another plugin", () => {
    const { base, catalog } = makeContextFixture();
    const pluginA = createPluginContext(base, catalog, "plugin-a");
    const pluginB = createPluginContext(base, catalog, "plugin-b");

    pluginA.tools.register({ name: "a-tool" } as never);
    pluginB.tools.register({ name: "b-tool" } as never);

    expect(catalog.surfaces("plugin-a").map((entry) => entry.id)).toEqual([
      "a-tool",
    ]);
    expect(catalog.surfaces("plugin-b").map((entry) => entry.id)).toEqual([
      "b-tool",
    ]);
    expect(catalog.surfaces().map((entry) => entry.id).sort()).toEqual([
      "a-tool",
      "b-tool",
    ]);
  });

  it("expands async skill discovery and unwinds every discovered surface on disable", async () => {
    const { base, catalog, effects } = makeContextFixture();
    const context = createPluginContext(base, catalog, "plugin-a");

    context.skills.registerProvider({
      name: "async-skills",
      discover: async () => [
        { name: "late-skill", description: "Discovered late", rank: 3 },
      ],
      load: async () => ({}),
    } as never);

    expect(
      catalog
        .surfaces("plugin-a")
        .filter((entry) => entry.type === "skill")
    ).toEqual([]);

    await flush();

    expect(
      catalog
        .surfaces("plugin-a")
        .filter((entry) => entry.type === "skill")
        .map((entry) => entry.id)
    ).toEqual(["late-skill"]);

    disposeAll(effects);

    expect(
      catalog.surfaces("plugin-a").filter((entry) => entry.type === "skill")
    ).toEqual([]);
  });

  it("removes a plugin's surfaces when its collected effects are unwound", () => {
    const { base, catalog, effects } = makeContextFixture();
    const context = createPluginContext(base, catalog, "plugin-a");

    context.tools.register({ name: "echo" } as never);
    context.registerService("svc", {});
    expect(catalog.surfaces("plugin-a").length).toBeGreaterThanOrEqual(2);

    disposeAll(effects);

    expect(catalog.surfaces("plugin-a")).toEqual([]);
    expect(catalog.surfaces()).toEqual([]);
  });
});
