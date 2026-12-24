import "reflect-metadata";
import { EventBus } from "../../../src/backend/core/events/EventBus";
import { HarnessError } from "../../../src/shared/errors";
import type { LlmProviderContribution } from "../../../src/shared/llm/decorators";
import { ContributionRegistry } from "../../../src/backend/plugins/contributions/ContributionRegistry";
import { createPluginContext } from "../../../src/backend/plugins/contributions/context";
import type { BundleContext } from "../../../src/backend/plugins/types";
import { describe, it, expect, vi, type Mock } from "vitest";

function panel(id: string, pluginId?: string): any {
  return {
    kind: "panel",
    id,
    slot: "sidebar",
    title: `${id} title`,
    component: "FixturePanel",
    ...(pluginId ? { pluginId } : {}),
  };
}

function provider(
  id: string,
  models: string[],
  pluginId?: string
): LlmProviderContribution {
  return {
    kind: "llm-provider",
    id,
    models,
    ...(pluginId ? { pluginId } : {}),
  };
}

function capture(fn: () => unknown): unknown {
  try {
    fn();
  } catch (error) {
    return error;
  }
  throw new Error("Expected the call to throw");
}

interface Fixture {
  base: BundleContext;
  catalog: ContributionRegistry;
  plugins: { status: Mock };
  llm: { registerProvider: Mock };
}

function makeFixture(): Fixture {
  const bus = new EventBus();
  const catalog = new ContributionRegistry(bus);
  const plugins = { status: vi.fn(async () => []) };
  const llm = {
    registerProvider: vi.fn(() => () => undefined),
  };
  const base = {
    bus,
    registry: {} as any,
    tools: { register: () => () => undefined },
    prompts: {
      section: () => () => undefined,
      addContext: () => () => undefined,
      variable: () => () => undefined,
    },
    skills: { registerProvider: () => () => undefined },
    llm,
    plugins,
    effect: () => undefined,
  } as unknown as BundleContext;
  return { base, catalog, plugins, llm };
}

describe("createPluginContext: contribution catalog exposure (F3)", () => {
  it("does not let plugin B overwrite or re-attribute plugin A's panel", () => {
    const { base, catalog } = makeFixture();
    const pluginA = createPluginContext(base, catalog, "plugin-a");
    const pluginB = createPluginContext(base, catalog, "plugin-b");

    pluginA.registerPanel!(panel("shared-panel"));
    (pluginB.contributions as any).registerPanel(
      panel("shared-panel", "plugin-a")
    );

    const entries = catalog
      .catalog()
      .panels.filter((entry) => entry.id === "shared-panel");
    expect(entries).toHaveLength(2);
    expect([...entries.map((entry) => entry.pluginId)].sort()).toEqual([
      "plugin-a",
      "plugin-b",
    ]);
    expect(
      catalog
        .contributions("plugin-a")
        .some((entry) => entry.id === "shared-panel")
    ).toBe(true);
  });

  it("does not expose clear() or dispose() on the shared catalog", () => {
    const { base, catalog } = makeFixture();
    const pluginA = createPluginContext(base, catalog, "plugin-a");
    const pluginB = createPluginContext(base, catalog, "plugin-b");

    pluginA.registerPanel!(panel("kept-panel"));
    const before = catalog.contributions().length;

    const exposed = pluginB.contributions as any;
    expect(exposed.clear).toBeUndefined();
    expect(exposed.dispose).toBeUndefined();
    expect(() => exposed.clear()).toThrow(TypeError);
    expect(() => exposed.dispose()).toThrow(TypeError);
    expect(catalog.contributions()).toHaveLength(before);
  });

  it("does not let plugin B claim plugin A's LLM provider id", () => {
    const { base, catalog } = makeFixture();
    const pluginA = createPluginContext(base, catalog, "plugin-a");
    const pluginB = createPluginContext(base, catalog, "plugin-b");

    pluginA.registerLlmProvider!(provider("shared-llm", ["m1"]));

    const exposed = pluginB.contributions as any;
    expect(exposed.registerLlmProvider).toBeUndefined();
    expect(() =>
      exposed.registerLlmProvider(provider("shared-llm", ["m2"]))
    ).toThrow(TypeError);
    expect(() =>
      exposed.register({
        kind: "llm-provider",
        id: "shared-llm",
        models: ["m2"],
      })
    ).not.toThrow();

    const inertProviders = catalog.catalog().byKind["llm-provider"];
    expect(inertProviders).toHaveLength(1);
    expect(inertProviders[0]).toMatchObject({
      kind: "llm-provider",
      id: "shared-llm",
      pluginId: "plugin-b",
    });

    const providers = catalog.llmProviders();
    expect(providers).toHaveLength(1);
    expect(providers[0].id).toBe("shared-llm");
    expect(providers[0].pluginId).toBe("plugin-a");
  });

  it("denies the loader's raw contribution registry but keeps status() working", async () => {
    const { base, catalog, plugins } = makeFixture();
    const context = createPluginContext(base, catalog, "plugin-a");

    const registryError = capture(
      () => (context.plugins as any).contributionRegistry
    );
    expect(registryError).toBeInstanceOf(HarnessError);
    expect((registryError as HarnessError).code).toBe(403);

    const contributionsError = capture(
      () => (context.plugins as any).contributions
    );
    expect(contributionsError).toBeInstanceOf(HarnessError);
    expect((contributionsError as HarnessError).code).toBe(403);

    await expect((context.plugins as any).status()).resolves.toEqual([]);
    expect(plugins.status).toHaveBeenCalledTimes(1);
  });

  it("hands plugins the stamped wrapper rather than the raw catalog", () => {
    const { base, catalog } = makeFixture();
    const context = createPluginContext(base, catalog, "plugin-a");

    expect(context.contributions).not.toBe(catalog);
    expect((context.contributions as any).catalog).toBeUndefined();
    expect((context.contributions as any).contributions).toBeUndefined();
    expect((context.contributions as any).llmProviders).toBeUndefined();
  });
});
