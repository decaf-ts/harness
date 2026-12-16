import type { ThemeContribution } from "@decaf-ts/ui-decorators/plugin";
import type { ThemeService } from "./theme.service";
import {
  createApi,
  createLoader,
  createRegistry,
} from "../../../../../tests/unit/frontend/support";
import {
  FakeRegistry,
  createThemeService,
  flushAsync,
  installFakeDom,
  scope,
  type FakeDom,
} from "../../../../../tests/unit/frontend/pipeline-support";

const API_BASE = "http://harness.test";
const originalFetch = globalThis.fetch;

function consoleText(spy: jest.SpyInstance): string {
  return spy.mock.calls
    .flat()
    .map((entry) => (typeof entry === "string" ? entry : String(entry)))
    .join("\n");
}

function unreadableSheet(): { sheet: { cssRules: Array<{ cssText: string }> } } {
  return {
    sheet: {
      get cssRules(): Array<{ cssText: string }> {
        throw new Error("SecurityError: cannot read cross-origin cssRules");
      },
    } as unknown as { cssRules: Array<{ cssText: string }> },
  };
}

function styleElements(dom: FakeDom) {
  return dom.documentRef.head.children.filter((node) => node.tagName === "style");
}

function configureCrossOrigin(
  target: FakeRegistry,
  stylesheet = "https://cdn.test/theme.css",
): void {
  scope["HARNESS_PLUGIN_STYLESHEET_ORIGINS"] = "https://cdn.test";
  target.setThemes(
    [theme("sample.theme", "harness-sample", [stylesheet])],
    1,
  );
}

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
    (globalThis as unknown as { fetch: typeof fetch }).fetch = originalFetch;
    delete scope["HARNESS_API_BASE_URL"];
    delete scope["HARNESS_PLUGIN_STYLESHEET_ORIGINS"];
    jest.useRealTimers();
    jest.restoreAllMocks();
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

  it("fetches, validates, and attaches a stylesheet from an explicitly configured cross-origin", async () => {
    const warn = jest.spyOn(console, "warn").mockImplementation(() => undefined);
    const error = jest.spyOn(console, "error").mockImplementation(() => undefined);
    const validCss =
      ':root[data-harness-plugin-theme="sample.theme"] { --dsw-alias-bg-base: #000 }';
    const fetchMock = jest.fn(() =>
      Promise.resolve(
        new Response(validCss, {
          status: 200,
          headers: { "content-type": "text/css" },
        }),
      ),
    );
    scope["fetch"] = fetchMock;
    configureCrossOrigin(registry);

    service.start();
    await flushAsync();

    expect(fetchMock).toHaveBeenCalledWith(
      "https://cdn.test/theme.css",
      expect.objectContaining({
        mode: "cors",
        credentials: "omit",
        cache: "no-store",
        signal: expect.any(AbortSignal),
      }),
    );
    expect(dom.documentRef.links()).toHaveLength(0);
    const styles = styleElements(dom);
    expect(styles).toHaveLength(1);
    expect((styles[0] as unknown as { textContent?: string }).textContent).toBe(
      validCss,
    );
    expect(styles[0].dataset["pluginId"]).toBe("p1");
    expect(styles[0].dataset["themeId"]).toBe("sample.theme");
    expect(service.appliedStylesheetCount()).toBe(1);
    expect(consoleText(warn)).not.toContain("could not be fetched");
    expect(consoleText(error)).not.toContain("violates the host token policy");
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

  it("detaches a loaded same-origin stylesheet when its cssRules getter throws SecurityError", () => {
    const warn = jest.spyOn(console, "warn").mockImplementation(() => undefined);
    const fetchMock = jest.fn();
    scope["fetch"] = fetchMock;
    registry.setThemes(
      [theme("sample.theme", "harness-sample", ["./theme/dark.css"])],
      1,
    );
    service.start();
    const [link] = dom.documentRef.links();
    (link as unknown as { sheet: unknown }).sheet = unreadableSheet().sheet;

    link.dispatch("load");

    expect(dom.documentRef.links()).toHaveLength(0);
    expect(service.appliedStylesheetCount()).toBe(0);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(consoleText(warn)).toContain(
      'Plugin theme "sample.theme" stylesheet rules are unreadable (cross-origin or opaque); detaching its stylesheet.',
    );
  });

  it("never mounts a cross-origin stylesheet whose fetched CSS violates the token policy", async () => {
    const error = jest.spyOn(console, "error").mockImplementation(() => undefined);
    const fetchMock = jest.fn(() =>
      Promise.resolve(
        new Response(":root { --dsw-alias-bg-base: #000 }", {
          status: 200,
          headers: { "content-type": "text/css" },
        }),
      ),
    );
    scope["fetch"] = fetchMock;
    configureCrossOrigin(registry);

    service.start();
    await flushAsync();

    expect(dom.documentRef.links()).toHaveLength(0);
    expect(styleElements(dom)).toHaveLength(0);
    expect(service.appliedStylesheetCount()).toBe(0);
    expect(consoleText(error)).toContain(
      'Plugin theme "sample.theme" violates the host token policy (unscoped-root); rejecting its stylesheet.',
    );
  });

  it("skips a cross-origin stylesheet when the validation fetch is non-OK and logs a warning", async () => {
    const warn = jest.spyOn(console, "warn").mockImplementation(() => undefined);
    const error = jest.spyOn(console, "error").mockImplementation(() => undefined);
    const fetchMock = jest.fn(() =>
      Promise.resolve(new Response("unavailable", { status: 503 })),
    );
    scope["fetch"] = fetchMock;
    configureCrossOrigin(registry);

    service.start();
    await flushAsync();

    expect(styleElements(dom)).toHaveLength(0);
    expect(service.appliedStylesheetCount()).toBe(0);
    expect(consoleText(warn)).toContain(
      'Plugin theme "sample.theme" stylesheet validation fetch failed (503); skipping its stylesheet.',
    );
    expect(consoleText(error)).not.toContain("violates the host token policy");
  });

  it("skips a cross-origin stylesheet when the validation fetch rejects and logs a warning", async () => {
    const warn = jest.spyOn(console, "warn").mockImplementation(() => undefined);
    const error = jest.spyOn(console, "error").mockImplementation(() => undefined);
    const fetchMock = jest.fn(() => Promise.reject(new Error("network down")));
    scope["fetch"] = fetchMock;
    configureCrossOrigin(registry);

    service.start();
    await flushAsync();

    expect(styleElements(dom)).toHaveLength(0);
    expect(service.appliedStylesheetCount()).toBe(0);
    expect(consoleText(warn)).toContain(
      'Plugin theme "sample.theme" cross-origin stylesheet could not be fetched for validation (network down); skipping it.',
    );
    expect(consoleText(error)).not.toContain("violates the host token policy");
  });

  it("skips a cross-origin stylesheet with a warning when fetch is unavailable", async () => {
    const warn = jest.spyOn(console, "warn").mockImplementation(() => undefined);
    scope["fetch"] = undefined;
    configureCrossOrigin(registry);

    service.start();
    await flushAsync();

    expect(styleElements(dom)).toHaveLength(0);
    expect(service.appliedStylesheetCount()).toBe(0);
    expect(consoleText(warn)).toContain(
      'Plugin theme "sample.theme" cross-origin stylesheet could not be fetched for validation; skipping it.',
    );
  });

  it("does not attach or log when the contribution is removed while the cross-origin fetch is in flight", async () => {
    const warn = jest.spyOn(console, "warn").mockImplementation(() => undefined);
    const error = jest.spyOn(console, "error").mockImplementation(() => undefined);
    let settle: ((response: Response) => void) | undefined;
    const fetchMock = jest.fn(
      () =>
        new Promise<Response>((resolve) => {
          settle = resolve;
        }),
    );
    scope["fetch"] = fetchMock;
    configureCrossOrigin(registry);

    service.start();
    // Simulate a catalog update / plugin disable removing the contribution
    // while the cross-origin validation fetch is still pending.
    registry.setThemes([], 2);
    expect(dom.documentRef.links()).toHaveLength(0);
    expect(styleElements(dom)).toHaveLength(0);
    settle?.(
      new Response(":root { --dsw-alias-bg-base: #000 }", {
        status: 200,
        headers: { "content-type": "text/css" },
      }),
    );
    await flushAsync();

    expect(dom.documentRef.links()).toHaveLength(0);
    expect(styleElements(dom)).toHaveLength(0);
    expect(service.appliedStylesheetCount()).toBe(0);
    expect(consoleText(warn)).not.toContain("could not be fetched");
    expect(consoleText(error)).not.toContain("violates the host token policy");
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

  it("replaces the existing link when its URL changes", () => {
    registry.setThemes([theme("a", "one", ["./old.css"])], 1);
    service.start();
    const [link] = dom.documentRef.links();

    registry.setThemes([theme("a", "one", ["./new.css"])], 2);

    expect(dom.documentRef.links()).toHaveLength(1);
    expect(dom.documentRef.links()[0]).not.toBe(link);
    expect(dom.documentRef.links()[0].href).toBe(
      `${API_BASE}/plugins/p1/new.css?rev=2`,
    );
    expect(link.isConnected).toBe(false);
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
