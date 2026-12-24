import "reflect-metadata";
import { EventBus } from "../../../src/backend/core/events/EventBus";
import { HarnessError } from "../../../src/shared/errors";
import { ContributionRegistry } from "../../../src/backend/plugins/contributions/ContributionRegistry";
import { createPluginContext } from "../../../src/backend/plugins/contributions/context";
import type { BundleContext } from "../../../src/backend/plugins/types";
import type { LlmProviderContribution } from "../../../src/shared/llm/decorators";
import { describe, it, expect } from "vitest";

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

describe("ContributionRegistry: multi-plugin partitioning and attribution", () => {
  it("keeps same kind:id contributions from two plugins and disposes them independently", () => {
    const registry = new ContributionRegistry();
    const disposeA = registry.registerPanel(panel("shared"), {
      pluginId: "plugin-a",
    });
    const disposeB = registry.registerPanel(panel("shared"), {
      pluginId: "plugin-b",
    });

    const all = registry.contributions();
    expect(all).toHaveLength(2);
    expect([...all.map((entry) => entry.pluginId)].sort()).toEqual([
      "plugin-a",
      "plugin-b",
    ]);

    const catalog = registry.catalog();
    expect(
      catalog.panels.filter((entry) => entry.id === "shared")
    ).toHaveLength(2);

    disposeA();
    const remaining = registry.contributions();
    expect(remaining).toHaveLength(1);
    expect(remaining[0].pluginId).toBe("plugin-b");

    disposeB();
    expect(registry.contributions()).toHaveLength(0);
  });

  it("rejects a contribution that claims a foreign pluginId", () => {
    const registry = new ContributionRegistry();
    const error = capture(() =>
      registry.register(panel("forged", "plugin-b"), { pluginId: "plugin-a" })
    );
    expect(error).toBeInstanceOf(HarnessError);
    expect((error as HarnessError).code).toBe(403);
    expect((error as Error).message).toContain("plugin-b");
    expect((error as Error).message).toContain("plugin-a");
  });

  it("rejects an LLM provider that claims a foreign pluginId", () => {
    const registry = new ContributionRegistry();
    const error = capture(() =>
      registry.registerLlmProvider(provider("llm", ["m1"], "plugin-a"), {
        pluginId: "plugin-b",
      })
    );
    expect(error).toBeInstanceOf(HarnessError);
    expect((error as HarnessError).code).toBe(403);
  });

  it("does not let a second plugin forge a provider attribution", () => {
    const registry = new ContributionRegistry();
    registry.registerLlmProvider(provider("shared-provider", ["m1"]), {
      pluginId: "plugin-a",
    });
    registry.registerLlmProvider(provider("shared-provider", ["m2"]), {
      pluginId: "plugin-b",
    });

    const providers = registry.llmProviders();
    expect(providers).toHaveLength(1);
    expect(providers[0].id).toBe("shared-provider");
    expect(providers[0].pluginId).toBe("plugin-b");
    expect(providers[0].pluginId).not.toBe("plugin-a");
    expect(registry.llmProviders("plugin-a")).toHaveLength(0);
    expect(registry.llmProviders("plugin-b")).toHaveLength(1);
  });

  it("catalog() carries both same-kind/id contributions", () => {
    const registry = new ContributionRegistry();
    registry.registerPanel(panel("duplicate"), { pluginId: "plugin-a" });
    registry.registerPanel(panel("duplicate"), { pluginId: "plugin-b" });

    const duplicates = registry
      .catalog()
      .panels.filter((entry) => entry.id === "duplicate");
    expect(duplicates).toHaveLength(2);
    expect([...duplicates.map((entry) => entry.pluginId)].sort()).toEqual([
      "plugin-a",
      "plugin-b",
    ]);
  });

  it("keeps same kind:id contributions distinct through the per-plugin context", () => {
    const bus = new EventBus();
    const registry = new ContributionRegistry(bus);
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
      effect: () => undefined,
    } as unknown as BundleContext;
    const pluginA = createPluginContext(base, registry, "plugin-a");
    const pluginB = createPluginContext(base, registry, "plugin-b");

    pluginA.registerPanel!(panel("context-shared"));
    pluginB.registerPanel!(panel("context-shared"));

    const entries = registry
      .catalog()
      .panels.filter((entry) => entry.id === "context-shared");
    expect(entries).toHaveLength(2);
    expect([...entries.map((entry) => entry.pluginId)].sort()).toEqual([
      "plugin-a",
      "plugin-b",
    ]);
  });
});
