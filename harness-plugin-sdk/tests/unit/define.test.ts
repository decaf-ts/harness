/**
 * @module harness-plugin-sdk/tests/unit/define.test
 * @summary Unit coverage for the decorator-first `definePlugin`/`defineBundle`
 * wrappers: contribution collection, plugin-id stamping, manifest identity,
 * nested plugin ordering, imperative registration, and reverse-order dispose.
 */

import { describe, expect } from "vitest";
import {
  defineBundle,
  definePlugin,
  locale,
  page,
  panel,
  PluginError,
  theme,
} from "../../src/index";
import { contributionKey } from "../../src/shared/contributions";
import {
  createMockPluginContext,
  runBundle,
  runPlugin,
} from "../../src/testing/index";
import type {
  PluginContext,
  PluginDefinition,
} from "@decaf-ts/ui-decorators/plugin";

@panel({ id: "notes.sidebar", slot: "sidebar", title: "Notes", order: 30 })
class NotesPanel {}

@page({ path: "notes", title: "Notes" })
class NotesPage {}

@theme({ name: "notes-dark", stylesheets: ["./theme/notes.css"] })
class NotesTheme {}

@locale({ namespace: "notes", files: ["./i18n/en.json"] })
class NotesLocale {}

const manifest = {
  name: "@decaf-ts/notes",
  decaf: {
    plugin: {
      apiVersion: 2,
      id: "manifest.plugin",
      capabilities: ["panels", "pages"],
    },
  },
};

describe("definePlugin", () => {
  it("collects decorated contributions, registers them, and stamps pluginId", async () => {
    const plugin = definePlugin({
      id: "notes",
      contributions: [NotesPanel, NotesPage, NotesTheme, NotesLocale],
    });

    expect(plugin.id).toBe("notes");
    expect(plugin.apiVersion).toBe(2);

    const { catalog, context } = await runPlugin(plugin);

    expect(catalog.panels.map((entry) => entry.id)).toEqual(["notes.sidebar"]);
    expect(catalog.pages.map((entry) => entry.id)).toEqual(["notes"]);
    expect(catalog.theme.map((entry) => entry.id)).toEqual(["notes-dark"]);
    expect(catalog.locales.map((entry) => entry.id)).toEqual(["notes"]);

    for (const contribution of context.registry.contributions) {
      expect(contribution.pluginId).toBe("notes");
    }
    expect(context.registry.contributions).toHaveLength(4);
  });

  it("scans module-namespace-like contribution sources", async () => {
    const namespace = { NotesPanel, NotesPage, NotesTheme, NotesLocale };
    const plugin = definePlugin({ id: "notes", contributions: namespace });
    const { catalog } = await runPlugin(plugin);

    expect(catalog.panels).toHaveLength(1);
    expect(catalog.pages).toHaveLength(1);
    expect(catalog.theme).toHaveLength(1);
    expect(catalog.locales).toHaveLength(1);
  });

  it("disposes every registration through context.effect", async () => {
    const plugin = definePlugin({
      id: "notes",
      contributions: [NotesPanel, NotesPage, NotesTheme, NotesLocale],
    });
    const { context } = await runPlugin(plugin);

    expect(context.registry.contributions).toHaveLength(4);

    context.disposeAll();

    expect(context.registry.contributions).toHaveLength(0);
    expect(context.disposed).toBe(true);
  });

  it("resolves id and apiVersion from an object manifest", async () => {
    const plugin = definePlugin({
      manifest,
      contributions: [NotesPanel],
    });

    expect(plugin.id).toBe("manifest.plugin");
    expect(plugin.apiVersion).toBe(2);

    const { catalog } = await runPlugin(plugin);
    expect(catalog.panels[0].pluginId).toBe("manifest.plugin");
  });

  it("resolves id and apiVersion from a JSON string manifest", () => {
    const plugin = definePlugin({
      manifest: JSON.stringify(manifest),
      contributions: [NotesPanel],
    });

    expect(plugin.id).toBe("manifest.plugin");
    expect(plugin.apiVersion).toBe(2);
  });

  it("prefers an explicit id and apiVersion over the manifest", () => {
    const plugin = definePlugin({
      id: "explicit",
      apiVersion: 2,
      manifest,
    });

    expect(plugin.id).toBe("explicit");
    expect(plugin.apiVersion).toBe(2);
  });

  it("throws PluginError when neither an id nor a manifest is supplied", () => {
    expect(() => definePlugin({})).toThrow(PluginError);
    expect(() => definePlugin({ contributions: [NotesPanel] })).toThrow(
      /requires an "id" or a manifest/
    );
  });

  it("throws PluginError when options are missing or not an object", () => {
    expect(() => definePlugin(undefined as never)).toThrow(PluginError);
    expect(() => definePlugin("notes" as never)).toThrow(PluginError);
  });

  it("runs the optional imperative setup after decorator contributions", async () => {
    const order: string[] = [];
    const plugin = definePlugin({
      id: "notes",
      contributions: [NotesPanel],
      setup(context) {
        order.push(`setup:${context.pluginId}`);
        context.effect(() => order.push("dispose:setup"));
      },
    });

    const { context } = await runPlugin(plugin);
    expect(order).toEqual(["setup:notes"]);
    expect(context.registry.contributions).toHaveLength(1);

    context.disposeAll();
    expect(order).toEqual(["setup:notes", "dispose:setup"]);
  });
});

describe("defineBundle", () => {
  it("registers contributions, nested plugins, and the imperative register last", async () => {
    const order: string[] = [];
    const context = createMockPluginContext({ pluginId: "bundle" });
    const originalRegister = context.registry.register.bind(context.registry);

    vi
      .spyOn(context.registry, "register")
      .mockImplementation((contribution) => {
        order.push(`register:${contributionKey(contribution)}`);
        const dispose = originalRegister(contribution);
        return () => {
          order.push(`unregister:${contributionKey(contribution)}`);
          dispose();
        };
      });

    const pluginA: PluginDefinition = {
      id: "a",
      setup(ctx: PluginContext) {
        order.push("setup:a");
        ctx.effect(() => order.push("dispose:a"));
      },
    };
    const pluginB: PluginDefinition = {
      id: "b",
      setup(ctx: PluginContext) {
        order.push("setup:b");
        ctx.effect(() => order.push("dispose:b"));
      },
    };

    const bundle = defineBundle({
      name: "notes-bundle",
      contributions: [NotesPanel, NotesPage],
      plugins: [pluginA, pluginB],
      register(ctx) {
        order.push("register:imperative");
        ctx.effect(() => order.push("dispose:imperative"));
      },
    });

    await bundle.register(context);

    expect(order).toEqual([
      "register:panel:notes.sidebar",
      "register:page:notes",
      "setup:a",
      "setup:b",
      "register:imperative",
    ]);
    expect(context.registry.contributions).toHaveLength(2);

    context.disposeAll();

    expect(order).toEqual([
      "register:panel:notes.sidebar",
      "register:page:notes",
      "setup:a",
      "setup:b",
      "register:imperative",
      "dispose:imperative",
      "dispose:b",
      "dispose:a",
      "unregister:page:notes",
      "unregister:panel:notes.sidebar",
    ]);
    expect(context.registry.contributions).toHaveLength(0);
  });

  it("derives the bundle name from the manifest id", () => {
    const bundle = defineBundle({ manifest });
    expect(bundle.name).toBe("manifest.plugin");
  });

  it("stamps the manifest plugin id onto contributions", async () => {
    const bundle = defineBundle({ manifest, contributions: [NotesPanel] });
    const { catalog } = await runBundle(bundle);
    expect(catalog.panels[0].pluginId).toBe("manifest.plugin");
  });

  it("throws PluginError when neither a name nor a manifest is supplied", () => {
    expect(() => defineBundle({})).toThrow(PluginError);
    expect(() => defineBundle({ contributions: [NotesPanel] })).toThrow(
      /requires a "name" or a manifest/
    );
  });

  it("throws PluginError when options are missing or not an object", () => {
    expect(() => defineBundle(undefined as never)).toThrow(PluginError);
    expect(() => defineBundle(42 as never)).toThrow(PluginError);
  });
});
