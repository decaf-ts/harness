import type { ThemeContribution } from "@decaf-ts/ui-decorators/plugin";
import type { ThemeService } from "../../../../src/client/app/plugins/theme.service";
import {
  createApi,
  createLoader,
  createRegistry,
} from "./support";
import {
  FakeRegistry,
  createThemeService,
  installFakeDom,
  scope,
  type FakeDom,
} from "./pipeline-support";

const API_BASE = "http://harness.test";

function theme(
  id: string,
  name: string,
  stylesheets: string[],
  pluginId = "p1",
  order = 10,
): ThemeContribution {
  return { kind: "theme", id, name, pluginId, order, stylesheets };
}

describe("ThemeService", () => {
  let dom: FakeDom;
  let registry: FakeRegistry;
  let service: ThemeService;

  beforeEach(() => {
    scope["HARNESS_API_BASE_URL"] = API_BASE;
    dom = installFakeDom();
    registry = new FakeRegistry();
    service = createThemeService(registry);
  });

  afterEach(() => {
    service.dispose();
    dom.restore();
    delete scope["HARNESS_API_BASE_URL"];
    delete scope["HARNESS_PLUGIN_STYLESHEET_ORIGINS"];
    jest.useRealTimers();
  });

  it("attaches no link for a rejected stylesheet", () => {
    registry.setThemes(
      [theme("evil.theme", "evil", ["javascript:alert(1)"])],
      1,
    );

    service.start();

    expect(dom.documentRef.links()).toHaveLength(0);
    expect(service.appliedStylesheetCount()).toBe(0);
  });

  it("attaches a stylesheet from an explicitly configured cross-origin", () => {
    scope["HARNESS_PLUGIN_STYLESHEET_ORIGINS"] = "https://cdn.test";
    registry.setThemes(
      [theme("cdn.theme", "cdn", ["https://cdn.test/theme.css"])],
      1,
    );

    service.start();

    expect(dom.documentRef.links().map((link) => link.href)).toEqual([
      "https://cdn.test/theme.css",
    ]);
    expect(service.appliedStylesheetCount()).toBe(1);
  });

  it("detaches a loaded stylesheet that overrides an unscoped root token", () => {
    registry.setThemes(
      [theme("sample.theme", "harness-sample", ["./theme/dark.css"])],
      1,
    );
    service.start();
    const [link] = dom.documentRef.links();
    (
      link as unknown as { sheet: { cssRules: Array<{ cssText: string }> } }
    ).sheet = {
      cssRules: [{ cssText: ":root { --dsw-alias-bg-base: #000 }" }],
    };

    link.dispatch("load");

    expect(dom.documentRef.links()).toHaveLength(0);
    expect(service.appliedStylesheetCount()).toBe(0);
  });

  it("detaches a loaded stylesheet that declares a non-allowlisted host token", () => {
    registry.setThemes(
      [theme("sample.theme", "harness-sample", ["./theme/dark.css"])],
      1,
    );
    service.start();
    const [link] = dom.documentRef.links();
    (
      link as unknown as { sheet: { cssRules: Array<{ cssText: string }> } }
    ).sheet = {
      cssRules: [
        {
          cssText:
            ':root[data-harness-plugin-theme="sample.theme"] { --not-allowed: red }',
        },
      ],
    };

    link.dispatch("load");

    expect(dom.documentRef.links()).toHaveLength(0);
    expect(service.appliedStylesheetCount()).toBe(0);
  });

  it("keeps a compliant scoped theme stylesheet attached after load", () => {
    registry.setThemes(
      [theme("sample.theme", "harness-sample", ["./theme/dark.css"])],
      1,
    );
    service.start();
    const [link] = dom.documentRef.links();
    (
      link as unknown as { sheet: { cssRules: Array<{ cssText: string }> } }
    ).sheet = {
      cssRules: [
        {
          cssText:
            ':root[data-harness-plugin-theme="sample.theme"] { --dsw-alias-bg-base: #000 }',
        },
      ],
    };

    link.dispatch("load");

    expect(dom.documentRef.links()).toHaveLength(1);
    expect(service.appliedStylesheetCount()).toBe(1);
  });

  it("detaches a loaded stylesheet whose only rule is a remote @import", () => {
    registry.setThemes(
      [theme("sample.theme", "harness-sample", ["./theme/dark.css"])],
      1,
    );
    service.start();
    const [link] = dom.documentRef.links();
    (
      link as unknown as { sheet: { cssRules: Array<{ cssText: string }> } }
    ).sheet = {
      cssRules: [{ cssText: '@import url("https://evil.example/host.css");' }],
    };

    link.dispatch("load");

    expect(dom.documentRef.links()).toHaveLength(0);
    expect(service.appliedStylesheetCount()).toBe(0);
  });

  it("detaches a loaded stylesheet that @imports a same-origin relative sheet", () => {
    registry.setThemes(
      [theme("sample.theme", "harness-sample", ["./theme/dark.css"])],
      1,
    );
    service.start();
    const [link] = dom.documentRef.links();
    (
      link as unknown as { sheet: { cssRules: Array<{ cssText: string }> } }
    ).sheet = {
      cssRules: [{ cssText: '@import "./evil.css";' }],
    };

    link.dispatch("load");

    expect(dom.documentRef.links()).toHaveLength(0);
    expect(service.appliedStylesheetCount()).toBe(0);
  });

  it("detaches a loaded stylesheet with an unscoped :root inside @starting-style", () => {
    registry.setThemes(
      [theme("sample.theme", "harness-sample", ["./theme/dark.css"])],
      1,
    );
    service.start();
    const [link] = dom.documentRef.links();
    (
      link as unknown as { sheet: { cssRules: Array<{ cssText: string }> } }
    ).sheet = {
      cssRules: [
        { cssText: "@starting-style { :root { --dsw-alias-bg-base: #000 } }" },
      ],
    };

    link.dispatch("load");

    expect(dom.documentRef.links()).toHaveLength(0);
    expect(service.appliedStylesheetCount()).toBe(0);
  });

  it("detaches a loaded stylesheet with a non-allowlisted token inside @scope", () => {
    registry.setThemes(
      [theme("sample.theme", "harness-sample", ["./theme/dark.css"])],
      1,
    );
    service.start();
    const [link] = dom.documentRef.links();
    (
      link as unknown as { sheet: { cssRules: Array<{ cssText: string }> } }
    ).sheet = {
      cssRules: [
        { cssText: "@scope (.card) { :root { --not-allowed: red } }" },
      ],
    };

    link.dispatch("load");

    expect(dom.documentRef.links()).toHaveLength(0);
    expect(service.appliedStylesheetCount()).toBe(0);
  });

  it("detaches a loaded stylesheet when its cssRules getter throws SecurityError", () => {
    registry.setThemes(
      [theme("sample.theme", "harness-sample", ["./theme/dark.css"])],
      1,
    );
    service.start();
    const [link] = dom.documentRef.links();
    (
      link as unknown as { sheet: { cssRules: Array<{ cssText: string }> } }
    ).sheet = {
      get cssRules(): Array<{ cssText: string }> {
        throw new Error("SecurityError: cannot read cross-origin cssRules");
      },
    } as unknown as { cssRules: Array<{ cssText: string }> };

    link.dispatch("load");

    expect(dom.documentRef.links()).toHaveLength(0);
    expect(service.appliedStylesheetCount()).toBe(0);
  });

  it("attaches one link per stylesheet with plugin metadata and resolved URL", () => {
    registry.setThemes(
      [theme("sample.theme", "harness-sample", ["./theme/dark.css"])],
      5,
    );

    service.start();

    const links = dom.documentRef.links();
    expect(links).toHaveLength(1);
    const [link] = links;
    expect(link.rel).toBe("stylesheet");
    expect(link.type).toBe("text/css");
    expect(link.href).toBe(
      `${API_BASE}/plugins/p1/theme/dark.css?rev=5`,
    );
    expect(link.dataset["plugin"]).toBe("p1");
    expect(link.dataset["pluginId"]).toBe("p1");
    expect(link.dataset["theme"]).toBe("harness-sample");
    expect(link.dataset["themeId"]).toBe("sample.theme");
    expect(link.dataset["contributionId"]).toBe("sample.theme");
    expect(link.dataset["catalogRevision"]).toBe("5");
    expect(service.appliedStylesheetCount()).toBe(1);
  });

  it("sets, switches, and clears the active-theme selector", () => {
    registry.setThemes(
      [
        theme("one.theme", "one", ["./one.css"], "p1", 1),
        theme("two.theme", "two", ["./two.css"], "p2", 2),
      ],
      1,
    );
    service.start();
    const root = dom.documentRef.documentElement;

    expect(root.getAttribute("data-harness-plugin-theme")).toBeNull();
    expect(service.activeThemeId()).toBeNull();

    service.activateTheme("one.theme");
    expect(root.getAttribute("data-harness-plugin-theme")).toBe("one.theme");
    expect(root.dataset["harnessPluginTheme"]).toBe("one.theme");
    expect(service.activeThemeId()).toBe("one.theme");

    service.activateTheme("two.theme");
    expect(root.getAttribute("data-harness-plugin-theme")).toBe("two.theme");
    expect(root.dataset["harnessPluginTheme"]).toBe("two.theme");
    expect(service.activeThemeId()).toBe("two.theme");

    service.deactivateTheme();
    expect(root.getAttribute("data-harness-plugin-theme")).toBeNull();
    expect(root.dataset["harnessPluginTheme"]).toBeUndefined();
    expect(service.activeThemeId()).toBeNull();
  });

  it("resolves setActiveTheme by id or name and filters the catalog links", () => {
    registry.setThemes(
      [
        theme("one.theme", "one", ["./one.css"], "p1", 1),
        theme("two.theme", "two", ["./two.css"], "p2", 2),
      ],
      3,
    );
    service.start();
    const root = dom.documentRef.documentElement;

    service.setActiveTheme("two");
    expect(root.getAttribute("data-harness-plugin-theme")).toBe("two.theme");
    expect(service.activeTheme()).toBe("two");
    expect(dom.documentRef.links().map((link) => link.href)).toEqual([
      `${API_BASE}/plugins/p2/two.css?rev=3`,
    ]);

    service.setActiveTheme("one.theme");
    expect(root.getAttribute("data-harness-plugin-theme")).toBe("one.theme");
    expect(service.activeTheme()).toBe("one");
    expect(dom.documentRef.links().map((link) => link.href)).toEqual([
      `${API_BASE}/plugins/p1/one.css?rev=3`,
    ]);

    service.setActiveTheme(null);
    expect(root.getAttribute("data-harness-plugin-theme")).toBeNull();
    expect(service.activeTheme()).toBeNull();
    expect(dom.documentRef.links()).toHaveLength(2);
  });

  it("keeps the active theme stylesheet while a name filter excludes it", () => {
    registry.setThemes(
      [
        theme("one.theme", "one", ["./one.css"], "p1", 1),
        theme("two.theme", "two", ["./two.css"], "p2", 2),
      ],
      2,
    );
    service.start();

    service.setActiveTheme("one");
    service.activateTheme("two.theme");

    expect(
      dom.documentRef.documentElement.getAttribute(
        "data-harness-plugin-theme",
      ),
    ).toBe("two.theme");
    expect(dom.documentRef.links().map((link) => link.href)).toEqual([
      `${API_BASE}/plugins/p1/one.css?rev=2`,
      `${API_BASE}/plugins/p2/two.css?rev=2`,
    ]);
  });

  it("clears the active-theme selector when the active contribution disappears", () => {
    registry.setThemes([theme("one.theme", "one", ["./one.css"])], 1);
    service.start();
    service.activateTheme("one.theme");

    const root = dom.documentRef.documentElement;
    expect(root.getAttribute("data-harness-plugin-theme")).toBe("one.theme");

    registry.setThemes([], 2);

    expect(root.getAttribute("data-harness-plugin-theme")).toBeNull();
    expect(service.activeThemeId()).toBeNull();
  });

  it("applies stylesheets in catalog order and removes disappeared contributions", () => {
    registry.setThemes(
      [
        theme("a", "one", ["./a.css", "./a-2.css"], "p1", 1),
        theme("b", "two", ["./b.css"], "p2", 2),
      ],
      3,
    );
    service.start();

    expect(dom.documentRef.links().map((link) => link.href)).toEqual([
      `${API_BASE}/plugins/p1/a.css?rev=3`,
      `${API_BASE}/plugins/p1/a-2.css?rev=3`,
      `${API_BASE}/plugins/p2/b.css?rev=3`,
    ]);
    expect(service.appliedStylesheetCount()).toBe(3);

    // The plugin is unloaded/disabled: its catalog entry disappears.
    registry.setThemes([theme("a", "one", ["./a-2.css"], "p1", 1)], 4);

    expect(dom.documentRef.links().map((link) => link.href)).toEqual([
      `${API_BASE}/plugins/p1/a-2.css?rev=4`,
    ]);
    expect(service.appliedStylesheetCount()).toBe(1);

    registry.setThemes([], 5);
    expect(dom.documentRef.links()).toHaveLength(0);
    expect(service.appliedStylesheetCount()).toBe(0);
  });

  it("updates an existing link in place when its URL changes", () => {
    registry.setThemes([theme("a", "one", ["./old.css"])], 1);
    service.start();
    const [link] = dom.documentRef.links();

    registry.setThemes([theme("a", "one", ["./new.css"])], 2);

    expect(dom.documentRef.links()).toHaveLength(1);
    expect(dom.documentRef.links()[0]).toBe(link);
    expect(link.href).toBe(`${API_BASE}/plugins/p1/new.css?rev=2`);
  });

  it("removes the link when a local contribution is unregistered", () => {
    const registry = createRegistry(createApi(), createLoader());
    const scoped = createThemeService(registry);
    try {
      const unregister = registry.registerLocal(
        theme("local.theme", "local", ["./local.css"], "localp"),
      );
      scoped.start();
      expect(dom.documentRef.links().map((link) => link.dataset["plugin"])).toEqual([
        "localp",
      ]);

      unregister();

      expect(dom.documentRef.links()).toHaveLength(0);
      expect(scoped.appliedStylesheetCount()).toBe(0);
    } finally {
      scoped.dispose();
      registry.dispose();
    }
  });

  it("sets and clears the dark scheme while keeping one owned theme-color meta", () => {
    service.setColorScheme("dark");

    const body = dom.documentRef.body;
    const root = dom.documentRef.documentElement;
    expect(body.hasAttribute("data-ds-dark-theme")).toBe(true);
    expect(root.style.colorScheme).toBe("dark");
    expect(root.getAttribute("data-ds-theme-source")).toBe("dark");
    expect(root.getAttribute("data-harness-color-scheme")).toBe("dark");
    expect(body.getAttribute("data-harness-color-scheme")).toBe("dark");

    const metas = dom.documentRef.themeColorMetas();
    expect(metas).toHaveLength(1);
    expect(metas[0].content).toBe("rgb(10, 20, 30)");

    service.setColorScheme("dark");
    expect(dom.documentRef.themeColorMetas()).toHaveLength(1);
    expect(dom.documentRef.themeColorMetas()[0]).toBe(metas[0]);

    service.setColorScheme("light");
    expect(body.hasAttribute("data-ds-dark-theme")).toBe(false);
    expect(root.style.colorScheme).toBe("light");
    expect(root.getAttribute("data-ds-theme-source")).toBe("light");
    expect(dom.documentRef.themeColorMetas()).toHaveLength(1);
  });

  it("follows the system media query for the system scheme", () => {
    dom.media.matches = true;
    service.start();
    service.setColorScheme("system");

    const body = dom.documentRef.body;
    const root = dom.documentRef.documentElement;
    expect(service.isDark()).toBe(true);
    expect(body.hasAttribute("data-ds-dark-theme")).toBe(true);
    expect(root.style.colorScheme).toBe("dark");
    expect(root.getAttribute("data-ds-theme-source")).toBe("system");

    dom.media.set(false);
    expect(service.isDark()).toBe(false);
    expect(body.hasAttribute("data-ds-dark-theme")).toBe(false);
    expect(root.style.colorScheme).toBe("light");
    expect(root.getAttribute("data-ds-theme-source")).toBe("system");

    dom.media.set(true);
    expect(body.hasAttribute("data-ds-dark-theme")).toBe(true);
  });

  it("falls back to system for an unknown color scheme value", () => {
    service.setColorScheme("sepia");

    expect(service.colorScheme()).toBe("system");
    expect(dom.documentRef.documentElement.getAttribute("data-ds-theme-source")).toBe(
      "system",
    );
    expect(dom.documentRef.body.hasAttribute("data-ds-dark-theme")).toBe(false);
  });

  it("dispose removes links, meta, attributes, and every listener with no timer left", () => {
    jest.useFakeTimers();
    registry.setThemes([theme("a", "one", ["./a.css"])], 1);
    service.start();
    service.setColorScheme("dark");
    service.activateTheme("a");

    expect(dom.documentRef.links()).toHaveLength(1);
    expect(dom.documentRef.themeColorMetas()).toHaveLength(1);
    expect(registry.listenerCount()).toBe(1);
    expect(
      dom.documentRef.documentElement.getAttribute(
        "data-harness-plugin-theme",
      ),
    ).toBe("a");

    service.dispose();

    expect(dom.documentRef.links()).toHaveLength(0);
    expect(dom.documentRef.themeColorMetas()).toHaveLength(0);
    expect(registry.listenerCount()).toBe(0);
    expect(dom.media.removeEventListener).toHaveBeenCalledWith(
      "change",
      expect.any(Function),
    );
    expect(dom.media.listeners.size).toBe(0);
    expect(dom.documentRef.documentElement.style.colorScheme).toBe("");
    expect(
      dom.documentRef.documentElement.getAttribute("data-ds-theme-source"),
    ).toBeNull();
    expect(
      dom.documentRef.documentElement.getAttribute("data-harness-color-scheme"),
    ).toBeNull();
    expect(
      dom.documentRef.documentElement.getAttribute(
        "data-harness-plugin-theme",
      ),
    ).toBeNull();
    expect(service.activeThemeId()).toBeNull();
    expect(
      dom.documentRef.body.getAttribute("data-harness-color-scheme"),
    ).toBeNull();
    expect(service.appliedStylesheetCount()).toBe(0);
    expect(jest.getTimerCount()).toBe(0);

    // Idempotent: a second dispose must not throw or resurrect anything.
    service.dispose();
    expect(dom.documentRef.links()).toHaveLength(0);
  });
});
