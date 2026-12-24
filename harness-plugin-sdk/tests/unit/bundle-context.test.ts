/**
 * @module harness-plugin-sdk/tests/unit/bundle-context.test
 * @summary Unit coverage for the harness-only `createMockBundleContext` mock:
 * the BundleContext service surface, call recording, registry-backed panel
 * registration, disposal, and the bundle assertion helpers.
 */

import { describe, expect } from "vitest";
import { PluginError } from "@decaf-ts/ui-decorators/plugin";
import {
  type FlowStepContribution,
  type LocaleNamespaceContribution,
  type PageContribution,
  type PanelContribution,
  type ThemeContribution,
} from "../../src/index";
import {
  assertBundleContext,
  assertBundleServiceCall,
  assertBundleServiceCallCount,
  assertNoBundleServiceCall,
} from "../../src/testing/assertions";
import {
  createMockBundleContext,
  type BundleServiceName,
} from "../../src/testing/bundle-context";

const SERVICE_NAMES: BundleServiceName[] = [
  "tools",
  "prompts",
  "skills",
  "agents",
  "llm",
];

const panel: PanelContribution = {
  kind: "panel",
  id: "notes.sidebar",
  slot: "sidebar",
  order: 10,
};
const page: PageContribution = { kind: "page", id: "notes", path: "notes" };
const flowStep: FlowStepContribution = {
  kind: "flow",
  id: "boot-after:Warmup",
  phase: "boot-after",
};
const theme: ThemeContribution = {
  kind: "theme",
  id: "dark",
  name: "dark",
  stylesheets: ["./dark.css"],
};
const locale: LocaleNamespaceContribution = {
  kind: "locale",
  id: "notes",
  namespace: "notes",
  files: ["./en.json"],
};

describe("createMockBundleContext service surface", () => {
  it("exposes tools, prompts, skills, agents, and llm services", () => {
    const context = createMockBundleContext();

    for (const name of SERVICE_NAMES) {
      const service = context[name];
      expect(service).toBeDefined();
      expect(service.serviceName).toBe(name);
      expect(Array.isArray(service.calls)).toBe(true);
    }
    expect(context.tools.calls).toBe(context.calls);
    expect(() => assertBundleContext(context)).not.toThrow();
  });

  it("defaults the installed plugin identity and allows overrides", () => {
    const defaults = createMockBundleContext();
    expect(defaults.plugin.id).toBe(defaults.pluginId);
    expect(defaults.plugin.version).toBe("0.0.0-test");

    const overridden = createMockBundleContext({
      pluginId: "notes",
      plugin: { name: "@decaf-ts/notes", version: "1.2.3" },
    });
    expect(overridden.plugin.id).toBe("notes");
    expect(overridden.plugin.name).toBe("@decaf-ts/notes");
    expect(overridden.plugin.version).toBe("1.2.3");
  });

  it("records service calls with their arguments", () => {
    const context = createMockBundleContext();

    context.tools.list();
    context.prompts.get("welcome");
    context.llm.providers();

    expect(context.calls).toEqual([
      { service: "tools", method: "list", args: [] },
      { service: "prompts", method: "get", args: ["welcome"] },
      { service: "llm", method: "providers", args: [] },
    ]);
  });

  it("honors injected service overrides while recording other calls", () => {
    const context = createMockBundleContext({
      services: {
        tools: {
          list: () => ["search"],
        },
      },
    });

    expect(context.tools.list()).toEqual(["search"]);
    context.tools.status();

    expect(context.calls).toContainEqual({
      service: "tools",
      method: "status",
      args: [],
    });
  });
});

describe("registerPanel and disposal", () => {
  it("registers into the recording registry and the catalog", () => {
    const context = createMockBundleContext({ pluginId: "notes" });

    context.registerPanel(panel);

    expect(context.registry.contributions).toContainEqual(panel);
    const catalog = context.registry.catalog(7);
    expect(catalog.catalogRevision).toBe(7);
    expect(catalog.panels.map((entry) => entry.id)).toEqual(["notes.sidebar"]);
  });

  it("removes a single registration through its disposer", () => {
    const context = createMockBundleContext();
    const dispose = context.registerPanel(panel);

    expect(context.registry.contributions).toHaveLength(1);
    dispose();
    expect(context.registry.contributions).toHaveLength(0);
  });

  it("disposeAll unwinds every service registration", () => {
    const context = createMockBundleContext();

    context.registerPanel(panel);
    context.registerPage(page);
    context.registerFlowStep(flowStep);
    context.registerTheme(theme);
    context.registerLocaleNamespace(locale);
    context.registerLlmProvider({ id: "local" });
    context.registerController({ id: "notes" });
    context.enableSse();

    expect(context.registry.contributions).toHaveLength(5);

    context.disposeAll();

    expect(context.registry.contributions).toHaveLength(0);
    expect(context.registry.catalog().panels).toHaveLength(0);
  });
});

describe("bundle assertions", () => {
  it("assertBundleContext rejects values without the service surface", () => {
    expect(() => assertBundleContext(undefined)).toThrow(PluginError);
    expect(() => assertBundleContext({})).toThrow(PluginError);
    expect(() =>
      assertBundleContext({
        tools: {},
        prompts: {},
        skills: {},
        agents: {},
        effect: () => undefined,
      })
    ).toThrow(/llm/);
  });

  it("assertBundleServiceCall returns the matching recorded call", () => {
    const context = createMockBundleContext();
    context.skills.discover();

    const call = assertBundleServiceCall(context, "skills", "discover");
    expect(call).toEqual({
      service: "skills",
      method: "discover",
      args: [],
    });
    expect(() =>
      assertBundleServiceCall(context, "skills", "load")
    ).toThrow(PluginError);
  });

  it("assertNoBundleServiceCall passes until the method is called", () => {
    const context = createMockBundleContext();
    expect(() =>
      assertNoBundleServiceCall(context, "agents", "list")
    ).not.toThrow();

    context.agents.list();

    expect(() =>
      assertNoBundleServiceCall(context, "agents", "list")
    ).toThrow(PluginError);
  });

  it("assertBundleServiceCallCount checks the exact call count", () => {
    const context = createMockBundleContext();
    context.tools.list();
    context.tools.list();

    expect(() =>
      assertBundleServiceCallCount(context, "tools", "list", 2)
    ).not.toThrow();
    expect(() =>
      assertBundleServiceCallCount(context, "tools", "list", 1)
    ).toThrow(/Expected tools\.list\(\) to be called 1 time\(s\); found 2/);
  });
});
