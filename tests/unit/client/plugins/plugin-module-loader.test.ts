import "@angular/compiler";
import "reflect-metadata";
import {
  PluginUiModuleLoader,
  type PluginUiModule,
} from "../../../../src/client/app/plugins/plugin-module-loader";
import {
  STATIC_MODULE,
  StaticWidget,
  NestedWidget,
  createApi,
  createFakeDocument,
  createLoader,
} from "./support";

const scope = globalThis as unknown as Record<string, unknown>;

describe("PluginUiModuleLoader", () => {
  beforeEach(() => {
    scope["HARNESS_API_BASE_URL"] = "http://harness.test";
  });

  afterEach(() => {
    delete scope["HARNESS_API_BASE_URL"];
    delete scope["HARNESS_PLUGIN_UI_BASE"];
    delete scope["HARNESS_PLUGIN_UI_DYNAMIC"];
    delete scope["document"];
  });

  function makeLoader(): PluginUiModuleLoader {
    return createLoader(createApi());
  }

  it("builds the plugin module URL from the harness API base and revision", () => {
    const loader = makeLoader();

    expect(loader.moduleUrl("sample-plugin", 7)).toBe(
      "http://harness.test/plugins/sample-plugin/ui/index.js?rev=7",
    );
    expect(loader.moduleUrl("sample-plugin")).toBe(
      "http://harness.test/plugins/sample-plugin/ui/index.js?rev=0",
    );
    expect(loader.moduleUrl("a b/c", 2)).toBe(
      "http://harness.test/plugins/a%20b%2Fc/ui/index.js?rev=2",
    );
  });

  it("uses HARNESS_PLUGIN_UI_BASE and trims trailing slashes", () => {
    scope["HARNESS_PLUGIN_UI_BASE"] = "https://cdn.example/plugins-ui///";
    const loader = makeLoader();

    expect(loader.moduleUrl("p1", 4)).toBe(
      "https://cdn.example/plugins-ui/plugins/p1/ui/index.js?rev=4",
    );
  });

  it("honours HARNESS_PLUGIN_UI_DYNAMIC=false as a fallback signal", () => {
    const loader = makeLoader();
    expect(loader.dynamicLoadingAllowed()).toBe(true);

    scope["HARNESS_PLUGIN_UI_DYNAMIC"] = "false";
    expect(loader.dynamicLoadingAllowed()).toBe(false);

    scope["HARNESS_PLUGIN_UI_DYNAMIC"] = false;
    expect(loader.dynamicLoadingAllowed()).toBe(false);

    scope["HARNESS_PLUGIN_UI_DYNAMIC"] = true;
    expect(loader.dynamicLoadingAllowed()).toBe(true);
  });

  it("treats a restrictive script-src CSP as a fallback signal", () => {
    const loader = makeLoader();
    const base = createFakeDocument().documentRef;
    scope["document"] = {
      ...base,
      querySelector: () => ({
        content: "default-src 'none'; script-src 'none'",
      }),
    };
    expect(loader.dynamicLoadingAllowed()).toBe(false);

    scope["document"] = {
      ...base,
      querySelector: () => ({ content: "script-src 'self' https:" }),
    };
    expect(loader.dynamicLoadingAllowed()).toBe(true);
  });

  it("prefers statically registered modules and exposes them by name", async () => {
    const loader = makeLoader();
    loader.registerStatic("sample", STATIC_MODULE);

    expect(loader.has("sample")).toBe(true);
    await expect(loader.load("sample", 1)).resolves.toBe(STATIC_MODULE);
    expect(loader.resolve("sample", "StaticWidget")).toBe(StaticWidget);
    expect(loader.resolve("sample", "NestedWidget")).toBe(NestedWidget);
    expect(loader.resolve("sample", "listed")).toBe(StaticWidget);
    expect(loader.resolve(undefined, "StaticWidget")).toBeUndefined();
    expect(loader.resolve("sample", undefined)).toBeUndefined();

    loader.registerStatic("named-only", {
      contributions: [{ id: "only", component: StaticWidget }],
    });
    expect(loader.resolve("named-only", "missing")).toBeUndefined();
  });

  it("resolves contributions arrays with id/name/component fallbacks", () => {
    const loader = makeLoader();
    const component = function Widget() {};
    const module: PluginUiModule = {
      contributions: [
        { id: "by-id", component: StaticWidget },
        { name: "by-name", type: component },
        { component: NestedWidget },
      ],
    };
    loader.registerStatic("plugin", module);

    expect(loader.resolve("plugin", "by-id")).toBe(StaticWidget);
    expect(loader.resolve("plugin", "by-name")).toBe(component);
    expect(loader.resolve("plugin", "Widget")).toBe(component);
    expect(loader.resolve("plugin", "NestedWidget")).toBe(NestedWidget);
  });

  it("unregisters a static module through the returned disposer", async () => {
    const loader = makeLoader();
    const dispose = loader.registerStatic("sample", STATIC_MODULE);

    expect(loader.has("sample")).toBe(true);
    dispose();
    expect(loader.has("sample")).toBe(false);
    await expect(loader.load("sample")).resolves.not.toBe(STATIC_MODULE);
  });

  it("falls back without throwing when dynamic loading is disabled", async () => {
    scope["HARNESS_PLUGIN_UI_DYNAMIC"] = "false";
    const loader = makeLoader();

    await expect(loader.load("disabled-plugin", 3)).resolves.toBeUndefined();
    expect(loader.isLoading("disabled-plugin")).toBe(false);
    expect(loader.has("disabled-plugin")).toBe(false);
    expect(loader.failure("disabled-plugin")?.message).toContain("CSP");
  });

  it("records a dynamic import failure once per revision and never rejects", async () => {
    const loader = makeLoader();

    await expect(loader.load("broken-plugin", 0)).resolves.toBeUndefined();
    const firstFailure = loader.failure("broken-plugin");
    expect(firstFailure).toBeDefined();
    expect(firstFailure?.message).toContain("Failed to load plugin UI module");

    // The same revision reuses the cached failure instead of retrying.
    await expect(loader.load("broken-plugin", 0)).resolves.toBeUndefined();
    expect(loader.failure("broken-plugin")).toBe(firstFailure);

    // A catalog revision bump retries the import and records a fresh failure.
    await expect(loader.load("broken-plugin", 1)).resolves.toBeUndefined();
    expect(loader.failure("broken-plugin")).not.toBe(firstFailure);
  });

  it("unload drops a plugin's failure state but leaves a static registration", async () => {
    const loader = makeLoader();
    loader.registerStatic("sample", STATIC_MODULE);
    expect(loader.has("sample")).toBe(true);

    loader.unload("sample");
    // Static registrations are owned by their registrar, not the catalog.
    expect(loader.has("sample")).toBe(true);
    expect(loader.resolve("sample", "StaticWidget")).toBe(StaticWidget);

    await loader.load("broken", 0);
    expect(loader.failure("broken")).toBeDefined();
    loader.unload("broken");
    expect(loader.failure("broken")).toBeUndefined();
    expect(loader.has("broken")).toBe(false);
  });

  it("dispose clears every module and refuses further loads", async () => {
    const loader = makeLoader();
    loader.registerStatic("sample", STATIC_MODULE);

    loader.dispose();
    expect(loader.has("sample")).toBe(false);
    await expect(loader.load("sample")).resolves.toBeUndefined();
    expect(loader.resolve("sample", "StaticWidget")).toBeUndefined();
    expect(loader.isLoading("sample")).toBe(false);
  });
});
